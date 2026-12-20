// Self-contained E4 WT unit tests (no live MySQL or server required).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { HttpError, wrap, validator, EMAIL, NAME, toInt } = require('../server/core/http');
const { CatalogService } = require('../server/engines/e2-catalog/CatalogService');

const ROOT = path.join(__dirname, '..');

test('TC-E4-U1 HttpError, validator, toInt, and wrap handle errors and validation cleanly', async () => {
  const err = new HttpError(422, 'BAD_DATA', 'Invalid payload', { field: 'bad' });
  assert.equal(err instanceof Error, true);
  assert.equal(err.status, 422);
  assert.equal(err.code, 'BAD_DATA');
  assert.deepEqual(err.details, { field: 'bad' });

  assert.equal(toInt(null), null);
  assert.equal(toInt(''), null);
  assert.equal(toInt('42'), 42);
  assert.equal(Number.isNaN(toInt('4.5')), true);

  assert.equal(EMAIL.test('buyer@vendora.test'), true);
  assert.equal(EMAIL.test('not-an-email'), false);
  assert.equal(NAME.test('FINANCE_LEAD'), true);
  assert.equal(NAME.test('bad-role'), false);

  assert.doesNotThrow(() => {
    validator().check(true, 'email', 'invalid').throwIfAny();
  });

  assert.throws(
    () => {
      validator()
        .check(false, 'email', 'is invalid')
        .check(false, 'email', 'second message ignored')
        .check(false, 'name', 'is too short')
        .throwIfAny();
    },
    (e) => e instanceof HttpError
      && e.status === 400
      && e.code === 'VALIDATION'
      && e.details.email === 'is invalid'
      && e.details.name === 'is too short'
  );

  let forwarded = null;
  const middleware = wrap(async () => { throw new HttpError(409, 'CONFLICT', 'Already exists'); });
  await middleware({}, {}, (nextErr) => { forwarded = nextErr; });
  assert.equal(forwarded.status, 409);
  assert.equal(forwarded.code, 'CONFLICT');
});

test('TC-E4-U2 searchStorefront enforces pagination defaults, offsets, and price bounds', async () => {
  let captured = null;
  const svc = new CatalogService({
    store: {
      categories: { all: async () => [] },
      catalog: {
        storefront: async (opts) => {
          captured = opts;
          return [{ id: 1, name: 'Desk Lamp' }, { id: 2, name: 'Ceramic Mug' }];
        },
        storefrontCount: async () => 50,
        priceRange: async () => ({ min: 499, max: 29990 }),
      },
    },
  });

  const def = await svc.searchStorefront({});
  assert.equal(def.page, 1);
  assert.equal(def.pageSize, 24);
  assert.equal(def.total, 50);
  assert.equal(def.totalPages, 3);
  assert.equal(captured.limit, 24);
  assert.equal(captured.offset, 0);

  const paged = await svc.searchStorefront({ page: '3', limit: '999' });
  assert.equal(paged.page, 3);
  assert.equal(paged.pageSize, 60);
  assert.equal(paged.totalPages, 1);
  assert.equal(captured.limit, 60);
  assert.equal(captured.offset, 120);

  const clamped = await svc.searchStorefront({ page: '-2', limit: '10' });
  assert.equal(clamped.page, 1);
  assert.equal(captured.offset, 0);

  await assert.rejects(
    svc.searchStorefront({ minPrice: '5000', maxPrice: '1000' }),
    (e) => e.status === 400 && e.code === 'VALIDATION' && !!e.details.maxPrice
  );
  await assert.rejects(
    svc.searchStorefront({ minRating: '9' }),
    (e) => e.status === 400 && e.code === 'VALIDATION' && !!e.details.minRating
  );
});

test('TC-E4-U3 upload image magic-byte check rejects non-image payloads', async () => {
  const svc = new CatalogService({ store: { shops: { bySeller: async () => ({ sellerId: 3 }) } } });
  assert.throws(
    () => svc.saveUploadedProductImage(3, Buffer.from('not an image file')),
    (e) => e.status === 400 && e.code === 'VALIDATION'
  );
  await assert.rejects(
    svc.uploadShopImage(3, 'logo', Buffer.from('<html>fake</html>')),
    (e) => e.status === 400 && e.code === 'VALIDATION'
  );
});

test('TC-E4-U4 server config refuses unsafe production secrets at startup', () => {
  assert.throws(
    () => execFileSync(process.execPath, ['-e', "require('./server/config')"], {
      cwd: ROOT,
      env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'short', DB_PASSWORD: 'secret' },
      stdio: 'pipe',
    }),
    /Command failed/
  );
});

test('TC-E4-U5 auth context clears cart on sign-out and account menu/route stay protected', () => {
  const authCtx = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'app', 'AuthContext.jsx'), 'utf8');
  const clearCalls = authCtx.match(/cart\.clear\(\)/g) || [];
  assert.ok(clearCalls.length >= 4, 'expected cart.clear() on logout, unauthorized, storage clear, and account switch');

  const storeLayout = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'storefront', 'StoreLayout.jsx'), 'utf8');
  assert.match(storeLayout, /\{!me \? \(/);
  assert.match(storeLayout, /Your account/);

  const accessRoutes = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'engines', 'e1-access', 'index.jsx'), 'utf8');
  const accountRoute = accessRoutes.match(/path:\s*'\/account'[^\n]+/);
  assert.ok(accountRoute && !/public:\s*true/.test(accountRoute[0]), '/account must remain protected');

  const accountPage = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'engines', 'e1-access', 'pages', 'AccountPage.jsx'), 'utf8');
  assert.match(accountPage, /if \(!me\?\.user\) return <Navigate to="\/login\?next=\/account" replace \/>;/);
});
