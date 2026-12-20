const fs = require('fs');
const path = require('path');
const defaultData = require('../e3-data');
const typo = require('../e1-search/typo');
const config = require('../../config');
const { HttpError, validator, toInt } = require('../../core/http');
const { ORDER_STATUS, PRODUCT_STATUS, SHOP_STATUS, ORDER_TRANSITIONS } = require('../e2-common/statuses');
const { ProductEntity } = require('./ProductEntity');

const LOW_STOCK = 15;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const SALES_PENDING = { available: false, reason: 'Sales appear here once checkout and orders are built (E2).', series: [] };

const MAGIC = [
  { ext: 'png', ok: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: 'jpg', ok: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'webp', ok: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];

const shopVisible = (shopStatus) => !shopStatus || shopStatus === SHOP_STATUS.APPROVED;
const daysToMs = (d) => d * 24 * 60 * 60 * 1000;
const withReapply = (shop) => (shop && shop.status === SHOP_STATUS.REJECTED && shop.reviewedAt
  ? { ...shop, canReapplyAt: new Date(new Date(shop.reviewedAt).getTime() + daysToMs(config.shopReapplyDays)) }
  : shop);

function childrenMap(cats) {
  const m = new Map(cats.map((c) => [c.id, []]));
  cats.forEach((c) => c.parentId && m.has(c.parentId) && m.get(c.parentId).push(c.id));
  return m;
}

function subtreeIds(cats, rootId) {
  const kids = childrenMap(cats);
  const out = [];
  const seen = new Set();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    (kids.get(id) || []).forEach((k) => stack.push(k));
  }
  return out;
}

const wouldLoop = (cats, id, newParentId) => newParentId != null && subtreeIds(cats, id).includes(newParentId);
const num = (v) => (v === undefined || v === '' ? null : Number(v));

function readCategory(body, cats) {
  const name = String(body.name || '').trim();
  const parentId = body.parentId === null || body.parentId === undefined || body.parentId === '' ? null : toInt(body.parentId);
  validator()
    .check(name.length >= 2 && name.length <= 60, 'name', 'must be 2 to 60 characters')
    .check(parentId === null || cats.some((c) => c.id === parentId), 'parentId', 'that parent category does not exist')
    .throwIfAny();
  return { name, parentId };
}

class CatalogService {
  constructor({ store = defaultData } = {}) {
    this.store = store;
  }

  async listCategories() {
    const [cats, products] = await Promise.all([this.store.catalog.categories(), this.store.catalog.storefront({ limit: 1000 })]);
    const bySlug = new Map(cats.map((c) => [c.slug, c]));
    return cats.map((c) => {
      const ids = new Set(subtreeIds(cats, c.id));
      const inBranch = products.filter((p) => p.categories.some((s) => bySlug.get(s) && ids.has(bySlug.get(s).id)));
      const cover = inBranch.find((p) => p.imageUrl);
      return { ...c, products: Number(c.products), total: inBranch.length, coverImage: cover ? cover.imageUrl : null };
    });
  }

  async searchStorefront(query = {}) {
    const q = String(query.q || '').trim().slice(0, 60);
    const slug = SLUG.test(query.category || '') ? query.category : null;
    const limit = Math.min(60, Math.max(1, toInt(query.limit) || 24));
    const page = Math.max(1, toInt(query.page) || 1);
    const offset = (page - 1) * limit;
    const sort = ['featured', 'price_asc', 'price_desc', 'rating', 'newest'].includes(query.sort) ? query.sort : 'featured';
    const minPrice = num(query.minPrice);
    const maxPrice = num(query.maxPrice);
    const minRating = num(query.minRating);

    validator()
      .check(minPrice === null || (Number.isFinite(minPrice) && minPrice >= 0), 'minPrice', 'must be 0 or more')
      .check(maxPrice === null || (Number.isFinite(maxPrice) && maxPrice >= 0), 'maxPrice', 'must be 0 or more')
      .check(minPrice === null || maxPrice === null || minPrice <= maxPrice, 'maxPrice', 'must be at least the minimum price')
      .check(minRating === null || (Number.isFinite(minRating) && minRating >= 0 && minRating <= 5), 'minRating', 'must be between 0 and 5')
      .throwIfAny();

    let categoryIds = null;
    if (slug) {
      const cats = await this.store.categories.all();
      const root = cats.find((c) => c.slug === slug);
      categoryIds = root ? subtreeIds(cats, root.id) : [-1];
    }

    const opts = { categoryIds, limit, sort, minPrice, maxPrice, minRating };
    let effectiveQ = q;
    let products = await this.store.catalog.storefront({ ...opts, q, offset });
    let correctedQuery = null;
    if (q && page === 1 && !products.length) {
      correctedQuery = await typo.correct(q);
      if (correctedQuery) {
        effectiveQ = correctedQuery;
        products = await this.store.catalog.storefront({ ...opts, q: correctedQuery, offset: 0 });
      }
    }
    const countFn = this.store.catalog.storefrontCount;
    const total = typeof countFn === 'function'
      ? await countFn.call(this.store.catalog, { categoryIds, q: effectiveQ, minPrice, maxPrice, minRating })
      : products.length;
    return {
      products,
      correctedQuery,
      priceRange: await this.store.catalog.priceRange(),
      page,
      pageSize: limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getPublicProduct(id) {
    const p = await this.store.catalog.byId(toInt(id));
    if (!p || p.status === PRODUCT_STATUS.PENDING || (p.listingStatus && p.listingStatus !== 'APPROVED') || !shopVisible(p.shopStatus)) {
      throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
    }
    return p;
  }

  async listProductReviews(productId, query = {}, viewerUserId = null) {
    const product = await this.getPublicProduct(productId);
    const hasRating = query.rating !== undefined && query.rating !== null && query.rating !== '';
    const rating = hasRating ? toInt(query.rating) : null;
    const sort = ['recent', 'highest', 'lowest', 'helpful'].includes(query.sort) ? query.sort : 'recent';

    validator()
      .check(rating === null || (Number.isInteger(rating) && rating >= 1 && rating <= 5), 'rating', 'must be an integer between 1 and 5')
      .throwIfAny();

    return this.store.reviews.listForProduct(product.id, { rating, sort, viewerUserId });
  }

  async saveProductReview(productId, userId, body = {}) {
    const product = await this.getPublicProduct(productId);
    const rating = toInt(body.rating);
    const title = String(body.title || '').trim();
    const comment = String(body.comment || '').trim();

    validator()
      .check(Number.isInteger(rating) && rating >= 1 && rating <= 5, 'rating', 'select a rating from 1 to 5 stars')
      .check(title.length <= 120, 'title', 'must be 120 characters or fewer')
      .check(comment.length >= 1 && comment.length <= 4000, 'comment', 'write a review comment (up to 4000 characters)')
      .throwIfAny();

    return this.store.reviews.upsert({ productId: product.id, userId, rating, title, comment });
  }

  async markReviewHelpful(productId, reviewId, userId) {
    const product = await this.getPublicProduct(productId);
    const rid = toInt(reviewId);
    const review = await this.store.reviews.byId(rid);
    if (!review || Number(review.productId) !== product.id) {
      throw new HttpError(404, 'NOT_FOUND', 'Review not found.');
    }
    return this.store.reviews.markHelpful({ reviewId: rid, userId });
  }

  async getPublicShop(slug) {
    const found = SLUG.test(slug) ? await this.store.shops.bySlug(slug) : null;
    if (!found || found.status !== SHOP_STATUS.APPROVED) throw new HttpError(404, 'NOT_FOUND', 'Shop not found.');
    const { status, reviewNote, reviewedAt, appliedAt, ...shop } = found;
    const products = (await this.store.catalog.bySeller(shop.sellerId))
      .filter((p) => p.status !== PRODUCT_STATUS.PENDING && (!p.listingStatus || p.listingStatus === 'APPROVED'))
      .sort((a, b) => Number(b.featured) - Number(a.featured) || a.id - b.id);
    return { shop, products };
  }

  listSellerProducts(sellerId) {
    return this.store.catalog.bySeller(sellerId);
  }

  saveUploadedProductImage(userId, buf) {
    const kind = Buffer.isBuffer(buf) && MAGIC.find((m) => m.ok(buf));
    if (!kind) {
      throw new HttpError(400, 'VALIDATION', 'Upload a PNG, JPG or WebP image (up to 5 MB).', { file: 'not a PNG, JPG or WebP image' });
    }
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const file = `product-${userId}-${Date.now()}.${kind.ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
    return `/api/uploads/${file}`;
  }

  async createProduct(sellerId, body) {
    const known = new Set((await this.store.categories.all()).map((c) => c.id));
    const clean = ProductEntity.validateCreate(body, known);
    const productId = await this.store.catalog.create({ sellerId, ...clean });
    return this.store.catalog.byId(productId);
  }

  async updateProduct(productId, body) {
    const patch = ProductEntity.validatePatch(body);
    await this.store.catalog.updateDetails(productId, patch);
    return this.store.catalog.byId(productId);
  }

  async deleteProduct(productId) {
    const usage = await this.store.catalog.usage(productId);
    if (usage.orders > 0) {
      throw new HttpError(
        409,
        'IN_USE',
        `This product appears in ${usage.orders} order line(s) and cannot be deleted. Set stock to 0 to hide it from the store.`,
        usage
      );
    }
    await this.store.catalog.remove(productId);
  }

  async setProductCategories(productId, rawCategoryIds) {
    const ids = Array.isArray(rawCategoryIds) ? [...new Set(rawCategoryIds.map(toInt))] : null;
    const known = new Set((await this.store.categories.all()).map((c) => c.id));
    validator()
      .check(ids && ids.length >= 1 && ids.length <= 8, 'categoryIds', 'pick between 1 and 8 categories')
      .check(!ids || ids.every((i) => known.has(i)), 'categoryIds', 'contains a category that does not exist')
      .throwIfAny();
    await this.store.catalog.setCategories(productId, ids);
    return this.store.catalog.byId(productId);
  }

  async setProductFeatured(productId, featured) {
    validator().check(typeof featured === 'boolean', 'featured', 'must be true or false').throwIfAny();
    await this.store.catalog.setFeatured(productId, featured);
    return this.store.catalog.byId(productId);
  }

  async getSellerShop(sellerId) {
    return { shop: withReapply(await this.store.shops.bySeller(sellerId)), reapplyDays: config.shopReapplyDays };
  }

  async reapplySellerShop(sellerId) {
    const shop = withReapply(await this.store.shops.bySeller(sellerId));
    if (!shop) throw new HttpError(404, 'NOT_FOUND', 'You do not have a shop yet.');
    if (shop.status !== SHOP_STATUS.REJECTED) {
      throw new HttpError(409, 'NOT_REJECTED', `Your shop is ${shop.status}: only a rejected shop can apply again.`);
    }
    if (!(await this.store.sellers.reapply(sellerId, config.shopReapplyDays))) {
      throw new HttpError(409, 'TOO_SOON', `You can apply again from ${new Date(shop.canReapplyAt).toDateString()}.`, { canReapplyAt: shop.canReapplyAt });
    }
    return withReapply(await this.store.shops.bySeller(sellerId));
  }

  async saveSellerShop(sellerId, body) {
    const name = String(body.name || '').trim();
    const slug = String(body.slug || '').trim().toLowerCase();
    const about = String(body.about || '').trim();
    const returnPolicy = String(body.returnPolicy || '').trim();
    validator()
      .check(name.length >= 2 && name.length <= 80, 'name', 'must be 2 to 80 characters')
      .check(SLUG.test(slug) && slug.length >= 3 && slug.length <= 60, 'slug', 'use 3 to 60 lowercase letters, digits and dashes, e.g. kavya-crafts')
      .check(about.length <= 600, 'about', 'must be 600 characters or fewer')
      .check(returnPolicy.length <= 1000, 'returnPolicy', 'must be 1000 characters or fewer')
      .throwIfAny();
    if (await this.store.shops.slugTaken(slug, sellerId)) {
      throw new HttpError(409, 'SLUG_TAKEN', 'Another shop already uses that web address.', { slug: 'already taken' });
    }
    await this.store.shops.upsert(sellerId, { slug, name, about, returnPolicy });
    return withReapply(await this.store.shops.bySeller(sellerId));
  }

  async uploadShopImage(sellerId, field, buf) {
    const kind = Buffer.isBuffer(buf) && MAGIC.find((m) => m.ok(buf));
    if (!kind) {
      throw new HttpError(400, 'VALIDATION', 'Upload a PNG, JPG or WebP image (up to 2 MB).', { file: 'not a PNG, JPG or WebP image' });
    }
    if (!(await this.store.shops.bySeller(sellerId))) {
      throw new HttpError(409, 'NO_SHOP', 'Save your shop details first, then add images.');
    }
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const file = `shop-${sellerId}-${field}-${Date.now()}.${kind.ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
    await this.store.shops.setImage(sellerId, field, `/api/uploads/${file}`);
    return this.store.shops.bySeller(sellerId);
  }

  async getSellerStats(sellerId) {
    const [products, statusCounts, cats] = await Promise.all([
      this.store.catalog.bySeller(sellerId),
      this.store.catalog.statusCounts(sellerId),
      this.store.categories.all(),
    ]);
    const mix = cats
      .map((c) => ({ slug: c.slug, name: c.name, parentId: c.parentId, n: products.filter((p) => p.categories.includes(c.slug)).length }))
      .filter((c) => c.n > 0);
    return {
      lowStockThreshold: LOW_STOCK,
      statusCounts,
      products: products.map(({ id, name, stock, status, price, imageUrl, categories, featured }) => ({ id, name, stock, status, price, imageUrl, categories, featured })),
      stockValue: products.reduce((s, p) => s + Number(p.price) * p.stock, 0),
      categoryMix: mix,
      sales: SALES_PENDING,
    };
  }

  getSellerOrders(sellerId) {
    return this.store.orders.forSeller(sellerId);
  }

  getSellerPayments(sellerId) {
    return this.store.payments.forSeller(sellerId);
  }

  getSellerAnalytics(sellerId) {
    return this.store.orders.sellerAnalytics(sellerId);
  }

  getOpsStock() {
    return this.store.catalog.all();
  }

  listPendingProducts() {
    return this.store.catalog.pendingWarehouse();
  }

  async verifyAndApproveProduct({ productId, warehouseUserId, verifiedStockQty }) {
    const pid = toInt(productId);
    const qty = toInt(verifiedStockQty);
    validator()
      .check(Number.isInteger(qty) && qty > 0 && qty <= 100000, 'verifiedStockQty', 'must be a whole number greater than 0')
      .throwIfAny();
    const existing = await this.store.catalog.byId(pid);
    if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
    return this.store.catalog.approveWarehouseStock({ productId: pid, warehouseUserId, verifiedStockQty: qty });
  }

  async rejectProductListing({ productId, warehouseUserId, reason }) {
    const pid = toInt(productId);
    const cleanReason = String(reason || '').trim();
    validator()
      .check(cleanReason.length >= 3 && cleanReason.length <= 255, 'reason', 'provide a rejection reason (3 to 255 characters)')
      .throwIfAny();
    const existing = await this.store.catalog.byId(pid);
    if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
    return this.store.catalog.rejectWarehouseListing({ productId: pid, warehouseUserId, reason: cleanReason });
  }

  async correctOpsStock(rawId, rawStock) {
    const id = toInt(rawId);
    const stock = toInt(rawStock);
    validator().check(Number.isInteger(stock) && stock >= 0 && stock <= 100000, 'stock', 'must be a whole number, 0 or more').throwIfAny();
    if (!(await this.store.catalog.byId(id))) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
    await this.store.catalog.updatePriceStock(id, { price: null, stock });
    return this.store.catalog.byId(id);
  }

  getOpsOrders() {
    return this.store.orders.allForOps();
  }

  /**
   * Warehouse moves an order one legal step (ORDER_TRANSITIONS): PAID -> PACKED -> SHIPPED -> DELIVERED, or CANCELLED.
   * PAID is set only by the payment simulator. The check runs under a row lock in E3 (orders.transition), so two staff
   * clicking at once cannot skip a step. Cancelling before the parcel leaves (PAID / PACKED) puts the stock back.
   */
  async moveOrder(id, status, userId, note) {
    // OUT_FOR_DELIVERY belongs to the driver flow (delivery routes): the warehouse cannot move those orders by hand.
    const allowedFrom = Object.entries(ORDER_TRANSITIONS)
      .filter(([from, next]) => next.includes(status) && from !== ORDER_STATUS.OUT_FOR_DELIVERY).map(([from]) => from);
    const r = await this.store.orders.transition(id, status, { actorId: userId, note, allowedFrom });
    if (!r.ok && r.code === 'NOT_FOUND') throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    if (!r.ok) {
      const next = ORDER_TRANSITIONS[r.from] || [];
      throw new HttpError(409, 'INVALID_TRANSITION', `An order that is ${r.from} cannot become ${status}.${next.length ? ` Next allowed: ${next.join(' or ')}.` : ' It is final.'}`, { from: r.from, allowed: next });
    }
    return r.order;
  }

  async updateOpsOrderStatus(rawId, rawStatus, rawNote, userId) {
    const id = toInt(rawId);
    const status = String(rawStatus || '').trim().toUpperCase();
    const note = String(rawNote || '').trim();
    const allowed = [ORDER_STATUS.PACKED, ORDER_STATUS.SHIPPED, ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED];
    validator().check(allowed.includes(status), 'status', `Status must be one of: ${allowed.join(', ')}`).throwIfAny();
    return this.moveOrder(id, status, userId, note);
  }

  async reportOpsOrderIssue(rawId, rawReason, rawNote, userId) {
    const id = toInt(rawId);
    const reason = String(rawReason || 'Fulfillment exception').trim();
    const note = String(rawNote || '').trim();
    return this.moveOrder(id, ORDER_STATUS.CANCELLED, userId, `Fulfillment Failure (UC-08): ${reason}. ${note}`);
  }

  getPendingProducts() {
    return this.store.catalog.pending();
  }

  async approveProduct(rawId) {
    const id = toInt(rawId);
    const p = await this.store.catalog.byId(id);
    if (!p) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
    if (p.status !== PRODUCT_STATUS.PENDING) throw new HttpError(409, 'NOT_PENDING', `This listing is already ${p.status}.`);
    if (!shopVisible(p.shopStatus)) throw new HttpError(409, 'SHOP_NOT_APPROVED', `Approve the shop "${p.shopName}" first.`);
    await this.store.catalog.approve(id);
    return this.store.catalog.byId(id);
  }

  async listAdminCategories() {
    const cats = await this.store.catalog.categories();
    const usage = await Promise.all(cats.map((c) => this.store.categories.usage(c.id)));
    return cats.map((c, i) => ({ ...c, products: usage[i].products, children: usage[i].children }));
  }

  async createAdminCategory(body) {
    const cats = await this.store.categories.all();
    const { name, parentId } = readCategory(body, cats);
    const slug = String(body.slug || name).trim().toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    validator().check(SLUG.test(slug), 'slug', 'could not make a web address from that name').throwIfAny();
    if (cats.some((c) => c.slug === slug)) {
      throw new HttpError(409, 'SLUG_TAKEN', `A category called "${slug}" already exists.`, { name: 'already exists' });
    }
    if (cats.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new HttpError(409, 'NAME_TAKEN', `A category named "${name}" already exists.`, { name: 'already exists' });
    }
    try {
      const id = await this.store.categories.create({ slug, name, parentId });
      return { id, slug };
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'NAME_TAKEN', `A category named "${name}" already exists.`, { name: 'already exists' });
      throw e;
    }
  }

  async updateAdminCategory(rawId, body) {
    const id = toInt(rawId);
    const cats = await this.store.categories.all();
    const cat = cats.find((c) => c.id === id);
    if (!cat) throw new HttpError(404, 'NOT_FOUND', 'Category not found.');
    const { name, parentId } = readCategory(body, cats);
    if (cats.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) {
      throw new HttpError(409, 'NAME_TAKEN', `A category named "${name}" already exists.`, { name: 'already exists' });
    }
    if (wouldLoop(cats, id, parentId)) {
      const parent = cats.find((c) => c.id === parentId);
      throw new HttpError(409, 'CYCLE', `Rejected: "${parent.name}" sits inside "${cat.name}", so this would create a loop.`);
    }
    try {
      await this.store.categories.update(id, { name, parentId });
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'NAME_TAKEN', `A category named "${name}" already exists.`, { name: 'already exists' });
      throw e;
    }
  }

  async deleteAdminCategory(rawId) {
    const id = toInt(rawId);
    if (!(await this.store.categories.all()).some((c) => c.id === id)) throw new HttpError(404, 'NOT_FOUND', 'Category not found.');
    const u = await this.store.categories.usage(id);
    if (u.products || u.children) {
      throw new HttpError(409, 'IN_USE', `Move its ${u.products} product link(s) and ${u.children} sub-categor${u.children === 1 ? 'y' : 'ies'} first.`, u);
    }
    await this.store.categories.remove(id);
  }

  async getAdminOverview() {
    const [counts, roleRows, statusCounts, lowStock, cats, decisions, denials, shopCounts, revenue] = await Promise.all([
      this.store.users.countByRole(),
      this.store.roles.all(),
      this.store.catalog.statusCounts(),
      this.store.catalog.lowStockCount(LOW_STOCK),
      this.store.categories.all(),
      this.store.stats.decisionsByDay(7),
      this.store.stats.topDenials(5),
      this.store.sellers.countByStatus(),
      this.store.stats.revenueOverview(),
    ]);
    return {
      usersByRole: roleRows.map((x) => ({ name: x.name, n: Number(counts.get(x.id) || 0) })),
      statusCounts,
      shopCounts,
      lowStock,
      lowStockThreshold: LOW_STOCK,
      categories: cats.length,
      decisionsByDay: decisions,
      topDenials: denials,
      revenue,
      orders: { ready: true, ...revenue },
    };
  }
}

module.exports = { CatalogService, SALES_PENDING, LOW_STOCK };
