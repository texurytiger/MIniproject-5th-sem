/**
 * Checkout: server-side shipping fee, idempotent order placement, 10-minute payment window, unapproved shops,
 * saved addresses.
 *   npm run db:reset && npm run dev        (terminal 1)
 *   node --test tests/checkout.test.js     (terminal 2)
 */
const test = require('node:test');
const assert = require('node:assert');
const mysql = require('mysql2/promise');
const config = require('../server/config');

const BASE = process.env.API || 'http://localhost:4000/api';
const PW = 'Password@123';
const db = () => mysql.createConnection({ ...config.db });

async function call(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch { /* 204 */ }
  return { status: res.status, data };
}
const tok = async (email, role, portal = 'staff') => (await call('POST', '/auth/login', { body: { email, password: PW, portal, role } })).data.token;
const customer = () => tok('customer@team3.test', 'CUSTOMER');
const typed = (pincode) => ({ shippingName: 'Arjun Mehta', shippingAddress: 'Flat 4, 12th Main', shippingPincode: pincode, shippingPhone: '9876543210' });
const stockOf = async (id) => (await call('GET', '/ops/stock', { token: await tok('warehouse@team3.test') })).data.products.find((p) => p.id === id).stock;

test('CO-01 shipping fee: base + per km inside our zones, flat outside, free above the threshold', async () => {
  const c = await customer();
  const local = (await call('POST', '/checkout/quote', { token: c, body: { items: [{ productId: 1, quantity: 1 }], ...typed('560038') } })).data;
  assert.equal(local.kind, 'LOCAL'); assert.equal(local.area, 'Indiranagar');
  assert.equal(local.fee, Math.round(config.checkout.shippingBase + config.checkout.shippingPerKm * local.km));
  assert.equal(local.total, local.subtotal + local.fee);
  const far = (await call('POST', '/checkout/quote', { token: c, body: { items: [{ productId: 1, quantity: 1 }], ...typed('500033') } })).data;
  assert.equal(far.kind, 'COURIER'); assert.equal(far.fee, config.checkout.shippingOutstation);
  const big = (await call('POST', '/checkout/quote', { token: c, body: { items: [{ productId: 2, quantity: 1 }], ...typed('500033') } })).data;
  assert.ok(big.subtotal >= config.checkout.freeShippingAbove); assert.equal(big.fee, 0);
  const tooMany = (await call('POST', '/checkout/quote', { token: c, body: { items: [{ productId: 4, quantity: 50 }], ...typed('560038') } })).data;
  assert.equal(tooMany.canOrder, false); assert.match(tooMany.lines[0].problem, /only \d+ left/);
});

test('CO-02 the browser cannot set its own shipping fee', async () => {
  const r = await call('POST', '/orders', { token: await customer(), body: { items: [{ productId: 1, quantity: 1 }], ...typed('500033'), shippingFee: 0 } });
  assert.equal(r.status, 201);
  assert.equal(r.data.order.shippingFee, config.checkout.shippingOutstation, 'server fee, not the 0 sent by the browser');
  assert.ok(r.data.order.expiresAt, 'unpaid orders carry a payment deadline');
});

test('CO-03 the same checkout click sent twice creates ONE order and takes stock once', async () => {
  const c = await customer();
  const key = `test-${Date.now()}-abc`;
  const before = await stockOf(11);
  const body = { items: [{ productId: 11, quantity: 1 }], ...typed('560038'), idempotencyKey: key };
  const first = await call('POST', '/orders', { token: c, body });
  const second = await call('POST', '/orders', { token: c, body });
  assert.equal(first.status, 201); assert.equal(second.status, 200);
  assert.equal(second.data.replayed, true);
  assert.equal(second.data.order.id, first.data.order.id);
  assert.equal(await stockOf(11), before - 1);
});

test('CO-04 an unpaid order past its 10-minute window cannot be paid; it is cancelled and the stock comes back', async () => {
  const c = await customer();
  const before = await stockOf(11);
  const o = (await call('POST', '/orders', { token: c, body: { items: [{ productId: 11, quantity: 2 }], ...typed('560038') } })).data.order;
  assert.equal(await stockOf(11), before - 2);
  const conn = await db();
  try { await conn.query('UPDATE orders SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [o.id]); } finally { await conn.end(); }
  const pay = await call('POST', `/orders/${o.id}/pay`, { token: c, body: { method: 'UPI', details: { upiId: 'arjun@okaxis' } } });
  assert.equal(pay.status, 409); assert.equal(pay.data.error, 'ORDER_EXPIRED');
  const mine = (await call('GET', `/customer/orders/${o.id}`, { token: c })).data.order;
  assert.equal(mine.status, 'CANCELLED');
  assert.equal(await stockOf(11), before, 'stock released');
});

test('CO-05 products of a shop that is not approved cannot be bought', async () => {
  const conn = await db();
  try {
    await conn.query("UPDATE shops SET status = 'PENDING' WHERE seller_id = 4");
    const r = await call('POST', '/orders', { token: await customer(), body: { items: [{ productId: 3, quantity: 1 }], ...typed('560038') } });
    assert.equal(r.status, 409); assert.equal(r.data.error, 'NOT_AVAILABLE');
  } finally {
    await conn.query("UPDATE shops SET status = 'APPROVED' WHERE seller_id = 4");
    await conn.end();
  }
});

test('CO-06 address book: own only, one default, orders keep their own copy', async () => {
  const c = await customer();
  const list = (await call('GET', '/my/addresses', { token: c })).data.addresses;
  assert.ok(list.length >= 1 && list.filter((a) => a.isDefault).length === 1, 'demo customer has one default address');
  const added = await call('POST', '/my/addresses', { token: c, body: { label: 'Work', name: 'Arjun Mehta', phone: '9876543210', line1: '5th Floor, Tech Park', city: 'Bengaluru', state: 'Karnataka', pincode: '560103' } });
  assert.equal(added.status, 201); assert.equal(added.data.address.isDefault, false);
  const bad = await call('POST', '/my/addresses', { token: c, body: { label: '', name: 'A', phone: '12', line1: 'x', city: 'B', state: 'K', pincode: '1' } });
  assert.equal(bad.status, 400);
  const switched = (await call('PUT', `/my/addresses/${added.data.address.id}/default`, { token: c })).data.addresses;
  assert.equal(switched.filter((a) => a.isDefault).length, 1);
  assert.ok(switched.find((a) => a.id === added.data.address.id).isDefault);

  const order = (await call('POST', '/orders', { token: c, body: { items: [{ productId: 1, quantity: 1 }], addressId: added.data.address.id } })).data.order;
  assert.match(order.shippingAddress, /Tech Park/); assert.equal(order.shippingPincode, '560103');
  await call('DELETE', `/my/addresses/${added.data.address.id}`, { token: c });
  assert.match((await call('GET', `/customer/orders/${order.id}`, { token: c })).data.order.shippingAddress, /Tech Park/, 'the order kept its copy');
  const after = (await call('GET', '/my/addresses', { token: c })).data.addresses;
  assert.equal(after.filter((a) => a.isDefault).length, 1, 'deleting the default promotes another one');

  const otherEmail = `addr${Date.now()}@team3.test`;
  await call('POST', '/auth/register', { body: { name: 'Other Buyer', email: otherEmail, password: PW } });
  const other = await tok(otherEmail, 'CUSTOMER');
  assert.equal((await call('PUT', `/my/addresses/${after[0].id}`, { token: other, body: { label: 'Mine', name: 'Thief', phone: '9999999999', line1: 'Somewhere far', city: 'Pune', state: 'Maharashtra', pincode: '411001' } })).status, 404);
  assert.equal((await call('POST', '/orders', { token: other, body: { items: [{ productId: 1, quantity: 1 }], addressId: after[0].id } })).status, 404, 'cannot ship to someone else\'s saved address');
  assert.equal((await call('GET', '/my/addresses', { token: await tok('seller1@team3.test', 'SELLER') })).status, 403);
});
