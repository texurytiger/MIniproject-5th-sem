// E4 WT end-to-end flow tests against the running API and database:
//   1. CustomerOrders: timeline, cancel rules, and DELIVERED-only refund enforcement
//   2. LogisticsIntake: dock confirmation stock update and 409 duplicate-confirm guard
//   3. Search pagination: numbered pages with safe defaults
const test = require('node:test');
const assert = require('node:assert');

const BASE = process.env.API || 'http://localhost:4000/api';
const PW = 'Password@123';

async function call(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch { }
  return { status: res.status, data };
}

const tok = async (email, role, portal = 'staff') => (
  await call('POST', '/auth/login', { body: { email, password: PW, portal, role } })
).data.token;

const customer = () => tok('customer@team3.test', 'CUSTOMER');
const warehouse = () => tok('warehouse@team3.test');
const seller1 = () => tok('seller1@team3.test', 'SELLER');
const stockOf = async (id) => (await call('GET', '/ops/stock', { token: await warehouse() })).data.products.find((p) => p.id === id).stock;

const ship = {
  shippingName: 'Arjun Mehta',
  shippingAddress: '12th Main, Indiranagar, Bengaluru',
  shippingPincode: '560038',
  shippingPhone: '9876543210',
};

async function createPaidOrder(productId = 1, quantity = 1) {
  const c = await customer();
  const created = await call('POST', '/orders', { token: c, body: { items: [{ productId, quantity }], ...ship } });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const paid = await call('POST', `/orders/${created.data.order.id}/pay`, {
    token: c,
    body: { method: 'UPI', details: { upiId: 'arjun@okaxis' } },
  });
  assert.equal(paid.status, 201, JSON.stringify(paid.data));
  return created.data.order.id;
}

test('TC-E4-WT-01 CustomerOrders returns items and chronological timeline, scoped to owner', async () => {
  const c = await customer();
  const orderId = await createPaidOrder(1, 1);

  const list = await call('GET', '/customer/orders', { token: c });
  assert.equal(list.status, 200);
  const found = list.data.orders.find((o) => o.id === orderId);
  assert.ok(found, 'order appears in customer order list');
  assert.ok(Array.isArray(found.items) && found.items.length === 1);
  assert.ok(Array.isArray(found.timeline) && found.timeline.length >= 2);

  const detail = await call('GET', `/customer/orders/${orderId}`, { token: c });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.order.id, orderId);

  const otherEmail = `e4cust${Date.now()}@team3.test`;
  await call('POST', '/auth/register', { body: { name: 'Other Customer', email: otherEmail, password: PW } });
  const other = await tok(otherEmail, 'CUSTOMER');
  const peek = await call('GET', `/customer/orders/${orderId}`, { token: other });
  assert.equal(peek.status, 404);
});

test('TC-E4-WT-02 CustomerOrders cancel succeeds while PAID, blocks once PACKED, and restores stock', async () => {
  const c = await customer();
  const w = await warehouse();

  const before = await stockOf(1);
  const cancelId = await createPaidOrder(1, 2);
  assert.equal(await stockOf(1), before - 2);

  const cancelled = await call('POST', `/customer/orders/${cancelId}/cancel`, {
    token: c,
    body: { reason: 'Ordered by mistake' },
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.order.status, 'CANCELLED');
  assert.equal(await stockOf(1), before, 'stock restored after cancellation');

  const afterList = (await call('GET', '/customer/orders', { token: c })).data.orders.find((o) => o.id === cancelId);
  assert.ok(afterList.timeline.some((ev) => ev.toStatus === 'CANCELLED'), 'timeline records cancellation');

  const packedId = await createPaidOrder(1, 1);
  assert.equal((await call('PATCH', `/ops/orders/${packedId}/status`, { token: w, body: { status: 'PACKED', note: 'Packed' } })).status, 200);
  const tooLate = await call('POST', `/customer/orders/${packedId}/cancel`, {
    token: c,
    body: { reason: 'Too late to cancel' },
  });
  assert.equal(tooLate.status, 409);
  assert.equal(tooLate.data.error, 'CANNOT_CANCEL');
});

test('TC-E4-WT-03 CustomerOrders refund is allowed only after DELIVERED and blocks duplicates', async () => {
  const c = await customer();
  const w = await warehouse();
  const orderId = await createPaidOrder(1, 1);

  const paidRefund = await call('POST', `/customer/orders/${orderId}/refund`, {
    token: c,
    body: { reason: 'Trying refund before delivery' },
  });
  assert.equal(paidRefund.status, 409);
  assert.equal(paidRefund.data.error, 'INVALID_REFUND_STATE');

  assert.equal((await call('PATCH', `/ops/orders/${orderId}/status`, { token: w, body: { status: 'PACKED', note: 'Packed' } })).status, 200);
  const packedRefund = await call('POST', `/customer/orders/${orderId}/refund`, {
    token: c,
    body: { reason: 'Trying refund while packed' },
  });
  assert.equal(packedRefund.status, 409);
  assert.equal(packedRefund.data.error, 'INVALID_REFUND_STATE');

  assert.equal((await call('PATCH', `/ops/orders/${orderId}/status`, { token: w, body: { status: 'SHIPPED', note: 'Shipped' } })).status, 200);
  const shippedRefund = await call('POST', `/customer/orders/${orderId}/refund`, {
    token: c,
    body: { reason: 'Trying refund in transit' },
  });
  assert.equal(shippedRefund.status, 409);
  assert.equal(shippedRefund.data.error, 'INVALID_REFUND_STATE');

  assert.equal((await call('PATCH', `/ops/orders/${orderId}/status`, { token: w, body: { status: 'DELIVERED', note: 'Delivered' } })).status, 200);
  const shortReason = await call('POST', `/customer/orders/${orderId}/refund`, {
    token: c,
    body: { reason: 'bad' },
  });
  assert.equal(shortReason.status, 400);
  assert.equal(shortReason.data.error, 'VALIDATION');

  const okRefund = await call('POST', `/customer/orders/${orderId}/refund`, {
    token: c,
    body: { reason: 'Item arrived with a cracked stand' },
  });
  assert.equal(okRefund.status, 200);
  assert.ok(okRefund.data.refundId);

  const withTimeline = (await call('GET', '/customer/orders', { token: c })).data.orders.find((o) => o.id === orderId);
  assert.ok(withTimeline.timeline.some((ev) => /Refund requested/.test(ev.note)), 'timeline records refund request');

  const dupRefund = await call('POST', `/customer/orders/${orderId}/refund`, {
    token: c,
    body: { reason: 'Duplicate refund submission' },
  });
  assert.equal(dupRefund.status, 409);
  assert.equal(dupRefund.data.error, 'DUPLICATE_REFUND');
});

test('TC-E4-WT-04 LogisticsIntake confirms stock once, restores SOLD_OUT, and blocks duplicate confirm with 409', async () => {
  const w = await warehouse();
  const s1 = await seller1();

  const mine = (await call('GET', '/seller/products', { token: s1 })).data.products.find((p) => p.status === 'APPROVED');
  const originalStock = mine.stock;
  await call('PATCH', `/catalog/products/${mine.id}`, { token: s1, body: { stock: 0 } });
  assert.equal(await stockOf(mine.id), 0);

  const badCreate = await call('POST', '/ops/intake/new', { token: w, body: { productId: mine.id, expectedQty: 0 } });
  assert.equal(badCreate.status, 400);

  const created = await call('POST', '/ops/intake/new', {
    token: w,
    body: { productId: mine.id, expectedQty: 5, carrier: 'E4 Test Van', notes: 'Dock intake test' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.shipment.status, 'PENDING_INSPECTION');
  assert.equal(await stockOf(mine.id), 0, 'declaring intake does not change stock before confirmation');

  const sid = created.data.shipment.id;
  const confirmed = await call('POST', `/ops/intake/${sid}/confirm`, {
    token: w,
    body: { receivedQty: 5, bayLocation: 'Bay B-04', notes: 'Verified at dock' },
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.shipment.status, 'RECEIVED');
  assert.equal(confirmed.data.shipment.receivedQty, 5);
  assert.equal(confirmed.data.updatedProduct.stock, 5);
  assert.equal(confirmed.data.updatedProduct.status, 'APPROVED');

  const dupConfirm = await call('POST', `/ops/intake/${sid}/confirm`, {
    token: w,
    body: { receivedQty: 5, bayLocation: 'Bay B-04' },
  });
  assert.equal(dupConfirm.status, 409);
  assert.equal(dupConfirm.data.error, 'ALREADY_DECIDED');
  assert.equal(await stockOf(mine.id), 5, 'duplicate confirm must not add stock twice');

  const rejectAfter = await call('POST', `/ops/intake/${sid}/reject`, {
    token: w,
    body: { reason: 'Too late to reject' },
  });
  assert.equal(rejectAfter.status, 409);
  assert.equal(rejectAfter.data.error, 'ALREADY_DECIDED');

  const second = await call('POST', '/ops/intake/new', { token: w, body: { productId: mine.id, expectedQty: 3 } });
  const sid2 = second.data.shipment.id;
  const rejected = await call('POST', `/ops/intake/${sid2}/reject`, {
    token: w,
    body: { reason: 'Damaged outer carton' },
  });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.data.shipment.status, 'REJECTED');
  assert.equal(await stockOf(mine.id), 5);
  const confirmRejected = await call('POST', `/ops/intake/${sid2}/confirm`, { token: w, body: { receivedQty: 3 } });
  assert.equal(confirmRejected.status, 409);
  assert.equal(confirmRejected.data.error, 'ALREADY_DECIDED');

  await call('PATCH', `/catalog/products/${mine.id}`, { token: s1, body: { stock: originalStock } });
});

test('TC-E4-WT-05 search pagination returns metadata and non-overlapping pages', async () => {
  const def = await call('GET', '/catalog/products');
  assert.equal(def.status, 200);
  assert.equal(def.data.page, 1);
  assert.equal(def.data.pageSize, 24);
  assert.ok(def.data.total >= def.data.products.length);
  assert.equal(def.data.totalPages, Math.max(1, Math.ceil(def.data.total / 24)));

  const p1 = await call('GET', '/catalog/products?limit=4&page=1');
  const p2 = await call('GET', '/catalog/products?limit=4&page=2');
  assert.equal(p1.status, 200);
  assert.equal(p2.status, 200);
  assert.equal(p1.data.total, p2.data.total);
  assert.equal(p1.data.totalPages, Math.ceil(p1.data.total / 4));
  if (p1.data.total > 4) {
    const ids1 = new Set(p1.data.products.map((p) => p.id));
    assert.ok(p2.data.products.length > 0);
    assert.ok(p2.data.products.every((p) => !ids1.has(p.id)), 'page 2 must not overlap page 1');
  }
});
