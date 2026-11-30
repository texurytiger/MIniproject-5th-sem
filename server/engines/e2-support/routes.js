/**
 * E2 · Customer support tickets.
 *   Customer (ticket:create_own, ticket:read_own): opens a ticket on their own order, reads and replies.
 *   CUSTOMER_SUPPORT (ticket:read, ticket:resolve): sees the queue, replies, resolves once with
 *     REFUND    -> a refund request (Finance still approves the money: maker-checker),
 *     EXCHANGE  -> a free replacement order (stock reserved, goes through the warehouse like any order),
 *     NO_ACTION -> an explanation to the customer.
 * Every route is guarded (and therefore audited).
 */
const express = require('express');
const data = require('../e3-data');
const { requireUser, guard } = require('../e1-access/session');
const { HttpError, wrap, validator, toInt } = require('../../core/http');

const r = express.Router();
const CATEGORIES = ['DAMAGED', 'WRONG_ITEM', 'MISSING_ITEM', 'NOT_DELIVERED', 'QUALITY', 'OTHER'];
const RESOLUTIONS = ['REFUND', 'EXCHANGE', 'NO_ACTION'];
const RESOLVE_ERRORS = {
  NOT_FOUND: [404, 'Ticket not found.'],
  NOT_OPEN: [409, 'This ticket is already resolved.'],
  NO_PAID_TX: [409, 'This order has no successful payment, so there is nothing to refund.'],
  DUPLICATE_REFUND: [409, 'A refund for this order is already in progress.'],
  NOT_DELIVERED: [409, 'An exchange is only possible once the order has been delivered.'],
  NO_ITEMS: [400, 'Pick at least one item from the order to replace.'],
  OUT_OF_STOCK: [409, 'Not enough stock for a replacement right now.'],
};

const readBody = (v, body, field = 'body') => {
  const text = String(body || '').trim();
  v.check(text.length >= 2 && text.length <= 1000, field, 'write 2 to 1000 characters');
  return text;
};

/* ---------- customer ---------- */
const ownerOfTicket = async (req) => {
  const ticket = await data.tickets.byId(toInt(req.params.id));
  if (!ticket) throw new HttpError(404, 'NOT_FOUND', 'Ticket not found.');
  req.ticket = ticket;
  return ticket.customerId;
};

r.get('/my/tickets', requireUser, guard('ticket', 'read_own', (req) => req.user.id), wrap(async (req, res) => {
  res.json({ tickets: await data.tickets.list({ customerId: req.user.id }) });
}));

r.post('/my/tickets', requireUser, guard('ticket', 'create_own', (req) => req.user.id), wrap(async (req, res) => {
  const orderId = toInt(req.body.orderId);
  const category = String(req.body.category || '').toUpperCase();
  const subject = String(req.body.subject || '').trim();
  const v = validator()
    .check(Number.isInteger(orderId) && orderId > 0, 'orderId', 'pick one of your orders')
    .check(CATEGORIES.includes(category), 'category', `must be one of ${CATEGORIES.join(', ')}`)
    .check(subject.length >= 3 && subject.length <= 120, 'subject', 'must be 3 to 120 characters');
  const body = readBody(v, req.body.body);
  v.throwIfAny();
  const order = await data.orders.byId(orderId);
  if (!order || order.customerId !== req.user.id) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
  if (order.status === 'PENDING_PAYMENT') throw new HttpError(409, 'NOT_PAID', 'Pay for the order first, or cancel it from your orders page.');
  if (await data.tickets.hasOpen(orderId)) throw new HttpError(409, 'DUPLICATE_TICKET', 'You already have an open ticket for this order. Add a message to it instead.');
  res.status(201).json({ ticket: await data.tickets.create({ orderId, customerId: req.user.id, category, subject, body }) });
}));

r.get('/my/tickets/:id', requireUser, guard('ticket', 'read_own', ownerOfTicket), (req, res) => res.json({ ticket: req.ticket }));

r.post('/my/tickets/:id/messages', requireUser, guard('ticket', 'read_own', ownerOfTicket), wrap(async (req, res) => {
  const v = validator(); const body = readBody(v, req.body.body); v.throwIfAny();
  if (!(await data.tickets.addMessage(req.ticket.id, { authorId: req.user.id, authorRole: req.user.role, body }))) {
    throw new HttpError(409, 'NOT_OPEN', 'This ticket is resolved. Open a new one if you still need help.');
  }
  res.status(201).json({ ticket: await data.tickets.byId(req.ticket.id) });
}));

/* ---------- support ---------- */
r.get('/support/tickets', requireUser, guard('ticket', 'read'), wrap(async (req, res) => {
  const status = ['OPEN', 'RESOLVED'].includes(req.query.status) ? req.query.status : null;
  res.json({ tickets: await data.tickets.list({ status }) });
}));

r.get('/support/tickets/:id', requireUser, guard('ticket', 'read'), wrap(async (req, res) => {
  const ticket = await data.tickets.byId(toInt(req.params.id));
  if (!ticket) throw new HttpError(404, 'NOT_FOUND', 'Ticket not found.');
  res.json({ ticket, order: await data.orders.byId(ticket.orderId) });
}));

r.post('/support/tickets/:id/messages', requireUser, guard('ticket', 'resolve'), wrap(async (req, res) => {
  const v = validator(); const body = readBody(v, req.body.body); v.throwIfAny();
  const id = toInt(req.params.id);
  if (!(await data.tickets.addMessage(id, { authorId: req.user.id, authorRole: req.user.role, body }))) {
    const exists = await data.tickets.byId(id);
    throw exists ? new HttpError(409, 'NOT_OPEN', 'This ticket is already resolved.') : new HttpError(404, 'NOT_FOUND', 'Ticket not found.');
  }
  res.status(201).json({ ticket: await data.tickets.byId(id) });
}));

r.post('/support/tickets/:id/resolve', requireUser, guard('ticket', 'resolve'), wrap(async (req, res) => {
  const resolution = String(req.body.resolution || '').toUpperCase();
  const note = String(req.body.note || '').trim();
  const productIds = Array.isArray(req.body.productIds) ? [...new Set(req.body.productIds.map(toInt).filter(Number.isInteger))] : null;
  validator()
    .check(RESOLUTIONS.includes(resolution), 'resolution', 'must be REFUND, EXCHANGE or NO_ACTION')
    .check(note.length >= 3 && note.length <= 500, 'note', 'explain the decision to the customer (3 to 500 characters)')
    .throwIfAny();
  const result = await data.tickets.resolve(toInt(req.params.id), { agentId: req.user.id, agentRole: req.user.role, resolution, note, productIds });
  if (!result.ok) { const [status, message] = RESOLVE_ERRORS[result.code]; throw new HttpError(status, result.code, message, result.details); }
  res.json({ ticket: result.ticket });
}));

module.exports = r;
