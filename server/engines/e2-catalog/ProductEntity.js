const { HttpError, validator, toInt } = require('../../core/http');
const { PRODUCT_STATUS } = require('../e2-common/statuses');

class ProductEntity {
  constructor(row) {
    Object.assign(this, row);
  }

  static computeStatus(stock, currentStatus = PRODUCT_STATUS.APPROVED) {
    if (currentStatus === PRODUCT_STATUS.PENDING) return PRODUCT_STATUS.PENDING;
    return Number(stock) === 0 ? PRODUCT_STATUS.SOLD_OUT : PRODUCT_STATUS.APPROVED;
  }

  isOwnedBy(userId) {
    return this.sellerId === userId;
  }

  static normalizeDetails(raw) {
    if (raw === undefined || raw === null || raw === '') return null;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      throw new HttpError(400, 'VALIDATION', 'Product details must be an object.', {
        details: 'must be an object',
      });
    }

    const rawHighlights = Array.isArray(raw.highlights) ? raw.highlights : [];
    const highlights = rawHighlights
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .slice(0, 10);

    const specs = {};
    if (raw.specs && typeof raw.specs === 'object' && !Array.isArray(raw.specs)) {
      const entries = Object.entries(raw.specs).slice(0, 15);
      for (const [k, v] of entries) {
        const key = String(k || '').trim();
        const val = String(v || '').trim();
        if (key && val) {
          specs[key.slice(0, 60)] = val.slice(0, 160);
        }
      }
    }

    const inTheBox = String(raw.inTheBox || '').trim().slice(0, 300);
    const care = String(raw.care || '').trim().slice(0, 300);
    const warranty = String(raw.warranty || '').trim().slice(0, 300);

    validator()
      .check(highlights.every((h) => h.length <= 200), 'details', 'each highlight must be 200 characters or fewer')
      .throwIfAny();

    if (!highlights.length && !Object.keys(specs).length && !inTheBox && !care && !warranty) {
      return null;
    }

    return { highlights, specs, inTheBox, care, warranty };
  }

  static validateCreate(body = {}, knownCategoryIds = new Set()) {
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const details = ProductEntity.normalizeDetails(body.details);
    const price = Number(body.price);
    const mrp = body.mrp !== undefined && body.mrp !== '' ? Number(body.mrp) : price;
    const stock = body.stock !== undefined && body.stock !== '' ? toInt(body.stock) : 0;
    const image = String(body.image || 'product').trim().slice(0, 40) || 'product';
    const imageUrl = body.imageUrl ? String(body.imageUrl).trim() : null;
    const categoryIds = Array.isArray(body.categoryIds) ? [...new Set(body.categoryIds.map(toInt))] : [];

    validator()
      .check(name.length >= 2 && name.length <= 120, 'name', 'must be 2 to 120 characters')
      .check(description.length <= 400, 'description', 'must be 400 characters or fewer')
      .check(Number.isFinite(price) && price >= 0 && price <= 10000000, 'price', 'must be 0 or more')
      .check(Number.isFinite(mrp) && mrp >= price, 'mrp', 'must be at least the selling price')
      .check(Number.isInteger(stock) && stock >= 0 && stock <= 100000, 'stock', 'must be a whole number, 0 or more')
      .check(categoryIds.length >= 1 && categoryIds.length <= 8, 'categoryIds', 'pick between 1 and 8 categories')
      .check(categoryIds.every((i) => knownCategoryIds.has(i)), 'categoryIds', 'contains an unknown category')
      .throwIfAny();

    return { name, description, details, price, mrp, stock, image, imageUrl, categoryIds };
  }

  static validatePatch(body = {}) {
    const hasName = body.name !== undefined;
    const hasDesc = body.description !== undefined;
    const hasDetails = body.details !== undefined;
    const hasPrice = body.price !== undefined;
    const hasStock = body.stock !== undefined;

    if (!hasName && !hasDesc && !hasDetails && !hasPrice && !hasStock) {
      throw new HttpError(400, 'VALIDATION', 'Provide at least one field to update.', {
        body: 'include name, description, details, price, or stock',
      });
    }

    const name = hasName ? String(body.name ?? '').trim() : null;
    const description = hasDesc ? String(body.description ?? '').trim() : null;
    const details = hasDetails ? ProductEntity.normalizeDetails(body.details) : undefined;
    const price = hasPrice ? (body.price === null || body.price === '' ? NaN : Number(body.price)) : null;
    const stock = hasStock ? (body.stock === null || body.stock === '' ? NaN : toInt(body.stock)) : null;

    validator()
      .check(!hasName || (name.length >= 2 && name.length <= 120), 'name', 'must be 2 to 120 characters')
      .check(!hasDesc || description.length <= 400, 'description', 'must be 400 characters or fewer')
      .check(!hasPrice || (Number.isFinite(price) && price >= 0 && price <= 10000000), 'price', 'must be 0 or more')
      .check(!hasStock || (Number.isInteger(stock) && stock >= 0 && stock <= 100000), 'stock', 'must be a whole number, 0 or more')
      .throwIfAny();

    return { name, description, hasDetails, details, price, stock };
  }
}

module.exports = { ProductEntity };
