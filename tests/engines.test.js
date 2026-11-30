/**
 * E2 / E3 / E4 partial tests (Sprint 2) against the running API and database.
 *   npm run db:reset && npm run dev     (terminal 1)
 *   npm run test:engines                (terminal 2)
 */
const test = require('node:test');
const assert = require('node:assert');
const mysql = require('mysql2/promise');
const config = require('../server/config');

const BASE = process.env.API || 'http://localhost:4000/api';
const PW = 'Password@123';

async function call(method, path, { body, token, raw } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: raw !== undefined ? raw : body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data, headers: res.headers };
}
const login = async (email, role) => (await call('POST', '/auth/login', { body: { email, password: PW, portal: 'staff', role } })).data.token;

/* ---------------- E2 · catalog rules ---------------- */
test('TC-E2-01 storefront shows only APPROVED products', async () => {
  const { data } = await call('GET', '/catalog/products?limit=60');
  assert.ok(data.products.length > 0);
  assert.ok(data.products.every((p) => p.status === 'APPROVED'));
});

test('TC-E2-02 seller sets stock to 0 -> SOLD_OUT and hidden; restock -> APPROVED', async () => {
  const seller = await login('seller1@team3.test', 'SELLER');
  const mine = (await call('GET', '/seller/products', { token: seller })).data.products.find((p) => p.status === 'APPROVED');
  const zero = await call('PATCH', `/catalog/products/${mine.id}`, { token: seller, body: { stock: 0 } });
  assert.equal(zero.data.product.status, 'SOLD_OUT');
  const listed = (await call('GET', '/catalog/products?limit=60')).data.products.some((p) => p.id === mine.id);
  assert.equal(listed, false);
  const back = await call('PATCH', `/catalog/products/${mine.id}`, { token: seller, body: { stock: mine.stock } });
  assert.equal(back.data.product.status, 'APPROVED');
});

test('TC-E2-03 negative price / fractional stock -> 400 with field messages, nothing saved', async () => {
  const seller = await login('seller1@team3.test', 'SELLER');
  const mine = (await call('GET', '/seller/products', { token: seller })).data.products[0];
  const r = await call('PATCH', `/catalog/products/${mine.id}`, { token: seller, body: { price: -5, stock: 1.5 } });
  assert.equal(r.status, 400);
  assert.ok(r.data.details.price && r.data.details.stock);
  const after = (await call('GET', '/seller/products', { token: seller })).data.products.find((p) => p.id === mine.id);
  assert.equal(after.price, mine.price);
});

test('TC-E2-04 warehouse can correct stock but cannot change price', async () => {
  const wh = await login('warehouse@team3.test', 'WAREHOUSE_STAFF');
  const ok = await call('PATCH', '/ops/stock/1', { token: wh, body: { stock: 24 } });
  assert.equal(ok.status, 200);
  const price = await call('PATCH', '/catalog/products/1', { token: wh, body: { price: 1 } });
  assert.equal(price.status, 403);
});

/* ---------------- E3 · database ---------------- */
async function db() { return mysql.createConnection(config.db); }

test('TC-E3-01 CHECK constraint refuses negative stock even if code is bypassed', async () => {
  const c = await db();
  await assert.rejects(c.query('UPDATE products SET stock = -1 WHERE id = 1'), /CONSTRAINT|check/i);
  await c.end();
});

test('TC-E3-02 UNIQUE email refuses a duplicate account at database level', async () => {
  const c = await db();
  await assert.rejects(c.query("INSERT INTO users (name, email, password_hash, role_id) VALUES ('X', 'customer@team3.test', 'x', 2)"), /Duplicate/);
  await c.end();
});

test('TC-E3-03 foreign key refuses a product for a seller that does not exist', async () => {
  const c = await db();
  try {
    // stock 1: since chk_prod_stock_status (stock 0 cannot be APPROVED) only the foreign key may refuse this row.
    await assert.rejects(c.query("INSERT INTO products (seller_id, name, price, mrp, stock, image) VALUES (9999, 'Ghost', 1, 1, 1, 'book')"), /foreign key/i);
  } finally {
    await c.end();                                   // always close, or a failure here keeps the whole test run open
  }
});

test('TC-E3-04 grant + revoke run in one transaction: a bad id rolls back the whole change', async () => {
  const c = await db();
  const [[before]] = await c.query('SELECT COUNT(*) AS n FROM role_permissions WHERE role_id = 7');
  await c.beginTransaction();
  await c.query('INSERT INTO role_permissions (role_id, permission_id) VALUES (7, 8)');
  await assert.rejects(c.query('INSERT INTO role_permissions (role_id, permission_id) VALUES (7, 99999)'), /foreign key/i);
  await c.rollback();
  const [[after]] = await c.query('SELECT COUNT(*) AS n FROM role_permissions WHERE role_id = 7');
  assert.equal(after.n, before.n);
  await c.end();
});

test('TC-E3-05 SQL injection text in search is treated as plain text', async () => {
  const r = await call('GET', `/catalog/products?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.products.length, 0);
});

/* ---------------- E4 · web layer ---------------- */
test('TC-E4-01 broken JSON body -> 400 BAD_JSON in the standard error format', async () => {
  const r = await call('POST', '/auth/login', { raw: '{"email": ' });
  assert.equal(r.status, 400);
  assert.equal(r.data.error, 'BAD_JSON');
  assert.ok(r.data.message);
});

test('TC-E4-02 unknown API route -> 404 JSON, not an HTML page', async () => {
  const r = await call('GET', '/does-not-exist');
  assert.equal(r.status, 404);
  assert.equal(r.data.error, 'NOT_FOUND');
});

test('TC-E4-03 security headers present; framework not advertised', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('TC-E4-04 body over 100 KB is refused', async () => {
  const r = await call('POST', '/auth/login', { raw: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(120 * 1024) }) });
  assert.equal(r.status >= 400 && r.status < 500, true);
});

/* ---------------- E2 · PaymentSimulator (Strategy Pattern) ---------------- */
test('TC-E2-05 PaymentStrategy UPI, Card & NetBanking: success, simulated failure, and 403 unauthorized', async () => {
  const cust1 = await login('customer@team3.test', 'CUSTOMER');
  const seller = await login('seller1@team3.test', 'SELLER');
  const orderBody = {
    items: [{ productId: 1, quantity: 1 }],
    shippingName: 'Arjun Mehta',
    shippingAddress: '12th Main, Indiranagar, Bengaluru',
    shippingPincode: '560038',
    shippingPhone: '9876543210',
  };

  // Create order #A -> simulate failure then UPI success
  const ordA = (await call('POST', '/orders', { token: cust1, body: orderBody })).data.order;
  assert.equal(ordA.status, 'PENDING_PAYMENT');

  // Seller cannot call payment:create -> 403
  const unauth = await call('POST', `/orders/${ordA.id}/pay`, {
    token: seller,
    body: { method: 'UPI', details: { upiId: 'seller@upi' } },
  });
  assert.equal(unauth.status, 403);

  // Another customer cannot pay for cust1's order -> 403 NOT_OWNER
  const cust2Email = `othercust${Date.now()}@team3.test`;
  await call('POST', '/auth/register', { body: { name: 'Other Buyer', email: cust2Email, password: 'Password@123' } });
  const cust2 = await login(cust2Email, 'CUSTOMER');
  const wrongOwner = await call('POST', '/payments/simulate', {
    token: cust2,
    body: { orderId: ordA.id, method: 'UPI', details: { upiId: 'other@okaxis' } },
  });
  assert.equal(wrongOwner.status, 403);
  assert.equal(wrongOwner.data.error, 'NOT_OWNER');

  // Simulated UPI failure leaves order PENDING_PAYMENT
  const upiFail = await call('POST', '/payments/simulate', {
    token: cust1,
    body: { orderId: ordA.id, method: 'UPI', details: { upiId: 'fail@okaxis' } },
  });
  assert.equal(upiFail.status, 201);
  assert.equal(upiFail.data.transaction.status, 'FAILED');
  assert.equal(upiFail.data.order.status, 'PENDING_PAYMENT');

  // UPI success moves order to PAID
  const upiOk = await call('POST', `/orders/${ordA.id}/pay`, {
    token: cust1,
    body: { method: 'UPI', details: { upiId: 'arjun@okaxis' } },
  });
  assert.equal(upiOk.status, 201);
  assert.equal(upiOk.data.transaction.status, 'SUCCESS');
  assert.equal(upiOk.data.order.status, 'PAID');

  // Card & NetBanking success + failure paths
  const ordB = (await call('POST', '/orders', { token: cust1, body: orderBody })).data.order;
  const cardFail = await call('POST', '/payments/simulate', {
    token: cust1,
    body: { orderId: ordB.id, method: 'CARD', details: { cardNumber: '4000000000000002', expiry: '12/29', cvv: '123' } },
  });
  assert.equal(cardFail.data.transaction.status, 'FAILED');
  const cardOk = await call('POST', '/payments/simulate', {
    token: cust1,
    body: { orderId: ordB.id, method: 'CARD', details: { cardNumber: '4111111111111111', expiry: '12/29', cvv: '123' } },
  });
  assert.equal(cardOk.data.transaction.status, 'SUCCESS');
  assert.equal(cardOk.data.order.status, 'PAID');

  const ordC = (await call('POST', '/orders', { token: cust1, body: orderBody })).data.order;
  const nbFail = await call('POST', '/payments/simulate', {
    token: cust1,
    body: { orderId: ordC.id, method: 'NETBANKING', details: { bankCode: 'FAIL_BANK' } },
  });
  assert.equal(nbFail.data.transaction.status, 'FAILED');
  const nbOk = await call('POST', '/payments/simulate', {
    token: cust1,
    body: { orderId: ordC.id, method: 'NETBANKING', details: { bankCode: 'HDFC' } },
  });
  assert.equal(nbOk.data.transaction.status, 'SUCCESS');
  assert.equal(nbOk.data.order.status, 'PAID');

  const mine = await call('GET', '/payments/mine', { token: cust1 });
  assert.equal(mine.status, 200);
  assert.ok(mine.data.payments.length >= 6);
});

/* ---------------- E2 · Seller Product Rename & Safe Delete ---------------- */
test('TC-E2-06 seller rename & delete: own succeeds, other seller returns 403 NOT_OWNER, referenced returns 409', async () => {
  const seller1 = await login('seller1@team3.test', 'SELLER');
  const seller2 = await login('seller2@team3.test', 'SELLER');

  const created = await call('POST', '/seller/products', {
    token: seller1,
    body: { name: 'Temp Brass Lamp', description: 'Initial', price: 2500, stock: 5, categoryIds: [4] },
  });
  assert.equal(created.status, 201);
  const pid = created.data.product.id;

  // Rename own product
  const renamed = await call('PATCH', `/catalog/products/${pid}`, {
    token: seller1,
    body: { name: 'Hammered Brass Lamp', description: 'Updated description' },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.product.name, 'Hammered Brass Lamp');
  assert.equal(renamed.data.product.description, 'Updated description');

  // Another seller cannot rename or delete -> 403 NOT_OWNER
  const stealPatch = await call('PATCH', `/catalog/products/${pid}`, {
    token: seller2,
    body: { name: 'Hijacked' },
  });
  assert.equal(stealPatch.status, 403);
  assert.equal(stealPatch.data.error, 'NOT_OWNER');

  const stealDel = await call('DELETE', `/catalog/products/${pid}`, { token: seller2 });
  assert.equal(stealDel.status, 403);
  assert.equal(stealDel.data.error, 'NOT_OWNER');

  // Product referenced by order_items (#1 belongs to seller1) cannot be deleted -> 409 IN_USE
  const inUse = await call('DELETE', '/catalog/products/1', { token: seller1 });
  assert.equal(inUse.status, 409);
  assert.equal(inUse.data.error, 'IN_USE');

  // Unreferenced own product deletes cleanly -> 204
  const delOk = await call('DELETE', `/catalog/products/${pid}`, { token: seller1 });
  assert.equal(delOk.status, 204);
});

/* ---------------- E2 · Seller Orders, Payments & Analytics Scoping ---------------- */
test('TC-E2-07 seller orders, payments, and analytics are strictly scoped to own seller_id', async () => {
  const seller1 = await login('seller1@team3.test', 'SELLER'); // id 3
  const cust = await login('customer@team3.test', 'CUSTOMER');

  assert.equal((await call('GET', '/seller/orders', { token: cust })).status, 403);
  assert.equal((await call('GET', '/seller/payments', { token: cust })).status, 403);
  assert.equal((await call('GET', '/seller/analytics', { token: cust })).status, 403);

  const ordersRes = await call('GET', '/seller/orders', { token: seller1 });
  assert.equal(ordersRes.status, 200);
  assert.ok(ordersRes.data.orders.length > 0);
  // Seed order #2 only belongs to seller2 (product #3 True Wireless Bud); seller1 must NOT see it
  assert.equal(ordersRes.data.orders.some((o) => o.orderId === 2), false);

  const payRes = await call('GET', '/seller/payments', { token: seller1 });
  assert.equal(payRes.status, 200);
  assert.ok(payRes.data.payments.length > 0);
  assert.equal(payRes.data.payments.some((p) => p.orderId === 2), false);

  const analyticsRes = await call('GET', '/seller/analytics', { token: seller1 });
  assert.equal(analyticsRes.status, 200);
  assert.equal(analyticsRes.data.available, true);
  assert.ok(analyticsRes.data.totals.revenue > 0);
  assert.equal(analyticsRes.data.byProduct.some((p) => p.productId === 3), false);
});

/* ---------------- E2 · HR Candidate State Machine ---------------- */
test('TC-E2-08 HR candidate pipeline: valid transitions succeed, invalid fail 400, unauthorized get 403', async () => {
  const hr = await login('hr@team3.test', 'HR');
  const wh = await login('warehouse@team3.test', 'WAREHOUSE_STAFF');

  assert.equal((await call('GET', '/hr/candidates', { token: wh })).status, 403);

  const list = await call('GET', '/hr/candidates', { token: hr });
  assert.equal(list.status, 200);
  assert.ok(list.data.candidates.length >= 5);

  const applied = list.data.candidates.find((c) => c.status === 'APPLIED');
  assert.ok(applied);

  // Invalid jump APPLIED -> OFFERED -> 400 INVALID_TRANSITION
  const badJump = await call('PATCH', `/hr/candidates/${applied.id}/status`, {
    token: hr,
    body: { status: 'OFFERED' },
  });
  assert.equal(badJump.status, 400);
  assert.equal(badJump.data.error, 'INVALID_TRANSITION');

  // Valid transitions: APPLIED -> SHORTLISTED -> INTERVIEWED -> OFFERED
  const s1 = await call('PATCH', `/hr/candidates/${applied.id}/status`, { token: hr, body: { status: 'SHORTLISTED' } });
  assert.equal(s1.status, 200);
  assert.equal(s1.data.candidate.status, 'SHORTLISTED');

  const s2 = await call('PATCH', `/hr/candidates/${applied.id}/status`, { token: hr, body: { status: 'INTERVIEWED' } });
  assert.equal(s2.status, 200);
  assert.equal(s2.data.candidate.status, 'INTERVIEWED');

  const s3 = await call('PATCH', `/hr/candidates/${applied.id}/status`, { token: hr, body: { status: 'OFFERED' } });
  assert.equal(s3.status, 200);
  assert.equal(s3.data.candidate.status, 'OFFERED');

  // Terminal REJECTED -> OFFERED -> 400 INVALID_TRANSITION
  const rejected = list.data.candidates.find((c) => c.status === 'REJECTED');
  assert.ok(rejected);
  const badRejected = await call('PATCH', `/hr/candidates/${rejected.id}/status`, {
    token: hr,
    body: { status: 'OFFERED' },
  });
  assert.equal(badRejected.status, 400);
  assert.equal(badRejected.data.error, 'INVALID_TRANSITION');
});
