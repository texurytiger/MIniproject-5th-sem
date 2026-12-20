# Team 3 Store

Our 5th sem mini project at KLE Tech. It's an online store with role based access control (RBAC), so customers, sellers, staff and admin each see and do different things.

Backend is Node + Express, frontend is React with Vite, and the database is MySQL. Each engine has its own folder in the backend.

## How to run

We use XAMPP on Windows.

1. Open XAMPP and start MySQL. Do this first every time.
2. Run `npm install` (only the first time)
3. Run `npm run db:reset` to create the team3_store database with demo data. You can run it again whenever you want the data reset.
4. Run `npm run dev`. This starts the API on port 4000 and the website on port 5173 together.
5. Open http://localhost:5173

Ctrl+C stops both. If the site shows "It's not you, it's us" check the lines starting with [api] in the terminal, they tell you what went wrong (usually MySQL is not running or the port is busy).

For a production build run `npm run build` and then `npm start`, then everything runs on http://localhost:4000

The store name and tagline can be changed in frontend/src/config.js

## Demo accounts

Password for all of them is `Password@123`

| Page | URL | Accounts |
|---|---|---|
| Store / customer login | / and /login | customer@team3.test, inactive@team3.test |
| Seller login | /seller/login | seller1@team3.test, seller2@team3.test |
| Staff login | /staff/login | finance@team3.test, warehouse@team3.test, ceo@team3.test |
| Admin | /admin/login | admin@team3.test |

## Tests

Keep `npm run dev` running and in another terminal run `npm run test:all`. There are 122 tests (including 12 `FR-02` subtests) across 13 files:

- `tests/e2-unit.test.js` (8): E2 OOP classes and architecture checks (no DB needed)
- `tests/e4-unit.test.js` (5): E4 HTTP helpers, pagination defaults, upload checks, config guards, auth cart/account guards (no DB needed)
- `tests/route.test.js` (4): E1 delivery route planner (no DB needed)
- `tests/e1.test.js` (24): E1 sign-in, RBAC, ownership, lockout, audit (`npm test`)
- `tests/engines.test.js` (17): E2/E3/E4 integration (`npm run test:engines`)
- `tests/baguette.test.js` (13): categories, shops, insights, admin overview
- `tests/approval.test.js` (10): seller approval, reapply, delete, audit IPs
- `tests/accounts.test.js` (11): HR requests and admin staff management
- `tests/operations.test.js` (10): teams, promotions, refunds, tickets, intake
- `tests/delivery.test.js` (4): delivery runs and driver workflow
- `tests/checkout.test.js` (6): shipping quotes, idempotent checkout, expiry, addresses
- `tests/password-reset.test.js` (4): forgot/reset password flow
- `tests/e4-wt.test.js` (5): CustomerOrders timeline/cancel/refund, LogisticsIntake, search pagination

Run `npm run test:unit`, `npm run test:e4`, or `node --test tests/route.test.js` without MySQL. Restart the API before running `npm run test:all` a second time, otherwise the login lockout tests block your IP and fail. `npm test` only runs the E1 tests.

## Folders

```
db/schema.sql, db/seed.sql        tables and demo data (E3)
server/engines/e3-data            all the SQL is here, nowhere else
server/engines/e1-access          login, sessions, permission checks
server/engines/e1-search          search that handles typos
server/engines/e1-routing         delivery route planning
server/engines/e2-catalog         products, seller and staff actions
server/engines/e2-payments        orders, addresses, payments, shipping
server/engines/e2-hr              HR candidates
server/engines/e2-support         support tickets
server/engines/e2-common          order and payment status lists
frontend/src/engines/e1-access    login pages, account page, admin pages
frontend/src/storefront           store pages, seller pages, staff pages
tests/                            all tests
```

## Settings

Settings are read from environment variables. The list is in .env.example

On your laptop run `copy .env.example .env` and change what you need in .env. The .env file is in .gitignore so it never goes to GitHub.

On a hosting site put the same variables in its dashboard.

If NODE_ENV is production the server won't start when JWT_SECRET is missing or weak, or when DB_PASSWORD is empty. You can make a secret with:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

In production the server also turns on the HTTPS security headers (HSTS and CSP) and secure cookies. Locally it all runs on normal http, no code change needed.

## Login protection

We have two checks against password guessing.

First, an IP address gets blocked after 30 wrong passwords in 15 minutes. No account gets locked because of this.

Second, if someone gets the password wrong 5 times from a browser that has never logged in to that account, the account is locked for 15 minutes but only for new browsers. A browser that logged in before has a signed cookie, so the real user can still get in (they still need the password).
