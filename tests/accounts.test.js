/**
 * HR -> Admin account requests (maker-checker), Admin staff management, temporary passwords.
 *   npm run db:reset && npm run dev        (terminal 1)
 *   node --test tests/accounts.test.js     (terminal 2)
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
const signIn = (email, password = PW, portal = 'staff', role) => call('POST', '/auth/login', { body: { email, password, portal, role } });
const tokenOf = async (...a) => (await signIn(...a)).data.token;
const admin = () => tokenOf('admin@team3.test', PW, 'admin');
const hr = () => tokenOf('hr@team3.test');
const uniq = (tag) => `${tag}${Date.now()}${Math.floor(Math.random() * 1000)}@team3.test`;
const roleId = async (name) => (await call('GET', '/admin/roles', { token: await admin() })).data.roles.find((r) => r.name === name).id;

/** HR raises a CREATE request and Admin approves it with a temporary password. Returns the new account's details. */
async function hireViaHr(roleName = 'WAREHOUSE_STAFF', temp = 'TempPass123') {
  const email = uniq('hire');
  const made = await call('POST', '/accounts/requests', { token: await hr(), body: { type: 'CREATE', name: 'New Hire', email, roleId: await roleId(roleName), reason: 'Joined the team' } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const ok = await call('PUT', `/accounts/requests/${made.data.request.id}/approve`, { token: await admin(), body: { tempPassword: temp } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  return { email, temp, request: ok.data.request };
}

test('TC-AC-01 HR requests a new account; nothing exists until Admin approves; then the account works', async () => {
  const email = uniq('pending');
  const made = await call('POST', '/accounts/requests', { token: await hr(), body: { type: 'CREATE', name: 'Waiting Person', email, roleId: await roleId('FINANCE'), reason: 'Joined finance' } });
  assert.equal(made.status, 201);
  assert.equal(made.data.request.status, 'PENDING');
  assert.equal((await signIn(email, 'TempPass123')).status, 401, 'no account before approval');

  const ok = await call('PUT', `/accounts/requests/${made.data.request.id}/approve`, { token: await admin(), body: { tempPassword: 'TempPass123' } });
  assert.equal(ok.status, 200); assert.equal(ok.data.request.status, 'APPROVED'); assert.ok(ok.data.request.createdUserId);
  const login = await signIn(email, 'TempPass123');
  assert.equal(login.status, 200); assert.equal(login.data.user.role, 'FINANCE'); assert.equal(login.data.user.mustChangePassword, true);
});

test('TC-AC-02 a temporary password blocks every protected action until changed (403 PASSWORD_CHANGE_REQUIRED, audited)', async () => {
  const { email, temp } = await hireViaHr('WAREHOUSE_STAFF');
  const t = await tokenOf(email, temp);
  const blocked = await call('GET', '/ops/stock', { token: t });
  assert.equal(blocked.status, 403); assert.equal(blocked.data.error, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal((await call('GET', '/auth/me', { token: t })).status, 200, 'can still see who they are');

  const changed = await call('PUT', '/auth/password', { token: t, body: { currentPassword: temp, newPassword: 'MyOwnPass456' } });
  assert.equal(changed.status, 200);
  const t2 = changed.data.token;
  assert.equal((await call('GET', '/auth/me', { token: t2 })).data.user.mustChangePassword, false);
  assert.equal((await call('GET', '/ops/stock', { token: t2 })).status, 200, 'works after choosing their own password');

  const { entries } = (await call('GET', '/admin/audit?decision=DENY&pageSize=100', { token: await admin() })).data;
  assert.ok(entries.some((e) => e.email === email && e.reason === 'PASSWORD_CHANGE_REQUIRED'), 'the refusal is in the audit log');
});

test('TC-AC-03 HR can only request staff roles, cannot approve, and customers cannot request at all', async () => {
  const h = await hr();
  for (const name of ['ADMIN', 'CEO', 'CUSTOMER', 'SELLER', 'EMPLOYEE']) {
    const r = await call('POST', '/accounts/requests', { token: h, body: { type: 'CREATE', name: 'Nope', email: uniq('no'), roleId: await roleId(name), reason: 'trying' } });
    assert.equal(r.status, 400, name); assert.ok(r.data.details.roleId);
  }
  const offered = (await call('GET', '/accounts/roles', { token: h })).data.roles.map((r) => r.name).sort();
  assert.deepEqual(offered, ['CUSTOMER_SUPPORT', 'DELIVERY_DRIVER', 'FINANCE', 'FINANCE_ASSOCIATE', 'HR', 'WAREHOUSE_ASSOCIATE', 'WAREHOUSE_STAFF']);
  const made = await call('POST', '/accounts/requests', { token: h, body: { type: 'CREATE', name: 'Self Approve', email: uniq('sa'), roleId: await roleId('FINANCE'), reason: 'test' } });
  assert.equal((await call('PUT', `/accounts/requests/${made.data.request.id}/approve`, { token: h, body: { tempPassword: 'TempPass123' } })).status, 403, 'HR cannot approve');
  const cust = await tokenOf('customer@team3.test', PW, 'staff', 'CUSTOMER');
  assert.equal((await call('POST', '/accounts/requests', { token: cust, body: { type: 'CREATE', name: 'X', email: uniq('x'), roleId: 5, reason: 'xyz' } })).status, 403);
});

test('TC-AC-04 duplicates and bad input: existing email 409, second pending request 409, weak temp password 400', async () => {
  const h = await hr(); const fin = await roleId('FINANCE');
  const taken = await call('POST', '/accounts/requests', { token: h, body: { type: 'CREATE', name: 'Dup', email: 'finance@team3.test', roleId: fin, reason: 'dup' } });
  assert.equal(taken.status, 409); assert.equal(taken.data.error, 'EMAIL_TAKEN');
  const email = uniq('twice');
  const first = await call('POST', '/accounts/requests', { token: h, body: { type: 'CREATE', name: 'Twice', email, roleId: fin, reason: 'first' } });
  const second = await call('POST', '/accounts/requests', { token: h, body: { type: 'CREATE', name: 'Twice', email, roleId: fin, reason: 'second' } });
  assert.equal(second.status, 409); assert.equal(second.data.error, 'DUPLICATE_REQUEST');
  const weak = await call('PUT', `/accounts/requests/${first.data.request.id}/approve`, { token: await admin(), body: { tempPassword: 'short' } });
  assert.equal(weak.status, 400); assert.ok(weak.data.details.tempPassword);
});

test('TC-AC-05 reject needs a note; a decided request cannot be decided again', async () => {
  const a = await admin();
  const made = await call('POST', '/accounts/requests', { token: await hr(), body: { type: 'CREATE', name: 'Rejected One', email: uniq('rej'), roleId: await roleId('FINANCE'), reason: 'maybe' } });
  const id = made.data.request.id;
  assert.equal((await call('PUT', `/accounts/requests/${id}/reject`, { token: a, body: { note: '' } })).status, 400);
  const rej = await call('PUT', `/accounts/requests/${id}/reject`, { token: a, body: { note: 'Position was filled' } });
  assert.equal(rej.status, 200); assert.equal(rej.data.request.status, 'REJECTED');
  const again = await call('PUT', `/accounts/requests/${id}/approve`, { token: a, body: { tempPassword: 'TempPass123' } });
  assert.equal(again.status, 409); assert.equal(again.data.error, 'NOT_PENDING');
});

test('TC-AC-06 fired: HR requests deactivation -> approved -> signed out and blocked', async () => {
  const { email, temp } = await hireViaHr('WAREHOUSE_STAFF');
  const t = await tokenOf(email, temp);
  const target = (await call('GET', '/accounts/directory', { token: await hr() })).data.users.find((u) => u.email === email);
  const made = await call('POST', '/accounts/requests', { token: await hr(), body: { type: 'DEACTIVATE', targetUserId: target.id, reason: 'Contract ended' } });
  assert.equal(made.status, 201);
  assert.equal((await call('PUT', `/accounts/requests/${made.data.request.id}/approve`, { token: await admin() })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: t })).status, 401, 'existing session ended at once');
  const login = await signIn(email, temp);
  assert.equal(login.status, 401); assert.equal(login.data.error, 'INACTIVE');
});

test('TC-AC-07 fired: HR requests deletion -> approved -> account gone, audit history intact', async () => {
  const { email, temp } = await hireViaHr('WAREHOUSE_STAFF');
  await signIn(email, temp);                                  // leaves audit rows for this email
  const target = (await call('GET', '/accounts/directory', { token: await hr() })).data.users.find((u) => u.email === email);
  const made = await call('POST', '/accounts/requests', { token: await hr(), body: { type: 'DELETE', targetUserId: target.id, reason: 'Dismissed' } });
  const ok = await call('PUT', `/accounts/requests/${made.data.request.id}/approve`, { token: await admin() });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.request.email, email, 'the request keeps a snapshot of who was deleted');
  assert.equal((await signIn(email, temp)).status, 401, 'account no longer exists');
  const { entries } = (await call('GET', '/admin/audit?pageSize=100', { token: await admin() })).data;
  assert.ok(entries.some((e) => e.email === email), 'audit rows for the deleted account are still there');
});

test('TC-AC-08 HR can only target staff accounts (not admin, CEO, customers, sellers) and never themselves', async () => {
  const h = await hr();
  const dir = (await call('GET', '/accounts/directory', { token: h })).data.users;
  const STAFF = ['FINANCE', 'FINANCE_ASSOCIATE', 'HR', 'WAREHOUSE_STAFF', 'WAREHOUSE_ASSOCIATE', 'CUSTOMER_SUPPORT', 'DELIVERY_DRIVER'];
  assert.ok(dir.length && dir.every((u) => STAFF.includes(u.role)), 'directory lists staff only');
  for (const id of [1, 2, 3, 7]) {                                  // admin, customer, seller, CEO
    const r = await call('POST', '/accounts/requests', { token: h, body: { type: 'DELETE', targetUserId: id, reason: 'no way' } });
    assert.equal(r.status, 403, `user ${id}`); assert.equal(r.data.error, 'NOT_STAFF');
  }
  const me = (await call('GET', '/auth/me', { token: h })).data.user;
  const self = await call('POST', '/accounts/requests', { token: h, body: { type: 'DEACTIVATE', targetUserId: me.id, reason: 'not allowed' } });
  assert.equal(self.status, 403); assert.equal(self.data.error, 'SELF_CHANGE');
});

test('TC-AC-09 Admin staff list: staff only, with roles; HR and customers cannot see it', async () => {
  const a = await admin();
  const r = await call('GET', '/admin/staff', { token: a });
  assert.equal(r.status, 200);
  assert.ok(r.data.users.length > 0 && r.data.users.every((u) => !['CUSTOMER', 'SELLER'].includes(u.role)));
  assert.ok(r.data.users.some((u) => u.email === 'hr@team3.test' && u.role === 'HR'));
  assert.ok(r.data.users.every((u) => !('passwordHash' in u) && !('tokenVersion' in u)));
  assert.equal((await call('GET', '/admin/staff', { token: await hr() })).status, 403);
});

test('TC-AC-10 Admin creates directly, edits name/email (signs out), resets password (temporary again)', async () => {
  const a = await admin();
  const email = uniq('direct');
  const made = await call('POST', '/admin/users', { token: a, body: { name: 'Direct Hire', email, roleId: await roleId('FINANCE'), tempPassword: 'TempPass123' } });
  assert.equal(made.status, 201); assert.equal(made.data.user.mustChangePassword, true);
  const id = made.data.user.id;
  const changed = await call('PUT', '/auth/password', { token: await tokenOf(email, 'TempPass123'), body: { currentPassword: 'TempPass123', newPassword: 'OwnPass789' } });
  const t = changed.data.token;

  const newEmail = uniq('renamed');
  const edit = await call('PUT', `/admin/users/${id}`, { token: a, body: { name: 'Renamed Hire', email: newEmail } });
  assert.equal(edit.status, 200); assert.equal(edit.data.user.email, newEmail);
  assert.equal((await call('GET', '/auth/me', { token: t })).status, 401, 'editing signs them out');
  assert.equal((await signIn(newEmail, 'OwnPass789')).status, 200, 'the new email signs in');

  const reset = await call('PUT', `/admin/users/${id}/password`, { token: a, body: { tempPassword: 'Reset4567' } });
  assert.equal(reset.status, 200); assert.equal(reset.data.user.mustChangePassword, true);
  assert.equal((await signIn(newEmail, 'OwnPass789')).status, 401, 'old password no longer works');
  assert.equal((await signIn(newEmail, 'Reset4567')).data.user.mustChangePassword, true);
});

test('TC-AC-11 Admin guards: own account via account page only; duplicate email 409; HR cannot use admin routes', async () => {
  const a = await admin();
  assert.equal((await call('PUT', '/admin/users/1/password', { token: a, body: { tempPassword: 'TempPass123' } })).status, 403);
  assert.equal((await call('PUT', '/admin/users/1', { token: a, body: { name: 'Me', email: 'admin@team3.test' } })).status, 403);
  const dup = await call('PUT', '/admin/users/9', { token: a, body: { name: 'Meera HR', email: 'finance@team3.test' } });
  assert.equal(dup.status, 409); assert.equal(dup.data.error, 'EMAIL_TAKEN');
  const h = await hr();
  assert.equal((await call('POST', '/admin/users', { token: h, body: { name: 'X', email: uniq('x'), roleId: 5, tempPassword: 'TempPass123' } })).status, 403);
  assert.equal((await call('PUT', '/admin/users/6/password', { token: h, body: { tempPassword: 'TempPass123' } })).status, 403);
});
