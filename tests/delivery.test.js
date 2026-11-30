/**
 * Own-fleet delivery: planning, assignment, driver flow, permissions.
 *   npm run db:reset && npm run dev        (terminal 1)
 *   node --test tests/delivery.test.js     (terminal 2)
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
const tok = async (email, role, portal = 'staff') => (await call('POST', '/auth/login', { body: { email, password: PW, portal, role } })).data.token;
const manager = () => tok('warehouse@team3.test');
const driver1 = () => tok('driver1@team3.test');
const driver2 = () => tok('driver2@team3.test');
const customer = () => tok('customer@team3.test', 'CUSTOMER');

/** A paid order to `pincode`, packed by the warehouse. */
async function packedOrder(pincode, productId = 1) {
  const c = await customer();
  const o = await call('POST', '/orders', { token: c, body: { items: [{ productId, quantity: 1 }], shippingName: 'Arjun Mehta', shippingAddress: 'Flat 4, 12th Main', shippingPincode: pincode, shippingPhone: '9876543210' } });
  assert.equal(o.status, 201, JSON.stringify(o.data));
  await call('POST', `/orders/${o.data.order.id}/pay`, { token: c, body: { method: 'UPI', details: { upiId: 'arjun@okaxis' } } });
  const p = await call('PATCH', `/ops/orders/${o.data.order.id}/status`, { token: await manager(), body: { status: 'PACKED', note: 'test' } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  return o.data.order.id;
}

test('DL-01 who may see what: manager and admin see the board; drivers, associates and customers do not', async () => {
  assert.equal((await call('GET', '/ops/delivery/board', { token: await manager() })).status, 200);
  assert.equal((await call('GET', '/ops/delivery/board', { token: await tok('admin@team3.test', null, 'admin') })).status, 200);
  assert.equal((await call('GET', '/ops/delivery/board', { token: await driver1() })).status, 403);
  assert.equal((await call('GET', '/ops/delivery/board', { token: await tok('warehouse.associate@team3.test') })).status, 403);
  assert.equal((await call('GET', '/ops/delivery/board', { token: await customer() })).status, 403);
  assert.equal((await call('GET', '/driver/runs', { token: await customer() })).status, 403);
  const roles = (await call('GET', '/accounts/roles', { token: await tok('hr@team3.test') })).data.roles.map((r) => r.name);
  assert.ok(roles.includes('DELIVERY_DRIVER'), 'HR can request driver accounts');
});

test('DL-02 full run: plan (route order) -> start -> OUT_FOR_DELIVERY -> delivered / failed -> run DONE', async () => {
  const a = await packedOrder('560066');           // Whitefield
  const b = await packedOrder('560038');           // Indiranagar
  const extra = await packedOrder('560102');       // HSR, for the busy-driver check
  const m = await manager();

  const board = (await call('GET', '/ops/delivery/board', { token: m })).data;
  assert.ok([a, b, extra].every((id) => board.ready.local.some((o) => o.id === id)), 'packed local orders are ready');
  const preview = await call('POST', '/ops/delivery/preview', { token: m, body: { orderIds: [a, b] } });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.data.stops.map((s) => s.id), [b, a], 'nearer Indiranagar first, then Whitefield');
  assert.ok(preview.data.totalKm > 0);

  const d1 = (await call('GET', '/auth/me', { token: await driver1() })).data.user;
  const made = await call('POST', '/ops/delivery/runs', { token: m, body: { driverId: d1.id, orderIds: [a, b] } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const run = made.data.run;
  assert.deepEqual(run.stops.map((s) => [s.orderId, s.stopNo]), [[b, 1], [a, 2]]);

  const again = await call('POST', '/ops/delivery/runs', { token: m, body: { driverId: d1.id, orderIds: [a] } });
  assert.equal(again.status, 409, 'an order cannot be in two runs');
  const busy = await call('POST', '/ops/delivery/runs', { token: m, body: { driverId: d1.id, orderIds: [extra] } });
  assert.equal(busy.status, 409); assert.equal(busy.data.error, 'DRIVER_BUSY');

  const early = await call('POST', `/driver/runs/${run.id}/stops/${b}/delivered`, { token: await driver1() });
  assert.equal(early.status, 409); assert.equal(early.data.error, 'NOT_ON_ROUTE');
  const other = await call('POST', `/driver/runs/${run.id}/start`, { token: await driver2() });
  assert.equal(other.status, 403); assert.equal(other.data.error, 'NOT_OWNER');

  const started = await call('POST', `/driver/runs/${run.id}/start`, { token: await driver1() });
  assert.equal(started.status, 200);
  assert.equal(started.data.run.status, 'ON_ROUTE');
  const mine = (await call('GET', `/customer/orders/${b}`, { token: await customer() })).data.order;
  assert.equal(mine.status, 'OUT_FOR_DELIVERY', 'the customer sees it is out for delivery');
  const sneaky = await call('PATCH', `/ops/orders/${b}/status`, { token: m, body: { status: 'DELIVERED' } });
  assert.equal(sneaky.status, 409, 'the warehouse cannot close a driver delivery by hand');

  assert.equal((await call('POST', `/driver/runs/${run.id}/stops/${b}/delivered`, { token: await driver1(), body: { note: 'Handed to customer' } })).status, 200);
  assert.equal((await call('POST', `/driver/runs/${run.id}/stops/${b}/delivered`, { token: await driver1() })).status, 409, 'not twice');
  assert.equal((await call('POST', `/driver/runs/${run.id}/stops/${a}/failed`, { token: await driver1(), body: { reason: '' } })).status, 400);
  const failed = await call('POST', `/driver/runs/${run.id}/stops/${a}/failed`, { token: await driver1(), body: { reason: 'Nobody home' } });
  assert.equal(failed.status, 200);
  assert.equal(failed.data.run.status, 'DONE', 'last stop closes the run');

  const after = (await call('GET', '/ops/delivery/board', { token: m })).data;
  assert.ok(after.ready.local.some((o) => o.id === a), 'the failed parcel is back in the ready list');
  assert.equal((await call('GET', `/customer/orders/${b}`, { token: await customer() })).data.order.status, 'DELIVERED');
});

test('DL-03 orders outside our zones cannot be planned (they go by courier)', async () => {
  const far = await packedOrder('500033');          // Hyderabad
  const m = await manager();
  const board = (await call('GET', '/ops/delivery/board', { token: m })).data;
  assert.ok(board.ready.outstation.some((o) => o.id === far));
  const r = await call('POST', '/ops/delivery/preview', { token: m, body: { orderIds: [far] } });
  assert.equal(r.status, 409); assert.equal(r.data.error, 'CANNOT_PLAN');
  assert.equal((await call('PATCH', `/ops/orders/${far}/status`, { token: m, body: { status: 'SHIPPED' } })).status, 200, 'courier path still works');
});

test('DL-04 a planned run can be cancelled (orders become ready again); a started one cannot', async () => {
  const o = await packedOrder('560011');           // Jayanagar
  const m = await manager();
  const d2 = (await call('GET', '/auth/me', { token: await driver2() })).data.user;
  const run = (await call('POST', '/ops/delivery/runs', { token: m, body: { driverId: d2.id, orderIds: [o] } })).data.run;
  assert.equal((await call('DELETE', `/ops/delivery/runs/${run.id}`, { token: await driver2() })).status, 403, 'drivers cannot cancel');
  assert.equal((await call('DELETE', `/ops/delivery/runs/${run.id}`, { token: m })).status, 204);
  assert.ok((await call('GET', '/ops/delivery/board', { token: m })).data.ready.local.some((x) => x.id === o));

  const run2 = (await call('POST', '/ops/delivery/runs', { token: m, body: { driverId: d2.id, orderIds: [o] } })).data.run;
  await call('POST', `/driver/runs/${run2.id}/start`, { token: await driver2() });
  assert.equal((await call('DELETE', `/ops/delivery/runs/${run2.id}`, { token: m })).status, 409);
  const mine = (await call('GET', '/driver/runs', { token: await driver2() })).data;
  assert.ok(mine.runs.some((r) => r.id === run2.id && r.status === 'ON_ROUTE'));
  assert.equal((await call('POST', `/driver/runs/${run2.id}/stops/${o}/delivered`, { token: await driver2() })).status, 200);
});
