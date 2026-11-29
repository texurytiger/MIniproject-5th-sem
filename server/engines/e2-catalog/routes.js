/**
 * E2 · Catalog, Shop, Seller Portal, and Warehouse Operations API routes.
 * Business logic lives in CatalogService + ProductEntity; E1 guard() protects every non-public route.
 */
const express = require('express');
const data = require('../e3-data');
const { guard, requireUser } = require('../e1-access/session');
const { HttpError, wrap, toInt } = require('../../core/http');
const { SHOP_STATUS } = require('../e2-common/statuses');
const { CatalogService, SALES_PENDING } = require('./CatalogService');

const r = express.Router();
const catalogService = new CatalogService();

const ownerOfProduct = async (req) => {
  const p = await data.catalog.byId(toInt(req.params.id));
  if (!p) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
  req.product = p;
  return p.sellerId;
};
const self = (req) => req.user.id;

/**
 * Seller approval: a SELLER may change products only once an admin has approved their shop.
 * Runs AFTER guard(), so the permission check and its audit row still happen first.
 */
const requireApprovedShop = wrap(async (req, _res, next) => {
  if (req.user.role !== 'SELLER') return next();
  const shop = await data.shops.bySeller(req.user.id);
  if (!shop || shop.status !== SHOP_STATUS.APPROVED) {
    throw new HttpError(
      403,
      'SHOP_NOT_APPROVED',
      shop && shop.status === SHOP_STATUS.REJECTED
        ? 'Your shop was not approved, so products are locked. See My shop for the reason and when you can apply again.'
        : 'Your shop is waiting for admin approval. You can change products once it is approved.'
    );
  }
  return next();
});

/* ---------- public storefront ---------- */
r.get('/catalog/categories', wrap(async (_req, res) => {
  res.json({ categories: await catalogService.listCategories() });
}));

r.get('/catalog/products', wrap(async (req, res) => {
  res.json(await catalogService.searchStorefront(req.query));
}));

r.get('/catalog/products/:id', wrap(async (req, res) => {
  res.json({ product: await catalogService.getPublicProduct(req.params.id) });
}));

r.get('/shops/:slug', wrap(async (req, res) => {
  res.json(await catalogService.getPublicShop(req.params.slug));
}));

/* ---------- seller ---------- */
r.get('/seller/products', requireUser, guard('product', 'create'), wrap(async (req, res) => {
  res.json({ products: await catalogService.listSellerProducts(req.user.id) });
}));

r.post(
  '/seller/products/upload-image',
  requireUser,
  guard('product', 'create'),
  requireApprovedShop,
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '5mb' }),
  wrap(async (req, res) => {
    const imageUrl = catalogService.saveUploadedProductImage(req.user.id, req.body);
    res.json({ imageUrl });
  })
);

r.post('/seller/products', requireUser, guard('product', 'create'), requireApprovedShop, wrap(async (req, res) => {
  const product = await catalogService.createProduct(req.user.id, req.body);
  res.status(201).json({ product });
}));

/** FR-10: Seller rename / description / price / stock edit (own products only). */
r.patch('/catalog/products/:id', requireUser, guard('product', 'update', ownerOfProduct), requireApprovedShop, wrap(async (req, res) => {
  const product = await catalogService.updateProduct(req.product.id, req.body);
  res.json({ product });
}));

/** FR-10: Safe product deletion (own products only). */
r.delete('/catalog/products/:id', requireUser, guard('product', 'delete', ownerOfProduct), requireApprovedShop, wrap(async (req, res) => {
  await catalogService.deleteProduct(req.product.id);
  res.status(204).end();
}));

r.put('/seller/products/:id/categories', requireUser, guard('product', 'update', ownerOfProduct), requireApprovedShop, wrap(async (req, res) => {
  const product = await catalogService.setProductCategories(req.product.id, req.body.categoryIds);
  res.json({ product });
}));

r.put('/seller/products/:id/featured', requireUser, guard('product', 'update', ownerOfProduct), requireApprovedShop, wrap(async (req, res) => {
  const product = await catalogService.setProductFeatured(req.product.id, req.body.featured);
  res.json({ product });
}));

r.get('/seller/shop', requireUser, guard('shop', 'update', self), wrap(async (req, res) => {
  res.json(await catalogService.getSellerShop(req.user.id));
}));

r.post('/seller/shop/reapply', requireUser, guard('shop', 'update', self), wrap(async (req, res) => {
  res.json({ shop: await catalogService.reapplySellerShop(req.user.id) });
}));

r.put('/seller/shop', requireUser, guard('shop', 'update', self), wrap(async (req, res) => {
  res.json({ shop: await catalogService.saveSellerShop(req.user.id, req.body) });
}));

r.post(
  '/seller/shop/:field(logo|banner)',
  requireUser,
  guard('shop', 'update', self),
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '2mb' }),
  wrap(async (req, res) => {
    res.json({ shop: await catalogService.uploadShopImage(req.user.id, req.params.field, req.body) });
  })
);

r.get('/seller/stats', requireUser, guard('product', 'create'), wrap(async (req, res) => {
  res.json(await catalogService.getSellerStats(req.user.id));
}));

r.get('/seller/products/:id/stats', requireUser, guard('product', 'update', ownerOfProduct), wrap(async (req, res) => {
  res.json({ product: req.product, sales: SALES_PENDING });
}));

/** Seller orders, payments, and sales analytics (strictly scoped to caller's seller_id). */
r.get('/seller/orders', requireUser, guard('product', 'create'), wrap(async (req, res) => {
  res.json({ orders: await catalogService.getSellerOrders(req.user.id) });
}));

r.get('/seller/payments', requireUser, guard('product', 'create'), wrap(async (req, res) => {
  res.json({ payments: await catalogService.getSellerPayments(req.user.id) });
}));

r.get('/seller/analytics', requireUser, guard('product', 'create'), wrap(async (req, res) => {
  res.json(await catalogService.getSellerAnalytics(req.user.id));
}));

/* ---------- staff / admin ---------- */
r.get('/ops/stock', requireUser, guard('stock', 'read'), wrap(async (_req, res) => {
  res.json({ products: await catalogService.getOpsStock() });
}));

r.patch('/ops/stock/:id', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  res.json({ product: await catalogService.correctOpsStock(req.params.id, req.body.stock) });
}));

r.post('/ops/orders/reset', requireUser, guard('order', 'update_status'), wrap(async (_req, res) => {
  res.json({ ok: true, orders: await catalogService.resetOpsOrders() });
}));

r.get('/ops/orders', requireUser, guard('order', 'read'), wrap(async (_req, res) => {
  res.json({ orders: await catalogService.getOpsOrders() });
}));

r.patch('/ops/orders/:id/status', requireUser, guard('order', 'update_status'), wrap(async (req, res) => {
  const order = await catalogService.updateOpsOrderStatus(req.params.id, req.body.status, req.body.note, req.user.id);
  res.json({ ok: true, order });
}));

r.post('/ops/orders/:id/issue', requireUser, guard('order', 'update_status'), wrap(async (req, res) => {
  const order = await catalogService.reportOpsOrderIssue(req.params.id, req.body.reason, req.body.note, req.user.id);
  res.json({ ok: true, order });
}));

r.get('/admin/products', requireUser, guard('product', 'approve'), wrap(async (_req, res) => {
  res.json({ products: await catalogService.getPendingProducts() });
}));

r.put('/catalog/products/:id/approve', requireUser, guard('product', 'approve'), wrap(async (req, res) => {
  res.json({ product: await catalogService.approveProduct(req.params.id) });
}));

r.get('/admin/categories', requireUser, guard('category', 'manage'), wrap(async (_req, res) => {
  res.json({ categories: await catalogService.listAdminCategories() });
}));

r.post('/admin/categories', requireUser, guard('category', 'manage'), wrap(async (req, res) => {
  res.status(201).json(await catalogService.createAdminCategory(req.body));
}));

r.put('/admin/categories/:id', requireUser, guard('category', 'manage'), wrap(async (req, res) => {
  await catalogService.updateAdminCategory(req.params.id, req.body);
  res.json({ ok: true });
}));

r.delete('/admin/categories/:id', requireUser, guard('category', 'manage'), wrap(async (req, res) => {
  await catalogService.deleteAdminCategory(req.params.id);
  res.status(204).end();
}));

r.get('/admin/overview', requireUser, guard('role', 'manage'), wrap(async (_req, res) => {
  res.json(await catalogService.getAdminOverview());
}));

module.exports = r;
