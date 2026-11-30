/**
 * Junior -> senior roles, teams, promotions, refund limit + escalation, support tickets (refund / exchange),
 * stock taken at checkout, warehouse transitions, and seller -> warehouse intake.
 *   npm run db:reset && npm run dev          (terminal 1)
 *   node --test tests/operations.test.js     (terminal 2)
 */
const test = require('node:test');
const assert = require('node:assert');

const BASE = process.env.API || 'http://localhost:4000/api';
const PW = 'Password@123';

async function call(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch { /* 204 */ }
  return { status: res.status, data };
}
const tok = async (email, role, portal = 'staff', password = PW) => (await call('POST', '/auth/login', { body: { email, password, portal, role } })).data.token;
const admin = () => tok('admin@team3.test', null, 'admin');
const customer = () => tok('customer@team3.test', 'CUSTOMER');
const warehouse = () => tok('warehouse@team3.test');
const stockOf = async (id) => (await call('GET', '/ops/stock', { token: await warehouse() })).data.products.find((p) => p.id === id).stock;
const ship = { shippingName: 'Arjun Mehta', shippingAddress: '12th Main, Indiranagar, Bengaluru', shippingPincode: '560038', shippingPhone: '9876543210' };

/** Place + pay an order as the demo customer. */
async function paidOrder(items) {
  const c = await customer();
  const o = await call('POST', '/orders', { token: c, body: { items, ...ship } });
  assert.equal(o.status, 201, JSON.stringify(o.data));
  const paid = await call('POST', `/orders/${o.data.order.id}/pay`, { token: c, body: { method: 'UPI', details: { upiId: 'arjun@okaxis' } } });
  assert.equal(paid.data.order.status, 'PAID', JSON.stringify(paid.data));
  return o.data.order.id;
}
/** Warehouse walks an order PAID -> PACKED -> SHIPPED -> DELIVERED, one legal step at a time. */
async function deliver(orderId) {
  const w = await warehouse();
  for (const status of ['PACKED', 'SHIPPED', 'DELIVERED']) {
    const r = await call('PATCH', `/ops/orders/${orderId}/status`, { token: w, body: { status, note: 'test' } });
    assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.data)}`);
  }
}

/* ---------------- roles ---------------- */
test('TC-OP-01 junior -> senior roles: associates inherit up, managers add powers', async () => {
  const fa = (await call('GET', '/auth/me', { token: await tok('finance.associate@team3.test') })).data;
  assert.deepEqual(fa.roleChain, ['FINANCE_ASSOCIATE', 'EMPLOYEE']);
  assert.ok(fa.permissions.includes('refund:approve') && !fa.permissions.includes('refund:approve_any'));
  const wa = await tok('warehouse.associate@team3.test');
  assert.equal((await call('PATCH', '/ops/stock/1', { token: wa, body: { stock: 30 } })).status, 403, 'associate cannot correct stock');
  assert.equal((await call('GET', '/ops/orders', { token: wa })).status, 200, 'associate sees the queue');
  const sup = (await call('GET', '/auth/me', { token: await tok('support@team3.test') })).data;
  assert.deepEqual(sup.roleChain, ['CUSTOMER_SUPPORT', 'EMPLOYEE']);
  assert.ok(sup.permissions.includes('ticket:resolve'));
});

/* ---------------- promotion ---------------- */
test('TC-OP-02 promotion: HR requests, Admin approves; the person leaves their old team', async () => {
  const roles = (await call('GET', '/admin/roles', { token: await admin() })).data.roles;
  const rid = (n) => roles.find((r) => r.name === n).id;
  const email = `promo${Date.now()}@team3.test`;
  const hr = await tok('hr@team3.test');
  const made = await call('POST', '/accounts/requests', { token: hr, body: { type: 'CREATE', name: 'Promo Person', email, roleId: rid('WAREHOUSE_ASSOCIATE'), reason: 'hired' } });
  await call('PUT', `/accounts/requests/${made.data.request.id}/approve`, { token: await admin(), body: { tempPassword: 'TempPass123' } });
  const user = (await call('GET', '/accounts/directory', { token: hr })).data.users.find((u) => u.email === email);
  const w = await warehouse();
  assert.equal((await call('POST', '/team/members', { token: w, body: { userId: user.id } })).status, 201);

  const same = await call('POST', '/accounts/requests', { token: hr, body: { type: 'PROMOTE', targetUserId: user.id, roleId: rid('WAREHOUSE_ASSOCIATE'), reason: 'same role' } });
  assert.equal(same.status, 400, 'cannot "promote" to the role they already have');
  const bad = await call('POST', '/accounts/requests', { token: hr, body: { type: 'PROMOTE', targetUserId: user.id, roleId: rid('ADMIN'), reason: 'too much' } });
  assert.equal(bad.status, 400, 'HR cannot promote anyone to ADMIN');
  const req = await call('POST', '/accounts/requests', { token: hr, body: { type: 'PROMOTE', targetUserId: user.id, roleId: rid('WAREHOUSE_STAFF'), reason: 'great work' } });
  assert.equal(req.status, 201);
  assert.equal((await call('PUT', `/accounts/requests/${req.data.request.id}/approve`, { token: hr })).status, 403, 'HR cannot approve its own request');
  assert.equal((await call('PUT', `/accounts/requests/${req.data.request.id}/approve`, { token: await admin() })).status, 200);
  const staff = (await call('GET', '/admin/staff', { token: await admin() })).data.users.find((u) => u.email === email);
  assert.equal(staff.role, 'WAREHOUSE_STAFF');
  assert.equal(staff.managerId, null, 'promotion takes them out of the old team');
});

/* ---------------- teams ---------------- */
test('TC-OP-03 teams: officers only see unassigned associates of their own department', async () => {
  const w = await warehouse();
  const team = (await call('GET', '/team', { token: w })).data;
  assert.equal(team.associateRole, 'WAREHOUSE_ASSOCIATE');
  assert.ok(team.members.some((m) => m.email === 'warehouse.associate@team3.test'), 'seeded associate is in the manager team');
  const free = team.available.find((m) => m.email === 'warehouse.associate2@team3.test');
  assert.ok(free, 'an unassigned associate is offered');
  assert.ok(!team.available.some((m) => m.email === 'warehouse.associate@team3.test'), 'people already in a team are not offered');

  const fin = await tok('finance@team3.test');
  const wrong = await call('POST', '/team/members', { token: fin, body: { userId: free.id } });
  assert.equal(wrong.status, 409); assert.equal(wrong.data.error, 'WRONG_ROLE');
  assert.equal((await call('POST', '/team/members', { token: w, body: { userId: free.id } })).status, 201);
  const again = await call('POST', '/team/members', { token: w, body: { userId: free.id } });
  assert.equal(again.status, 409); assert.equal(again.data.error, 'ALREADY_IN_TEAM');
  assert.equal((await call('DELETE', `/team/members/${free.id}`, { token: w })).status, 204);
  assert.equal((await call('GET', '/team', { token: await tok('hr@team3.test') })).status, 403, 'HR has no team');
  assert.equal((await call('GET', '/team', { token: await tok('warehouse.associate@team3.test') })).status, 403, 'associates cannot manage teams');
});

/* ---------------- stock + warehouse transitions ---------------- */
test('TC-OP-04 checkout takes stock; not enough stock -> 409; cancelling puts it back', async () => {
  const before = await stockOf(1);
  const c = await customer();
  const o = await call('POST', '/orders', { token: c, body: { items: [{ productId: 1, quantity: 2 }], ...ship } });
  assert.equal(o.status, 201);
  assert.equal(await stockOf(1), before - 2, 'stock reduced at checkout');
  const cancel = await call('POST', `/customer/orders/${o.data.order.id}/cancel`, { token: c, body: { reason: 'changed my mind' } });
  assert.equal(cancel.status, 200);
  assert.equal(await stockOf(1), before, 'stock back after cancel');
  const tooMany = await call('POST', '/orders', { token: c, body: { items: [{ productId: 4, quantity: 50 }], ...ship } });
  assert.equal(tooMany.status, 409); assert.equal(tooMany.data.error, 'OUT_OF_STOCK');
});

test('TC-OP-05 warehouse cannot skip steps: PAID -> DELIVERED is 409; DELIVERED is final', async () => {
  const id = await paidOrder([{ productId: 1, quantity: 1 }]);
  const w = await warehouse();
  const skip = await call('PATCH', `/ops/orders/${id}/status`, { token: w, body: { status: 'DELIVERED' } });
  assert.equal(skip.status, 409); assert.equal(skip.data.error, 'INVALID_TRANSITION');
  await deliver(id);
  assert.equal((await call('PATCH', `/ops/orders/${id}/status`, { token: w, body: { status: 'CANCELLED' } })).status, 409);
});

/* ---------------- refunds ---------------- */
test('TC-OP-06 refund limit: associate decides small ones; big ones are escalated to their own officer', async () => {
  const fa = await tok('finance.associate@team3.test');
  const fo = await tok('finance@team3.test');
  const c = await customer();

  const small = await paidOrder([{ productId: 1, quantity: 1 }]);          // ₹1,299: within the ₹5,000 limit
  await deliver(small);
  assert.equal((await call('POST', `/customer/orders/${small}/refund`, { token: c, body: { reason: 'Did not fit my phone' } })).status, 200);
  const smallRefund = (await call('GET', '/ops/refunds', { token: fa })).data.refunds.find((r) => r.orderId === small);
  assert.ok(smallRefund, 'the customer request now creates a real refund row');
  assert.equal((await call('PATCH', `/ops/refunds/${smallRefund.id}`, { token: fa, body: { decision: 'APPROVED' } })).status, 200);

  const big = await paidOrder([{ productId: 2, quantity: 1 }]);            // ₹29,990: above the limit
  await deliver(big);
  await call('POST', `/customer/orders/${big}/refund`, { token: c, body: { reason: 'Left ear cup is silent' } });
  const bigRefund = (await call('GET', '/ops/refunds', { token: fa })).data.refunds.find((r) => r.orderId === big);
  const blocked = await call('PATCH', `/ops/refunds/${bigRefund.id}`, { token: fa, body: { decision: 'APPROVED' } });
  assert.equal(blocked.status, 403); assert.equal(blocked.data.error, 'ABOVE_LIMIT');
  const esc = await call('POST', `/ops/refunds/${bigRefund.id}/escalate`, { token: fa });
  assert.equal(esc.status, 200);
  assert.equal(esc.data.escalatedTo.name, 'Priya Finance', 'goes to the associate own officer');
  const row = (await call('GET', '/ops/refunds', { token: fo })).data.refunds.find((r) => r.id === bigRefund.id);
  assert.ok(row.escalatedAt && row.escalatedToName === 'Priya Finance');
  assert.equal((await call('PATCH', `/ops/refunds/${bigRefund.id}`, { token: fo, body: { decision: 'APPROVED' } })).status, 200, 'the officer can approve any amount');
});

/* ---------------- support tickets ---------------- */
test('TC-OP-07 support: ticket -> conversation -> EXCHANGE creates a free replacement order and takes stock', async () => {
  const c = await customer();
  const sup = await tok('support@team3.test');
  const id = await paidOrder([{ productId: 3, quantity: 1 }]);
  await deliver(id);
  const t = await call('POST', '/my/tickets', { token: c, body: { orderId: id, category: 'DAMAGED', subject: 'Earbud case cracked', body: 'The charging case arrived cracked.' } });
  assert.equal(t.status, 201);
  const dup = await call('POST', '/my/tickets', { token: c, body: { orderId: id, category: 'OTHER', subject: 'again', body: 'again' } });
  assert.equal(dup.status, 409); assert.equal(dup.data.error, 'DUPLICATE_TICKET');

  const tid = t.data.ticket.id;
  assert.equal((await call('POST', `/support/tickets/${tid}/messages`, { token: sup, body: { body: 'Sorry! Can you share a photo?' } })).status, 201);
  assert.equal((await call('POST', `/my/tickets/${tid}/messages`, { token: c, body: { body: 'Sent to your email.' } })).status, 201);

  const before = await stockOf(3);
  const r = await call('POST', `/support/tickets/${tid}/resolve`, { token: sup, body: { resolution: 'EXCHANGE', note: 'Sending a new set today.' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.ticket.status, 'RESOLVED');
  assert.ok(r.data.ticket.exchangeOrderId);
  assert.equal(await stockOf(3), before - 1, 'replacement takes stock');
  const repl = (await call('GET', '/ops/orders', { token: await warehouse() })).data.orders.find((o) => o.id === r.data.ticket.exchangeOrderId);
  assert.equal(repl.status, 'PAID'); assert.equal(repl.total, 0, 'free replacement, in the warehouse queue');
  assert.equal((await call('POST', `/my/tickets/${tid}/messages`, { token: c, body: { body: 'thanks' } })).status, 409, 'resolved tickets are closed');
});

test('TC-OP-08 support: REFUND resolution raises a refund for Finance; NO_ACTION needs a note', async () => {
  const c = await customer();
  const sup = await tok('support@team3.test');
  const id = await paidOrder([{ productId: 11, quantity: 1 }]);
  const t = (await call('POST', '/my/tickets', { token: c, body: { orderId: id, category: 'QUALITY', subject: 'Serum smells off', body: 'It smells strange.' } })).data.ticket;
  assert.equal((await call('POST', `/support/tickets/${t.id}/resolve`, { token: sup, body: { resolution: 'NO_ACTION', note: '' } })).status, 400);
  const r = await call('POST', `/support/tickets/${t.id}/resolve`, { token: sup, body: { resolution: 'REFUND', note: 'Refunding in full.' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.ticket.refundId);
  const refund = (await call('GET', '/ops/refunds', { token: await tok('finance@team3.test') })).data.refunds.find((x) => x.id === r.data.ticket.refundId);
  assert.equal(refund.status, 'REQUESTED'); assert.equal(refund.raisedByName, 'Isha Support');
});

test('TC-OP-09 tickets are private: other customers 403, sellers 403, support cannot use customer routes', async () => {
  const c = await customer();
  const id = await paidOrder([{ productId: 1, quantity: 1 }]);
  const t = (await call('POST', '/my/tickets', { token: c, body: { orderId: id, category: 'OTHER', subject: 'Question', body: 'Where is my invoice?' } })).data.ticket;
  const otherEmail = `tk${Date.now()}@team3.test`;
  await call('POST', '/auth/register', { body: { name: 'Other Buyer', email: otherEmail, password: PW } });
  const other = await tok(otherEmail, 'CUSTOMER');
  const peek = await call('GET', `/my/tickets/${t.id}`, { token: other });
  assert.equal(peek.status, 403); assert.equal(peek.data.error, 'NOT_OWNER');
  assert.equal((await call('POST', '/my/tickets', { token: other, body: { orderId: id, category: 'OTHER', subject: 'not mine', body: 'not mine' } })).status, 404);
  assert.equal((await call('GET', '/support/tickets', { token: await tok('seller1@team3.test', 'SELLER') })).status, 403);
  assert.equal((await call('GET', `/my/tickets/${t.id}`, { token: await tok('support@team3.test') })).status, 403);
});

/* ---------------- intake ---------------- */
test('TC-OP-10 intake is in MySQL: manager confirms (stock up once), associate cannot, sellers declare own products only', async () => {
  const w = await warehouse();
  const list = await call('GET', '/ops/intake', { token: w });
  assert.equal(list.status, 200, JSON.stringify(list.data));
  const pending = list.data.shipments.find((s) => s.status === 'PENDING_INSPECTION');
  assert.ok(pending);
  assert.equal((await call('POST', `/ops/intake/${pending.id}/confirm`, { token: await tok('warehouse.associate@team3.test'), body: { receivedQty: 3 } })).status, 403);
  const before = await stockOf(pending.productId);
  const ok = await call('POST', `/ops/intake/${pending.id}/confirm`, { token: w, body: { receivedQty: 3, bayLocation: 'Bay T-1' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(await stockOf(pending.productId), before + 3);
  const twice = await call('POST', `/ops/intake/${pending.id}/confirm`, { token: w, body: { receivedQty: 3 } });
  assert.equal(twice.status, 409);
  assert.equal(await stockOf(pending.productId), before + 3, 'confirming twice does not add stock twice');

  const s1 = await tok('seller1@team3.test', 'SELLER');
  const mine = await call('POST', '/seller/intake', { token: s1, body: { productId: 1, expectedQty: 12, carrier: 'Own van' } });
  assert.equal(mine.status, 201); assert.equal(mine.data.shipment.sellerName, 'Kavya Crafts');
  const notMine = await call('POST', '/seller/intake', { token: s1, body: { productId: 3, expectedQty: 12 } });
  assert.equal(notMine.status, 403); assert.equal(notMine.data.error, 'NOT_OWNER');
});
