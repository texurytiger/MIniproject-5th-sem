/**
 * E2 · Payment Simulator & Customer Order API routes.
 * Every route is protected by E1 requireUser + guard().
 */
const express = require('express');
const data = require('../e3-data');
const { requireUser, guard } = require('../e1-access/session');
const config = require('../../config');
const { HttpError, wrap, toInt, validator } = require('../../core/http');
const { PaymentSimulator } = require('./PaymentSimulator');

const r = express.Router();
const paymentSimulator = new PaymentSimulator();

const ownerOfOrder = async (req) => {
  const orderId = toInt(req.params.id !== undefined ? req.params.id : req.body && req.body.orderId);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    throw new HttpError(400, 'VALIDATION', 'Please fix the highlighted fields.', { orderId: 'must be a positive integer' });
  }
  const order = await data.orders.byId(orderId);
  if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
  req.order = order;
  return order.customerId;
};

/** Place a PENDING_PAYMENT order. 201 = new; 200 + replayed = the same checkout click sent again (no second order). */
r.post('/orders', requireUser, guard('order', 'create'), wrap(async (req, res) => {
  const { replayed, ...order } = await paymentSimulator.createOrder(req.user.id, req.body, req.get('Idempotency-Key'));
  res.status(replayed ? 200 : 201).json({ order, replayed: !!replayed });
}));

/** Checkout preview: current prices, per-item stock problems, shipping fee for the address, total. Nothing is saved. */
r.post('/checkout/quote', requireUser, guard('order', 'create'), wrap(async (req, res) => {
  res.json(await paymentSimulator.quote(req.user.id, req.body));
}));

/* ---------- saved addresses (own rows only) ---------- */
const self = (req) => req.user.id;
function readAddressBody(body) {
  const a = {
    label: String(body.label || '').trim(), name: String(body.name || '').trim(), phone: String(body.phone || '').trim(),
    line1: String(body.line1 || '').trim(), line2: String(body.line2 || '').trim(), city: String(body.city || '').trim(),
    state: String(body.state || '').trim(), pincode: String(body.pincode || '').trim(), isDefault: !!body.isDefault,
  };
  validator()
    .check(a.label.length >= 1 && a.label.length <= 30, 'label', 'must be 1 to 30 characters (e.g. Home)')
    .check(a.name.length >= 2 && a.name.length <= 80, 'name', 'must be 2 to 80 characters')
    .check(/^\d{10,15}$/.test(a.phone), 'phone', 'must be 10 to 15 digits')
    .check(a.line1.length >= 5 && a.line1.length <= 200, 'line1', 'must be 5 to 200 characters')
    .check(a.line2.length <= 200, 'line2', 'must be 200 characters or fewer')
    .check(a.city.length >= 2 && a.city.length <= 60, 'city', 'must be 2 to 60 characters')
    .check(a.state.length >= 2 && a.state.length <= 60, 'state', 'must be 2 to 60 characters')
    .check(/^\d{6}$/.test(a.pincode), 'pincode', 'must be a 6-digit pincode')
    .throwIfAny();
  return a;
}

r.get('/my/addresses', requireUser, guard('address', 'read_own', self), wrap(async (req, res) => {
  res.json({ addresses: await data.addresses.list(req.user.id), max: config.checkout.maxAddresses });
}));

r.post('/my/addresses', requireUser, guard('address', 'update_own', self), wrap(async (req, res) => {
  const a = readAddressBody(req.body);
  if ((await data.addresses.count(req.user.id)) >= config.checkout.maxAddresses) {
    throw new HttpError(409, 'TOO_MANY_ADDRESSES', `You can save up to ${config.checkout.maxAddresses} addresses. Delete one first.`);
  }
  res.status(201).json({ address: await data.addresses.create(req.user.id, a) });
}));

r.put('/my/addresses/:id', requireUser, guard('address', 'update_own', self), wrap(async (req, res) => {
  const updated = await data.addresses.update(toInt(req.params.id), req.user.id, readAddressBody(req.body));
  if (!updated) throw new HttpError(404, 'NOT_FOUND', 'Address not found.');
  res.json({ address: updated });
}));

r.put('/my/addresses/:id/default', requireUser, guard('address', 'update_own', self), wrap(async (req, res) => {
  if (!(await data.addresses.setDefault(toInt(req.params.id), req.user.id))) throw new HttpError(404, 'NOT_FOUND', 'Address not found.');
  res.json({ addresses: await data.addresses.list(req.user.id) });
}));

r.delete('/my/addresses/:id', requireUser, guard('address', 'update_own', self), wrap(async (req, res) => {
  if (!(await data.addresses.remove(toInt(req.params.id), req.user.id))) throw new HttpError(404, 'NOT_FOUND', 'Address not found.');
  res.status(204).end();
}));

/** Customer's own orders. */
r.get('/orders/mine', requireUser, guard('order', 'read_own'), wrap(async (req, res) => {
  const orders = await paymentSimulator.listCustomerOrders(req.user.id);
  res.json({ orders });
}));

/** Simulate payment for an order (body contains orderId, method, details, idempotencyKey?). */
r.post('/payments/simulate', requireUser, guard('payment', 'create', ownerOfOrder), wrap(async (req, res) => {
  const result = await paymentSimulator.simulatePayment({
    orderId: req.order.id,
    actorId: req.user.id,
    method: req.body.method,
    details: req.body.details || {},
    idempotencyKey: req.body.idempotencyKey || req.get('Idempotency-Key') || null,
  });
  res.status(result.idempotent ? 200 : 201).json(result);
}));

/** Alternate REST path: pay for a specific order ID. */
r.post('/orders/:id/pay', requireUser, guard('payment', 'create', ownerOfOrder), wrap(async (req, res) => {
  const result = await paymentSimulator.simulatePayment({
    orderId: req.order.id,
    actorId: req.user.id,
    method: req.body.method,
    details: req.body.details || {},
    idempotencyKey: req.body.idempotencyKey || req.get('Idempotency-Key') || null,
  });
  res.status(result.idempotent ? 200 : 201).json(result);
}));

/** Customer's own payment history. */
r.get('/payments/mine', requireUser, guard('payment', 'read_own'), wrap(async (req, res) => {
  const payments = await paymentSimulator.listCustomerPayments(req.user.id);
  res.json({ payments });
}));

/** Finance / Admin view of all simulated payments. */
r.get('/ops/payments', requireUser, guard('payment', 'read'), wrap(async (_req, res) => {
  const payments = await paymentSimulator.listAllPayments();
  res.json({ payments });
}));

module.exports = r;
