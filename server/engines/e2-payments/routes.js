/**
 * E2 · Payment Simulator & Customer Order API routes.
 * Every route is protected by E1 requireUser + guard().
 */
const express = require('express');
const data = require('../e3-data');
const { requireUser, guard } = require('../e1-access/session');
const { HttpError, wrap, toInt } = require('../../core/http');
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

/** Place a PENDING_PAYMENT order. */
r.post('/orders', requireUser, guard('order', 'create'), wrap(async (req, res) => {
  const order = await paymentSimulator.createOrder(req.user.id, req.body);
  res.status(201).json({ order });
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
