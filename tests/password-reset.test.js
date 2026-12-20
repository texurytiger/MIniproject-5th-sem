// FR-04 password reset tests against the running API.
// Requires MySQL with migration 012 applied and the API running.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const pool = require('../server/core/db');

const BASE = process.env.API || 'http://localhost:4000/api';
const PW = 'Password@123';
const NEW_PW = 'ResetPass@456';

async function call(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { status: res.status, data };
}

test.after(async () => {
  await pool.end();
});

test('TC-PR-01 invalid email is refused', async () => {
  const r = await call('POST', '/auth/forgot-password', {
    body: { email: 'not-an-email' },
  });
  assert.equal(r.status, 400);
});

test('TC-PR-02 unknown email returns neutral message without token', async () => {
  const r = await call('POST', '/auth/forgot-password', {
    body: { email: 'nobody@team3.test' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.resetToken, undefined);
  assert.match(r.data.message, /If an account exists/);
});

test('TC-PR-03 full password reset flow revokes old token and blocks reuse', async () => {
  const email = `pr_${Date.now()}@team3.test`;

  const reg = await call('POST', '/auth/register', {
    body: { name: 'Reset Tester', email, password: PW },
  });
  assert.equal(reg.status, 201);

  const loginBefore = await call('POST', '/auth/login', {
    body: { email, password: PW, portal: 'staff', role: 'CUSTOMER' },
  });
  assert.equal(loginBefore.status, 200);
  const oldToken = loginBefore.data.token;

  const forgot = await call('POST', '/auth/forgot-password', {
    body: { email },
  });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.data.resetToken);
  const resetToken = forgot.data.resetToken;

  const weak = await call('POST', '/auth/reset-password', {
    body: { token: resetToken, newPassword: 'short' },
  });
  assert.equal(weak.status, 400);

  const bogus = await call('POST', '/auth/reset-password', {
    body: { token: 'bad-token-value', newPassword: NEW_PW },
  });
  assert.equal(bogus.status, 400);
  assert.equal(bogus.data.error, 'INVALID_RESET_TOKEN');

  const done = await call('POST', '/auth/reset-password', {
    body: { token: resetToken, newPassword: NEW_PW },
  });
  assert.equal(done.status, 200);

  const oldMe = await call('GET', '/auth/me', { token: oldToken });
  assert.equal(oldMe.status, 401);

  const oldLogin = await call('POST', '/auth/login', {
    body: { email, password: PW, portal: 'staff', role: 'CUSTOMER' },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await call('POST', '/auth/login', {
    body: { email, password: NEW_PW, portal: 'staff', role: 'CUSTOMER' },
  });
  assert.equal(newLogin.status, 200);

  const reuse = await call('POST', '/auth/reset-password', {
    body: { token: resetToken, newPassword: PW },
  });
  assert.equal(reuse.status, 400);
  assert.equal(reuse.data.error, 'INVALID_RESET_TOKEN');
});

test('TC-PR-04 expired reset token is rejected', async () => {
  const email = `pr_exp_${Date.now()}@team3.test`;
  const reg = await call('POST', '/auth/register', {
    body: { name: 'Expired Tester', email, password: PW },
  });
  assert.equal(reg.status, 201);

  const forgot = await call('POST', '/auth/forgot-password', {
    body: { email },
  });
  assert.equal(forgot.status, 200);
  const resetToken = forgot.data.resetToken;
  const hash = crypto.createHash('sha256').update(resetToken).digest('hex');

  await pool.query(
    'UPDATE password_resets SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE token_hash = ?',
    [hash]
  );

  const expired = await call('POST', '/auth/reset-password', {
    body: { token: resetToken, newPassword: NEW_PW },
  });
  assert.equal(expired.status, 400);
  assert.equal(expired.data.error, 'INVALID_RESET_TOKEN');
});
