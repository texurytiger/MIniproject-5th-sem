/**
 * E2 · Catalog, Shop, Seller Portal, and Warehouse Operations API routes.
 * Business logic lives in CatalogService + ProductEntity; E1 guard() protects every non-public route.
 */
const express = require('express');
const data = require('../e3-data');
const cache = require('../e1-access/permissionCache');
const config = require('../../config');
const { guard, requireUser } = require('../e1-access/session');
const { HttpError, wrap, validator, toInt } = require('../../core/http');
const { ORDER_STATUS, SHOP_STATUS } = require('../e2-common/statuses');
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

r.get('/products/:id/reviews', wrap(async (req, res) => {
  res.json(await catalogService.listProductReviews(req.params.id, req.query, req.user ? req.user.id : null));
}));

r.post('/products/:id/reviews', requireUser, wrap(async (req, res) => {
  const review = await catalogService.saveProductReview(req.params.id, req.user.id, req.body);
  res.status(201).json({ review });
}));

r.post('/products/:id/reviews/:reviewId/helpful', requireUser, wrap(async (req, res) => {
  const result = await catalogService.markReviewHelpful(req.params.id, req.params.reviewId, req.user.id);
  res.json(result);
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
r.get('/products/pending-approval', requireUser, guard('stock', 'update'), wrap(async (_req, res) => {
  res.json({ products: await catalogService.listPendingProducts() });
}));

r.post('/products/:id/approve-stock', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  const product = await catalogService.verifyAndApproveProduct({
    productId: req.params.id,
    warehouseUserId: req.user.id,
    verifiedStockQty: req.body.verifiedStockQty,
  });
  res.json({ ok: true, product });
}));

r.post('/products/:id/reject-stock', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  const product = await catalogService.rejectProductListing({
    productId: req.params.id,
    warehouseUserId: req.user.id,
    reason: req.body.reason,
  });
  res.json({ ok: true, product });
}));

r.get('/ops/stock', requireUser, guard('stock', 'read'), wrap(async (_req, res) => {
  res.json({ products: await catalogService.getOpsStock() });
}));

r.patch('/ops/stock/:id', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  res.json({ product: await catalogService.correctOpsStock(req.params.id, req.body.stock) });
}));

/* ---------- warehouse logistics intake from sellers (stock:read, stock:update) ---------- */
r.get('/ops/intake', requireUser, guard('stock', 'read'), wrap(async (_req, res) => {
  const shipments = await data.intake.list();
  res.json({ shipments });
}));

r.post('/ops/intake/:id/confirm', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  const id = toInt(req.params.id);
  const receivedQty = toInt(req.body.receivedQty);
  const bayLocation = String(req.body.bayLocation || '').trim();
  const notes = String(req.body.notes || '').trim();

  validator()
    .check(Number.isInteger(receivedQty) && receivedQty > 0 && receivedQty <= 10000, 'receivedQty', 'Must be a positive integer count (1–10,000)')
    .throwIfAny();

  const result = await data.intake.confirm(id, {
    receivedQty,
    bayLocation,
    notes,
    staffName: req.user.name,
    staffUserId: req.user.id,
  });

  if (!result) throw new HttpError(404, 'NOT_FOUND', 'Inbound shipment not found.');
  if (result.error) throw new HttpError(409, 'ALREADY_DECIDED', `This shipment is already ${result.status.toLowerCase()}.`);
  res.json({ ok: true, shipment: result.item, updatedProduct: result.updatedProduct });
}));

r.post('/ops/intake/:id/reject', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  const id = toInt(req.params.id);
  const reason = String(req.body.reason || 'Damaged packaging or barcode mismatch').trim();
  validator().check(reason.length >= 3, 'reason', 'Please specify rejection reason').throwIfAny();

  const result = await data.intake.reject(id, {
    reason,
    staffName: req.user.name,
    staffUserId: req.user.id,
  });

  if (!result) throw new HttpError(404, 'NOT_FOUND', 'Inbound shipment not found.');
  if (result.error) throw new HttpError(409, 'ALREADY_DECIDED', `This shipment is already ${result.status.toLowerCase()}.`);
  res.json({ ok: true, shipment: result });
}));

r.post('/ops/intake/new', requireUser, guard('stock', 'update'), wrap(async (req, res) => {
  const productId = toInt(req.body.productId);
  const expectedQty = toInt(req.body.expectedQty);
  const sellerName = String(req.body.sellerName || '').trim();
  const batchNumber = String(req.body.batchNumber || '').trim();
  const carrier = String(req.body.carrier || '').trim();
  const notes = String(req.body.notes || '').trim();

  validator()
    .check(Number.isInteger(productId) && productId > 0, 'productId', 'Valid product ID is required')
    .check(Number.isInteger(expectedQty) && expectedQty > 0 && expectedQty <= 10000, 'expectedQty', 'Must be between 1 and 10,000')
    .throwIfAny();

  // The seller is always the product's owner (sellerName from the form is ignored on purpose).
  void sellerName;
  const shipment = await data.intake.create({ productId, expectedQty, batchNumber, carrier, notes, declaredBy: req.user.id });
  if (!shipment) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
  res.status(201).json({ ok: true, shipment });
}));

/** D-SHIP: a seller declares a shipment of their OWN product to the warehouse; stock rises only when the warehouse confirms it. */
const ownerOfBodyProduct = async (req) => {
  const p = await data.catalog.byId(toInt(req.body.productId));
  if (!p) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
  return p.sellerId;
};
r.post('/seller/intake', requireUser, guard('product', 'update', ownerOfBodyProduct), requireApprovedShop, wrap(async (req, res) => {
  const productId = toInt(req.body.productId);
  const expectedQty = toInt(req.body.expectedQty);
  validator()
    .check(Number.isInteger(expectedQty) && expectedQty > 0 && expectedQty <= 10000, 'expectedQty', 'Must be between 1 and 10,000')
    .throwIfAny();
  const shipment = await data.intake.create({
    productId, expectedQty, declaredBy: req.user.id,
    batchNumber: String(req.body.batchNumber || '').trim().slice(0, 40),
    carrier: String(req.body.carrier || '').trim().slice(0, 80),
    trackingNumber: String(req.body.trackingNumber || '').trim().slice(0, 60),
    notes: String(req.body.notes || '').trim().slice(0, 500),
  });
  res.status(201).json({ ok: true, shipment });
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

/* ---------- customer orders, timeline, cancel, refund (order:read_own, order:cancel_own, refund:request_own) ---------- */
r.get('/customer/orders', requireUser, guard('order', 'read_own'), wrap(async (req, res) => {
  const orders = await data.orders.byCustomerId(req.user.id);
  res.json({ orders });
}));

r.get('/customer/orders/:id', requireUser, guard('order', 'read_own'), wrap(async (req, res) => {
  const order = await data.orders.byIdForCustomer(toInt(req.params.id), req.user.id);
  if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
  res.json({ order });
}));

r.post('/customer/orders/:id/cancel', requireUser, guard('order', 'cancel_own'), wrap(async (req, res) => {
  const id = toInt(req.params.id);
  const reason = String(req.body.reason || 'Cancelled by customer').trim();
  const existing = await data.orders.byIdForCustomer(id, req.user.id);
  if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
  if (existing.status !== ORDER_STATUS.PAID && existing.status !== ORDER_STATUS.PENDING_PAYMENT) {
    throw new HttpError(409, 'CANNOT_CANCEL', 'Cannot cancel order that has already been packed or shipped.');
  }
  const order = await data.orders.cancelByCustomer(id, req.user.id, reason);
  res.json({ ok: true, order });
}));

r.post('/customer/orders/:id/refund', requireUser, guard('refund', 'request_own'), wrap(async (req, res) => {
  const id = toInt(req.params.id);
  const reason = String(req.body.reason || 'Refund requested by customer').trim();
  validator().check(reason.length >= 5, 'reason', 'Please describe the reason for your refund request (minimum 5 characters)').throwIfAny();
  const existing = await data.orders.byIdForCustomer(id, req.user.id);
  if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
  if (existing.status !== ORDER_STATUS.DELIVERED) {
    throw new HttpError(409, 'INVALID_REFUND_STATE', 'Returns and refunds can only be requested after the order has been delivered to your address.');
  }
  // Create the actual refund row Finance reviews (before, only a history note was written and Finance never saw it).
  const created = await data.finance.requestRefund({ orderId: id, customerId: req.user.id, reason });
  if (created.error === 'DUPLICATE_REFUND') throw new HttpError(409, 'DUPLICATE_REFUND', 'A refund for this order is already in progress.');
  if (created.error === 'NO_PAID_TX') throw new HttpError(409, 'NO_PAID_TX', 'This order has no successful payment to refund.');
  if (created.error) throw new HttpError(409, created.error, 'This order cannot be refunded.');
  const order = await data.orders.requestRefund(id, req.user.id, reason);
  res.json({ ok: true, order, refundId: created.id });
}));

/* ---------- finance & multi-role refund/report routes ---------- */
r.get('/ops/refunds', requireUser, guard('refund', 'approve'), wrap(async (_req, res) => {
  res.json({ refunds: await data.finance.listRefunds() });
}));

/**
 * Refund decisions. FINANCE_ASSOCIATE holds refund:approve (up to REFUND_ASSOCIATE_LIMIT); FINANCE officers also hold
 * refund:approve_any. Above the limit an associate cannot decide: they escalate to their own officer instead.
 */
const canApproveAny = (user) => cache.permissionsOf(user.roleId).permissions.includes('refund:approve_any');

r.patch('/ops/refunds/:id', requireUser, guard('refund', 'approve'), wrap(async (req, res) => {
  const refundId = toInt(req.params.id);
  const decision = String(req.body.decision || '').trim().toUpperCase();
  const note = String(req.body.note || '').trim();
  validator().check(['APPROVED', 'REJECTED'].includes(decision), 'decision', 'Must be APPROVED or REJECTED').throwIfAny();
  const refund = await data.finance.refundById(refundId);
  if (!refund) throw new HttpError(404, 'NOT_FOUND', 'Refund request not found.');
  if (refund.amount > config.refundAssociateLimit && !canApproveAny(req.user)) {
    throw new HttpError(403, 'ABOVE_LIMIT', `Refunds above ₹${config.refundAssociateLimit} need a Finance officer. Escalate it to your officer.`,
      { limit: config.refundAssociateLimit, amount: refund.amount });
  }
  const result = await data.finance.decideRefund({ refundId, decision, actorId: req.user.id, note });
  if (result.error === 'NOT_FOUND') throw new HttpError(404, 'NOT_FOUND', 'Refund request not found.');
  if (result.error === 'ALREADY_DECIDED') throw new HttpError(409, 'CONFLICT', `Refund already ${result.status.toLowerCase()}.`);
  res.json({ ok: true, refund: result.refund });
}));

/** Associate escalates a refund above their limit to THEIR officer (team manager). No team = any officer may take it. */
r.post('/ops/refunds/:id/escalate', requireUser, guard('refund', 'approve'), wrap(async (req, res) => {
  const refund = await data.finance.refundById(toInt(req.params.id));
  if (!refund) throw new HttpError(404, 'NOT_FOUND', 'Refund request not found.');
  if (canApproveAny(req.user)) throw new HttpError(409, 'NOT_NEEDED', 'You can decide refunds of any amount yourself.');
  if (refund.amount <= config.refundAssociateLimit) throw new HttpError(409, 'NOT_NEEDED', `This refund is within your ₹${config.refundAssociateLimit} limit: decide it yourself.`);
  const ok = await data.finance.escalateRefund(refund.id, { actorId: req.user.id, toUserId: req.user.managerId || null });
  if (!ok) throw new HttpError(409, 'CONFLICT', 'This refund is already decided or escalated.');
  const manager = req.user.managerId ? await data.users.byId(req.user.managerId) : null;
  res.json({ ok: true, escalatedTo: manager ? { id: manager.id, name: manager.name } : null });
}));

/** Who may decide what: lets the Refunds page show the limit and the right buttons. */
r.get('/ops/refunds/limits', requireUser, guard('refund', 'approve'), (req, res) => {
  res.json({ associateLimit: config.refundAssociateLimit, canApproveAny: canApproveAny(req.user), managerId: req.user.managerId || null });
});

r.get('/ops/reports', requireUser, guard('report', 'read'), wrap(async (_req, res) => {
  res.json(await data.finance.reports());
}));

/** Customer-scoped read-only payment & refund endpoints (enforces customer_id === req.user.id). */
r.get('/my/payments', requireUser, guard('payment', 'read_own'), wrap(async (req, res) => {
  res.json({ payments: await data.finance.myPayments(req.user.id) });
}));

r.get('/my/refunds', requireUser, guard('refund', 'request_own'), wrap(async (req, res) => {
  res.json({ refunds: await data.finance.myRefunds(req.user.id) });
}));

r.post('/my/refunds', requireUser, guard('refund', 'request_own'), wrap(async (req, res) => {
  const orderId = toInt(req.body.orderId);
  const reason = String(req.body.reason || '').trim();
  validator()
    .check(Number.isInteger(orderId) && orderId > 0, 'orderId', 'Valid order ID required')
    .check(reason.length >= 5 && reason.length <= 300, 'reason', 'Reason must be 5 to 300 characters')
    .throwIfAny();
  const result = await data.finance.requestRefund({ orderId, customerId: req.user.id, reason });
  if (result.error === 'NOT_FOUND') throw new HttpError(404, 'NOT_FOUND', 'Order not found for your account.');
  if (result.error === 'ALREADY_CANCELLED') throw new HttpError(409, 'CONFLICT', 'Order is already cancelled.');
  if (result.error === 'DUPLICATE_REFUND') throw new HttpError(409, 'CONFLICT', 'A refund request already exists for this order.');
  if (result.error === 'NO_PAID_TX') throw new HttpError(400, 'NOT_PAID', 'Only paid orders can be refunded.');
  res.status(201).json({ ok: true, refundId: result.id });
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
