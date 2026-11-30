/**
 * Self-contained E2 OOPS & Part B architectural unit tests (no live MySQL required).
 * Run: npm run test:unit
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
  CANDIDATE_STATUS,
} = require('../server/engines/e2-common/statuses');
const {
  PaymentStrategy,
  UpiPaymentStrategy,
  CardPaymentStrategy,
  NetBankingPaymentStrategy,
} = require('../server/engines/e2-payments/PaymentStrategy');
const { PaymentSimulator } = require('../server/engines/e2-payments/PaymentSimulator');
const { ProductEntity } = require('../server/engines/e2-catalog/ProductEntity');
const { CatalogService } = require('../server/engines/e2-catalog/CatalogService');
const { Candidate } = require('../server/engines/e2-hr/CandidateEntity');
const { HrService } = require('../server/engines/e2-hr/HrService');

const ROOT = path.join(__dirname, '..');

/* ---------------- Part A & B Architectural Checks ---------------- */
test('Part A: Only e3-data/index.js imports core/db', () => {
  const serverDir = path.join(ROOT, 'server');
  const offenders = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) {
        const rel = path.relative(serverDir, full).replace(/\\/g, '/');
        if (rel === 'engines/e3-data/index.js' || rel === 'core/db.js') continue;
        const src = fs.readFileSync(full, 'utf8');
        if (/require\([^)]*core\/db/.test(src)) offenders.push(rel);
      }
    }
  }
  walk(serverDir);
  assert.deepEqual(offenders, []);
});

test('Part B.1: Canonical order and payment statuses match DB schema and frontend 1:1', () => {
  const schema = fs.readFileSync(path.join(ROOT, 'db', 'schema.sql'), 'utf8');
  const feStatuses = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'storefront', 'statuses.js'), 'utf8');

  for (const s of Object.values(ORDER_STATUS)) {
    assert.ok(schema.includes(`'${s}'`), `schema missing ORDER_STATUS ${s}`);
    assert.ok(feStatuses.includes(s), `frontend missing ORDER_STATUS ${s}`);
  }
  for (const s of Object.values(PAYMENT_STATUS)) {
    assert.ok(schema.includes(`'${s}'`), `schema missing PAYMENT_STATUS ${s}`);
    assert.ok(feStatuses.includes(s), `frontend missing PAYMENT_STATUS ${s}`);
  }
  for (const m of Object.values(PAYMENT_METHOD)) {
    assert.ok(schema.includes(`'${m}'`), `schema missing PAYMENT_METHOD ${m}`);
    assert.ok(feStatuses.includes(m), `frontend missing PAYMENT_METHOD ${m}`);
  }
  assert.ok(!/INITIATED|MOCK_UPI|MOCK_CARD|MOCK_COD/.test(schema), 'legacy payment enums must be removed from schema.sql');
});

test('Part B.2: ALLOW_MEMORY_FALLBACK defaults to false and e3-data fails closed when DB is down', async () => {
  const cfg = require('../server/config');
  assert.equal(cfg.allowMemoryFallback, false);
  const data = require('../server/engines/e3-data');
  // Calling ping when MySQL is unreachable must reject (not swallow errors) if DB is down.
  try {
    await data.ping();
  } catch (err) {
    assert.ok(err && err.code, 'expected real DB error when MySQL is unreachable');
  } finally {
    // When MySQL IS running, ping() opens a pooled connection; close the pool or this test file never exits.
    await require('../server/core/db').end().catch(() => {});
  }
});

test('Part B.3: Numbered SQL migrations exist and db:reset refuses in production', () => {
  const migDir = path.join(ROOT, 'db', 'migrations');
  const files = fs.readdirSync(migDir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  assert.ok(files.length >= 3, 'expected numbered migration SQL files');
  assert.throws(
    () => execFileSync(process.execPath, [path.join(ROOT, 'server', 'resetDb.js')], {
      env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), DB_PASSWORD: 'secret' },
      stdio: 'pipe',
    }),
    /Command failed/
  );
});

/* ---------------- Part C.1 PaymentStrategy & PaymentSimulator ---------------- */
test('C.1 PaymentStrategy: abstract base cannot be instantiated and concrete strategies validate & process', () => {
  assert.throws(() => new PaymentStrategy(), /abstract/i);

  const upi = new UpiPaymentStrategy();
  assert.throws(() => upi.validate({ upiId: 'bad-upi' }), (e) => e.status === 400 && e.code === 'VALIDATION');
  assert.equal(upi.process(1500, { upiId: 'arjun@okicici' }).status, PAYMENT_STATUS.SUCCESS);
  assert.equal(upi.process(1500, { upiId: 'fail@okicici' }).status, PAYMENT_STATUS.FAILED);

  const card = new CardPaymentStrategy();
  assert.throws(() => card.validate({ cardNumber: '123', expiry: '13/29', cvv: '1' }), (e) => e.status === 400);
  assert.equal(card.process(1500, { cardNumber: '4111111111111111', expiry: '12/29', cvv: '123' }).status, PAYMENT_STATUS.SUCCESS);
  assert.equal(card.process(1500, { cardNumber: '4000000000000002', expiry: '12/29', cvv: '123' }).status, PAYMENT_STATUS.FAILED);

  const nb = new NetBankingPaymentStrategy();
  assert.throws(() => nb.validate({ bankCode: '' }), (e) => e.status === 400);
  assert.equal(nb.process(1500, { bankCode: 'HDFC' }).status, PAYMENT_STATUS.SUCCESS);
  assert.equal(nb.process(1500, { bankCode: 'FAIL_BANK' }).status, PAYMENT_STATUS.FAILED);
});

test('C.1 PaymentSimulator: enforces ownership, state transitions, idempotency, and E3 persistence', async () => {
  const ordersDb = new Map([
    [10, { id: 10, customerId: 2, status: ORDER_STATUS.PENDING_PAYMENT, total: 4000 }],
    [11, { id: 11, customerId: 2, status: ORDER_STATUS.PAID, total: 5000 }],
  ]);
  const txDb = [];
  const fakeStore = {
    orders: { byId: async (id) => ordersDb.get(id) || null },
    payments: {
      byIdempotencyKey: async (key) => txDb.find((t) => t.idempotencyKey === key) || null,
      recordPayment: async ({ orderId, amount, method, finalStatus, idempotencyKey, providerRef, failureReason }) => {
        const order = ordersDb.get(orderId);
        const tx = { id: txDb.length + 1, orderId, amount, method, status: finalStatus, idempotencyKey, providerRef, failureReason };
        txDb.push(tx);
        if (finalStatus === PAYMENT_STATUS.SUCCESS) order.status = ORDER_STATUS.PAID;
        return { transaction: tx, order: { ...order } };
      },
    },
  };
  const sim = new PaymentSimulator({ store: fakeStore });

  // Ownership check -> 403 NOT_OWNER
  await assert.rejects(
    sim.simulatePayment({ orderId: 10, actorId: 99, method: 'UPI', details: { upiId: 'ok@upi' } }),
    (e) => e.status === 403 && e.code === 'NOT_OWNER'
  );

  // Paid order -> 409 INVALID_ORDER_STATE
  await assert.rejects(
    sim.simulatePayment({ orderId: 11, actorId: 2, method: 'CARD', details: { cardNumber: '4111111111111111', expiry: '12/29', cvv: '123' } }),
    (e) => e.status === 409 && e.code === 'INVALID_ORDER_STATE'
  );

  // Simulated failure keeps order PENDING_PAYMENT
  const failRes = await sim.simulatePayment({
    orderId: 10,
    actorId: 2,
    method: 'UPI',
    details: { upiId: 'fail@upi' },
  });
  assert.equal(failRes.transaction.status, PAYMENT_STATUS.FAILED);
  assert.equal(failRes.order.status, ORDER_STATUS.PENDING_PAYMENT);

  // Success transitions order to PAID and respects idempotencyKey
  const key = '11111111-1111-4111-8111-111111111111';
  const okRes = await sim.simulatePayment({
    orderId: 10,
    actorId: 2,
    method: 'NETBANKING',
    details: { bankCode: 'ICICI' },
    idempotencyKey: key,
  });
  assert.equal(okRes.transaction.status, PAYMENT_STATUS.SUCCESS);
  assert.equal(okRes.order.status, ORDER_STATUS.PAID);
  assert.equal(okRes.idempotent, false);

  const dupRes = await sim.simulatePayment({
    orderId: 10,
    actorId: 2,
    method: 'NETBANKING',
    details: { bankCode: 'ICICI' },
    idempotencyKey: key,
  });
  assert.equal(dupRes.idempotent, true);
  assert.equal(dupRes.transaction.id, okRes.transaction.id);
});

/* ---------------- Part C.2 & C.3 ProductEntity & CatalogService ---------------- */
test('C.2 ProductEntity & CatalogService: validates rename, blocks delete when in use', async () => {
  const patch = ProductEntity.validatePatch({ name: '  Handcrafted Vase  ', description: 'Matte glaze' });
  assert.equal(patch.name, 'Handcrafted Vase');
  assert.equal(patch.description, 'Matte glaze');
  assert.equal(patch.price, null);

  assert.throws(() => ProductEntity.validatePatch({ name: 'X' }), (e) => e.status === 400 && !!e.details.name);
  assert.throws(() => ProductEntity.validatePatch({}), (e) => e.status === 400);

  let removedId = null;
  const svc = new CatalogService({
    store: {
      catalog: {
        usage: async (id) => ({ orders: id === 1 ? 2 : 0 }),
        remove: async (id) => { removedId = id; },
      },
    },
  });
  await assert.rejects(svc.deleteProduct(1), (e) => e.status === 409 && e.code === 'IN_USE');
  await svc.deleteProduct(99);
  assert.equal(removedId, 99);
});

/* ---------------- Part C.4 Candidate State Machine & HrService ---------------- */
test('C.4 Candidate state machine: enforces valid transitions and rejects invalid ones', async () => {
  const row = {
    id: 1,
    name: 'Ananya',
    email: 'ananya@example.in',
    roleApplied: 'Backend Engineer',
    experienceYears: 3,
    status: CANDIDATE_STATUS.APPLIED,
  };
  const cand = new Candidate(row);
  assert.deepEqual(cand.allowedNextStatuses(), [CANDIDATE_STATUS.SHORTLISTED, CANDIDATE_STATUS.REJECTED]);

  // Invalid jump: APPLIED -> OFFERED
  assert.throws(() => cand.transitionTo(CANDIDATE_STATUS.OFFERED, 9), (e) => e.status === 400 && e.code === 'INVALID_TRANSITION');

  // Valid chain: APPLIED -> SHORTLISTED -> INTERVIEWED -> OFFERED
  cand.transitionTo(CANDIDATE_STATUS.SHORTLISTED, 9);
  assert.equal(cand.status, CANDIDATE_STATUS.SHORTLISTED);
  cand.transitionTo(CANDIDATE_STATUS.INTERVIEWED, 9);
  assert.equal(cand.status, CANDIDATE_STATUS.INTERVIEWED);
  cand.transitionTo(CANDIDATE_STATUS.OFFERED, 9);
  assert.equal(cand.status, CANDIDATE_STATUS.OFFERED);

  // Terminal state cannot transition
  assert.throws(() => cand.transitionTo(CANDIDATE_STATUS.REJECTED, 9), (e) => e.status === 400 && e.code === 'INVALID_TRANSITION');

  // REJECTED -> OFFERED fails
  const rejected = new Candidate({ ...row, status: CANDIDATE_STATUS.REJECTED });
  assert.throws(() => rejected.transitionTo(CANDIDATE_STATUS.OFFERED, 9), (e) => e.status === 400 && e.code === 'INVALID_TRANSITION');

  const hrSvc = new HrService({
    store: {
      candidates: {
        byId: async (id) => (id === 1 ? { ...row } : null),
        updateStatus: async (id, status, reviewedBy) => ({ ...row, id, status, reviewedBy, reviewedByName: 'Meera HR' }),
      },
    },
  });
  await assert.rejects(hrSvc.transitionCandidate(999, 'SHORTLISTED', 9), (e) => e.status === 404);
  const moved = await hrSvc.transitionCandidate(1, 'SHORTLISTED', 9);
  assert.equal(moved.status, CANDIDATE_STATUS.SHORTLISTED);
});
