# Decision log: what was decided, and why

"Stated" = Manthan or the team decided it. "Recommended" = proposed during the build and NOT confirmed. Don't treat recommendations as decisions.

## Project-level (stated)

| # | Decision |
| --- | --- |
| P-1 | Team 3, the RBAC e-commerce problem statement. React frontend, Node/Express backend (not Java/Spring), MySQL through XAMPP. |
| P-2 | Engines are organised **by subject**: E1 DAA & OS, E2 OOPS, E3 DBMS, E4 WT. Every functional requirement must map to the subjects (DAA, OOPS, DBMS, OS/OSPP). This replaced the earlier functional split. |
| P-3 | A modular monolith: one backend, one module per engine, one database, one shared codebase (no per-person code). |
| P-4 | The whole team works on E1's code; Kushvendra's main job is to explain it. |
| P-5 | Payment is an **internal mock simulator** (no Razorpay or Stripe). |
| P-6 | Catalog product CRUD lives in E2. |
| P-7 | Refunds: the customer cancels, then Finance approves. |
| P-8 | CEO and Investor are future scope (CEO exists with no permissions). Employee is an abstract parent role that Finance and Warehouse inherit from. |
| P-9 | Stock 0 → SOLD_OUT (hidden from search and filters, page still opens); restock → APPROVED. E2 shows stock on product pages, and E3 pushes stock changes to E2. |
| P-10 | Search: MySQL FULLTEXT + our own typo-correction layer (not Elasticsearch): easy to build and typo-tolerant. |
| P-11 | It will be a real open-source site and will be **deployed**. Build it HTTPS-ready: plain HTTP on localhost, HTTPS on the host, no local certificates. |
| P-12 | Bloom filter and delivery tracking (route API, maybe A*) are deferred until the main project is done. |
| P-13 | Build only what the current phase needs. The cart, listing and typo search were felt to be "built too early". |
| P-14 | The frontend was overhauled from Canva designs (BAGUETTE), keeping the home page's "Shop by category" + "Best sellers" and the search page layout. The team liked the original black + cream design. |
| P-15 | A vendor dashboard (shop tab, shop customisation, performance charts), nested admin-defined categories (milk under dairy), and an enhanced admin dashboard: built 22 Nov. |
| P-16 | **Staff sign-in takes the role from the account email.** No role picker, no Google sign-in (decision 17; built 22–23 Nov, T-3/D-14). |
| P-17 | One account per browser (D-12 fix). |
| P-18 | The schema includes every planned table now (orders, order_items, transactions, refunds, invoices, stock, …), created empty before they're implemented. |
| P-19 | Search paging: **numbered pages, 24 per page, only the current page held in the browser** (the previous page is dropped). Not built yet. |
| P-20 | "S1 docs" means the S1 Functional Requirements Engineering workbook (the Gate 1 baseline), not the Sprint 1 handbook. |
| P-21 | The team must make a project portfolio, including architecture diagrams. |
| P-22 | The project repo is **github.com/texurytiger/MIniproject-5th-sem** (branch main). The earlier `Miniproject-testing-repo` is not used. |
| P-23 | The handbook is matched to the code actually on GitHub (commit 950102e, the pre-demo version). It was rolled back on 23 Nov at Manthan's request: the demo-runner evidence was removed, Self Test shows 17/18, and D-17 is open. |

## D-SELF (stated, 23 Nov): self-relations left out of the S4 documentation pages "for now"

- Removing them was argued against, because they're required. Manthan asked to remove them from the pages **only for now, to be re-added later**.
- **The schema and code were NOT changed.** `roles.parent_role_id` and `categories.parent_id` still exist and are used.
- To restore later:
  - **S4.1:** the role and category self-links on the ER diagram, their relationship cards, the FK catalogue rows (`roles.parent_role_id` → roles SET NULL; `categories.parent_id` → categories SET NULL), the scenarios "Make a role its own ancestor (cycle)" (DB accepts it, API gives 409 CYCLE, a role in a cycle gets no permissions) and "Delete a role nobody holds" (CASCADE grants, SET NULL children, children lose inherited permissions), and the rule "No cycles in the role tree" (wouldCreateCycle DFS → 409).
  - **S4.2:** `parent_role` in the Access walkthrough (UNF → 3NF: user_id → role → parent_role is transitive, so it moves to roles), the anomaly "Store inherited permissions in role_permissions too", and the rationale rows "Role tree as adjacency list (vs closure table / nested sets)" and "Effective permissions computed, not stored".
  - **S4.3:** `PUT /admin/roles/:id/parent`, the parentRoleId/parentId inputs, the CYCLE error, and the roleChain, grantedBy, depth, parentId and children fields in the recorded responses.
- If an examiner opens phpMyAdmin, they'll see the two columns. Answer: "The role and category trees are documented separately and come back in the next version."

## D-CHK (stated): checkout

- Manthan picked: unpaid orders **expire after 10 minutes**; shipping is **distance-based inside our zones, flat outside** (₹20 + ₹5/km straight-line from the warehouse; ₹149 courier; free at ₹5,000+; all in .env); a **saved address book** is included.
- Built: the fee is computed only on the server (the browser's `shippingFee` is ignored); "Place order" carries an idempotency key, so a double click returns the same order; products of unapproved shops cannot be bought; per-item stock problems are shown before ordering; the payment re-checks the deadline under a row lock.
- Defaults chosen (change if needed): up to 10 saved addresses; the first address becomes the default; orders copy the address (deleting a saved address never changes a past order); the expiry sweep runs every minute in the API process.

## D-PRIV (stated): sign-in pages never reveal the account type

- Manthan: the wrong-page message ("This is a seller account. Go to Seller Central") tells people what an email is. Now every wrong-page case answers "This account can't sign in on this page." with no role; the exact reason stays in the audit log.
- Also removed: the "N attempts left" hint, which only appeared for existing emails (email enumeration).

## D-DEL: own-fleet delivery (Manthan asked "implement delivery in the best way possible"; the details below are build-time defaults, change if needed)

- **Own drivers only inside the warehouse city**: pincodes in `delivery_zones` (14 Bengaluru areas). Other pincodes keep the courier Dispatch (SHIPPED) flow.
- **Manual assignment** by the warehouse manager (WAREHOUSE_STAFF) or Admin; the **server plans the visiting order** with nearest neighbour + 2-opt on haversine distances (E1 DAA, `server/engines/e1-routing/route.js`). No paid map API.
- **Navigation**: "Open in Google Maps" directions links (no key; at most 9 waypoints per link) + an offline SVG route sketch.
- **Street map (14 Dec 2026)**: runs also show on an OpenStreetMap map (Leaflet, free, no key). Lines are straight between stops, same as the planner. Falls back to the sketch with no internet. OSM tiles are fine for light use; heavy traffic would need a paid tile service.
- **DELIVERY_DRIVER** role under EMPLOYEE (staff_login 1, so HR can request driver accounts). No driver manager/associate split yet.
- **Statuses**: PACKED → OUT_FOR_DELIVERY (driver confirms pickup) → DELIVERED; a failed attempt sends it back to PACKED for another run. The warehouse cannot move OUT_FOR_DELIVERY orders by hand.
- One open run per driver; max 15 stops per run (`MAX_STOPS_PER_RUN`); a planned run can be cancelled, a started one cannot. Orders cancelled or sent by courier after planning are dropped from the run when it starts.
- Warehouse location is a setting (`WAREHOUSE_LAT/LNG`, default Koramangala), not a table.
- Not built yet: Prime priority in runs, automatic assignment by zone, road distances (straight-line km are shown), proof of delivery.

## D-ROLES (stated, 30 Nov): junior -> senior roles, teams, promotions, refund limit

- Manthan: keep EMPLOYEE as the parent; give associates powers that their seniors inherit; HR can give promotions; associates may refund up to a limit and pass bigger ones to their senior; an officer can take associates into their team and only sees people not in a team.
- **In this RBAC a child inherits from its parent, so each senior role sits BELOW its junior role** (Manthan agreed):
  EMPLOYEE → FINANCE_ASSOCIATE → FINANCE (officer); EMPLOYEE → WAREHOUSE_ASSOCIATE → WAREHOUSE_STAFF (manager); EMPLOYEE → CUSTOMER_SUPPORT; HR and EMPLOYEE unchanged.
- Answers Manthan picked: promotion = **HR requests (PROMOTE), Admin approves**; associate refund limit **₹5,000** (`REFUND_ASSOCIATE_LIMIT`); officers pick only **unassigned** associates (one team each); above the limit the refund is **escalated to the associate's own officer**.
- Defaults chosen (change if needed): a team's associate role = the officer's parent role (so it works for any future pair); a role change/promotion takes the person out of their old team; with no team, an escalation goes to any officer; associates can neither approve nor reject above the limit (403 ABOVE_LIMIT) and must escalate.

## D-SUP (stated, 30 Nov): customer support tickets

- Manthan picked: **support tickets** (customer opens one on an order); a support refund still needs **Finance approval**; an **exchange creates a free replacement order** that goes through the warehouse.
- Defaults chosen (change if needed): one open ticket per order; categories DAMAGED, WRONG_ITEM, MISSING_ITEM, NOT_DELIVERED, QUALITY, OTHER; refund = the full paid amount; exchange only once DELIVERED and only items from that order; resolving needs a note the customer sees.

## D-WH (30 Nov): warehouse fixes Manthan asked for ("fix the warehouse manager")

- Stock is now taken at checkout (rows locked in id order, checked, reduced, `stock` ledger row) and given back when an order is cancelled before it leaves the warehouse. Before, stock was **never** reduced and refunds added stock back.
- Warehouse moves follow `ORDER_TRANSITIONS` under a row lock (409 INVALID_TRANSITION); status + history saved in one transaction; "Mark delivered" button added (until delivery drivers exist); the dead "Reset demo orders" button and route were removed.
- Logistics intake moved from the in-memory fallback to MySQL (`stock_receipts`); stock rises only on confirm, once; sellers can declare shipments of their own products (`POST /seller/intake`).
- Also fixed in teammates' code: the customer refund button now creates a real refund row (it only wrote a note before); `orders.byIdForCustomer` was missing, so customer view/cancel/refund always returned 500; TC-E3-03 and e2-unit Part B.2 test bugs (see TESTING.md).

## D-ACC (stated, 30 Nov): HR requests accounts, Admin decides

- Manthan: HR can request **creation, deactivation and deletion** of accounts; a fired employee's audit stays intact; Admin has a list of every staff account with its role and can provide/modify their credentials.
- Answers to the spec questions (Manthan picked):
  - **Temporary password**: Admin sets it; the person must change it at first sign-in (`must_change_password`).
  - **Credentials** = reset password + edit name/email (role changes stay on the Users page). Each change signs the person out.
  - **HR deals with staff accounts only** (Manthan corrected the first reading on 30 Nov): roles marked `staff_login = 1`, except CEO. Today: FINANCE, WAREHOUSE_STAFF, HR. Never ADMIN, CEO, CUSTOMER, SELLER or the abstract EMPLOYEE. The same rule decides which accounts HR may ask to deactivate or delete. A future role (e.g. DELIVERY_DRIVER) marked staff_login = 1 is included automatically.
  - **Both paths**: Admin can also create/deactivate/delete directly; every action is audited.
- Defaults chosen (change if needed): reason 3–300 chars; Admin must give HR a note when rejecting; an applicant can be linked only if OFFERED; HR cannot target non-staff accounts (403 NOT_STAFF) or themselves; an admin cannot decide a request they raised (SELF_APPROVAL); delete is refused (409 IN_USE) while the account owns products/orders or is referenced, so deactivate instead; "staff" on the Admin page = every role except CUSTOMER and SELLER.

## D-SHIP (stated, 29 Nov): the warehouse ships orders

- Manthan: "warehouse ships the order". Sellers do not ship; Warehouse packs, dispatches and (with the planned Delivery Driver role) delivers.
- Follow-on (not decided): if stock physically sits in our warehouse, the warehouse should confirm stock received from sellers (see O-2 note).
- The team will divide the Sprint 3 task list among themselves.

## D-SA (stated, 23 Nov): seller accounts need admin approval

- Manthan: "seller WILL require approval from the admin".
- A pending seller **can sign in** but **can't change products**, and the **shop and its products are hidden** from customers.
- A rejected shop can **reapply after a cooldown**. The admin can also **ban** (deactivate) or **delete** the account.
- Permission: a new **`user:approve`** (Manthan picked it over reusing user:deactivate), plus **`user:delete`** for delete. Both are appended at the end of the seed so older permission ids don't move.
- These details were chosen during the build (not stated by Manthan; change them if needed): the cooldown is **7 days** (`SHOP_REAPPLY_DAYS`); reject needs a reason of 3–300 characters; delete is refused while the account owns products or orders; ADMIN accounts can't be deleted; approving a product is refused while its shop isn't approved.

## Open: needs a decision (don't decide silently)

| # | Question |
| --- | --- |
| O-1 | **JWT ownership: E1 or E4?** Suggested split: E4 = how the token travels (issue, header, HS256 signing, expiry, device cookie, HTTPS); E1 = what it means (authenticate's is_active/token_version check, guard, authorize). Manthan thought JWT was Kushvendra's (E4); every doc so far puts it in E1. When decided, update the handbook, the deck's E1/E4 slides and the engine table. |
| O-2 | **Seller add-product: does a new product need approval?** **Parked 23 Nov (stated):** keep Ayush's `POST /seller/products` as is, so new products go live as APPROVED (only sellers whose shop is approved can upload: D-SA). Manthan floated warehouse staff approving listings once stock is confirmed; the counter-argument was that stock is already auto-gated (stock 0 = hidden) and suggested warehouse-confirms-stock + admin content check only if sellers ship stock to our warehouse (open: fulfilment model for Sprint 3). Not built. |
| O-3 | **Make the home page lighter?** (One small request per shelf instead of the top 60.) Unanswered; tied to paging. |
| O-4 | **Align Sprint 3 table names with the team's design pages?** (CONFIRMED vs PAID, a PENDING payment state, invoice_no vs invoice_number, stock table semantics.) Recommended, not confirmed. |
| O-5 | Add an API-wide rate limit (`express-rate-limit`, ~100/min/IP)? Offered. |
| O-6 | ~~Add an IP column and a "top IPs" box to the admin Audit page?~~ **Done 23 Nov** (asked for by Manthan). |
| O-7 | Seller product rename/create/delete from Seller Central? Offered. |
| O-8 | Guide name for the handbook: not given yet. |

## Recommendations made (not decisions)

- Stock locking design: `SELECT … FOR UPDATE` in ascending product_id order inside a transaction.
- `GET_LOCK` around role moves.
- Images: WebP resize → S3/R2/Cloudinary → CDN.
- Native bcrypt or a worker thread; Redis for the login counter and session cache; batching audit writes.
- Load test with autocannon/k6.
- Write the E2 OOP classes *before* checkout, so checkout is built on them.

## D-PRICE (stated, 30 Nov): realistic demo prices

- Manthan: prices must make sense ("a couch costing 1 lakh"). Counterpoint: a linen 3-seater at ₹99,000 is premium but not absurd; the real outliers were the ₹1,95,000 vase, ₹55,000 face cream, ₹79,999 foundation and ₹4,000 phone case. All 12 re-priced to Indian retail levels: ₹899 (serum) to ₹64,999 (sofa).
- Kept on purpose for the tests: product #1 (₹1,299) stays under the ₹5,000 refund limit; product #2 (₹29,990) stays above it and above the ₹5,000 free-shipping line.
- `db/seed.sql` (products + the 5 seed orders, transactions, refunds), `003` aligned, and migration `008_realistic_prices.sql` for existing databases: it only updates rows still at the old seed value, so seller edits and real orders are untouched. Shop price bands now Under 2k / 2k–10k / 10k–30k / Over 30k.

## D-BRAND (stated, 30 Nov): the store is now called VENDORA

- **Update (30 Nov, later):** Manthan renamed it again, from ECOMMERCE to **VENDORA**. Wordmark V*E*NDORA (`italicAt: 1`), support@vendora.test, @VENDORA TECH PVT.LTD, "VENDORA Fulfilment Centre". Everything below still applies with VENDORA in place of ECOMMERCE.

- Manthan: "change our store name to ecommerce" (the shop brand, not the database; the database stays `team3_store`).
- Changed: `frontend/src/config.js` BRAND (name, wordmark `ECOMM`*E*`RCE` with `italicAt: 5`, tagline "Everything you need, delivered.", support@ecommerce.test, @ECOMMERCE TECH PVT.LTD), the browser tab title, "Ships from", "Shop on", the delivery line on orders, the welcome pop-up, and the warehouse name (`WAREHOUSE_NAME` default and `.env.example`).
- Chosen (bakery puns no longer fit): sign-in headline "Everything you need, delivered"; register "Join the store"; seller pages "Your shop, our customers". Change them in AuthShell / RegisterPage / SellerLogin / SellerRegister if wanted.
- Left on purpose: code comments, `baguette.css`, `tests/baguette.test.js`, the cart storage key `baguette.cart` (renaming it would empty every cart), the "Baguette / Bakery" product-image option. Older docs, the handbook, the deck, the workflow doc and the explorer still say BAGUETTE (historical; update only if asked).
