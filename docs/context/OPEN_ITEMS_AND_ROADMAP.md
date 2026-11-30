# What's NOT done, what's next, and the risks

Rewritten 30 Nov 2026 against the code (the 23 Nov version still listed checkout, payments and stock locking as not built; they are built now). Each line below was checked in the repo on that date.

## Built since 23 Nov (do claim these; details in DECISIONS.md)

- **Checkout and orders (D-CHK):** server-side quote and shipping fee, idempotent order placement, stock taken under `SELECT … FOR UPDATE` in product-id order, 10-minute payment window with an expiry sweep every 60 s, saved address book.
- **Mock payments:** `PaymentSimulator` with UPI / Card / Net banking strategies; deadline re-checked under a row lock; owner check (403 NOT_OWNER).
- **Cancel, refunds, Finance (D-ROLES):** customer cancel before packing, refund requests after delivery, associate limit ₹5,000 with escalation to the officer, maker-checker.
- **Support tickets (D-SUP):** refund, free exchange order or no action.
- **Warehouse (D-WH):** order queue on `ORDER_TRANSITIONS`, seller stock shipments confirmed at the dock (`stock_receipts`).
- **Own-fleet delivery (D-DEL):** delivery runs, route planning (haversine + nearest neighbour + 2-opt), driver page, Google Maps link.
- **HR and admin (D-ACC):** HR account requests, Admin decides, temporary passwords, staff accounts, teams, role tree editor.
- **Sign-in privacy (D-PRIV)**, **site-wide pop-up acknowledgements**, **realistic demo prices (D-PRICE)**.
- **Seller products:** create, edit (name, price, stock, categories, featured), delete.
- **T-4 done:** `db:reset` refuses to run when `NODE_ENV=production`.
- **Tests:** 108/108 (`npm run test:all`).

## Not built (never claim these exist)

1. **Not committed.** All work since PR #1 (delivery, checkout, sign-in privacy, UI work, prices, docs) is local only until Manthan commits. Laptop databases also need `npm run db:migrate` (006, 007, 008).
2. **E2 OOP gap:** classes exist (`CatalogService`, `ProductEntity`, `PaymentSimulator`, `PaymentStrategy` + 3 subclasses, `ShippingCalculator`, `HrService`, `Candidate`), but there is **no Order, Shop or Category class**; the order state machine is a transition table plus functions. Sohan's area; the likeliest OOPS viva question.
3. **Invoices:** the `invoices` table exists, but nothing creates invoice rows.
4. **Reviews:** ratings are seed numbers; customers cannot write reviews.
5. **Product approval (O-2) still parked:** new seller products go live as APPROVED (or SOLD_OUT at stock 0).
6. **Search paging:** at most 60 results per request, no page numbers; no indexes on (status, price) or (status, rating).
7. **Admin gaps:** rename or delete a role; search and paging on the Users page.
8. **No lock around role moves** (two admins moving roles at the same moment); `GET_LOCK` is not used anywhere.
9. **No API-wide rate limit** (only the sign-in limits) and no DDoS protection.
10. **No load tests, no automated two-checkouts-at-once test, no CI** (no `.github` workflows), no website (React) tests.
11. **Not deployed** (HTTPS-ready only).
12. **Delivery limits (D-DEL):** straight-line km (no road distance), manual assignment (no auto by zone), no proof of delivery, no Prime priority.
13. **Backlog not started:** T-6 store times in UTC; T-8 README test section (still says "11 test groups"; the suite is 108 tests across 10 files).
14. **T-7 (handbook fixes)** in progress: Guide name and test screenshots still missing. The handbook and deck describe the 23 Nov state and do not cover anything in "Built since 23 Nov" (update only if Manthan asks).

## Engine readiness

| Engine | Status | Still to do |
| --- | --- | --- |
| E1 | Ready | Lock around role moves |
| E2 | Mostly ready | Order / Shop / Category classes; invoices; reviews |
| E3 | Ready | Paging indexes; hosted DB and backups |
| E4 | Ready | Search paging; deployment; UI tests |

No new percentage estimate has been agreed; the 23 Nov one (~60% overall) is out of date and should not be quoted.

## Next steps (suggested order)

1. Manthan commits the local work; `npm run db:migrate` on each laptop.
2. E2: Order class with the state machine inside it (and Shop, Category), keeping the 108 tests green.
3. A concurrency test: two simultaneous checkouts for the last unit, expecting one 201 and one 409.
4. Search paging + the two indexes.
5. Deploy over HTTPS (Render/Railway + hosted MySQL), then a short load test.

## Scaling risks discussed (for "what happens with many users?")

- Uploads on the local disk → object storage + CDN.
- bcryptjs blocks the single Node thread → native bcrypt or a worker.
- A single process; the in-memory login counter and permission cache → Redis or shared state for several instances.
- The expiry sweep runs inside the API process → with several instances, one scheduler (or a DB lock) so it runs once.
- The audit log grows forever (BIGINT) → archiving or partitioning.
- 2 DB trips per protected request with a pool of 10 → cache the user row, batch the audit writes.
- One database → read replicas, backups.
- No API-wide rate limit.
- Filtering without indexes scans the whole table → paging + indexes (each index costs space and write time, so add only the needed ones).

## Small fixes worth doing

- **Handbook §11 lists the "D-01, D-02 – Lockout tests" row twice** (a duplicate). Remove one copy when the handbook is next edited (only if Manthan asks).
- Handbook: fill the Guide name, paste a test screenshot, and fill the "Evidence filename / repository link" lines.
- README: fix the test section (T-8).
