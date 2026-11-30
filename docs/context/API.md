# API: every endpoint (base path `/api`, JSON in and out)

- Auth header: `Authorization: Bearer <JWT>`.
- Errors: `{ error: CODE, message, details? }`.
- Recorded examples of every call (88 real calls, 23 Nov 2026) are in the S4.3 HTML page (see DELIVERABLES.md).
- Guard = `guard(resource, action, ownerOf?)` → `authorize()`. "(own)" means the ownership check runs too.

## Public (no token, no guard, no audit except sign-in)

| Method | Path | Input | Notes |
| --- | --- | --- | --- |
| GET | /health | — | `{ ok, cacheReady }` |
| POST | /auth/register | name 2–80, email, password 8+ (letter + number) | Always CUSTOMER. 400 VALIDATION (all fields at once), 409 EMAIL_TAKEN |
| POST | /auth/register-seller | name 2–80, email, password 8+ (letter + number), shopName 2–80, shopSlug? (3–60, made from shopName if empty) | Creates a SELLER account + its shop in **one transaction**; the shop starts **PENDING**. 409 EMAIL_TAKEN / SLUG_TAKEN. Audited as SELLER_REGISTERED |
| POST | /auth/login | email, password, portal 'admin'\|'staff', role (only from the customer or seller page) | See ARCHITECTURE.md §6. 401 BAD_CREDENTIALS / INACTIVE / WRONG_PORTAL / ROLE_MISMATCH, 429 LOCKED / IP_LIMIT. Sets the `t3_device` cookie |
| GET | /auth/staff-roles | — | Roles with staff_login = 1 |
| GET | /catalog/categories | — | Categories with approved product counts (feeds the Shop menu); products of unapproved shops are not counted |
| GET | /catalog/products | q, category, minPrice, maxPrice, minRating, sort, limit | APPROVED products of approved shops only; typo correction when 0 results (`correctedQuery`); 400 if min > max |
| GET | /catalog/products/:id | — | 404 if PENDING or the shop is not approved; a SOLD_OUT page still opens |
| GET | /shops/:slug | — | Shop + visible products, featured first; 404 for an unknown slug **or a shop that is not APPROVED**. Review fields are not returned |
| GET | /uploads/* | — | Uploaded shop images (static) |

## Signed in (requireUser, no permission needed)

| Method | Path | Notes |
| --- | --- | --- |
| GET | /auth/me | user, roleChain, permissions, grantedBy |
| POST | /auth/logout | 204; bumps token_version (every session of that user ends) |
| GET | /auth/activity | Caller's last 15 audit entries |
| GET | /auth/permission-catalog | All permissions |
| POST | /auth/check | Runs the real authorize() for {resource, action, ownerId?}. Always 200 with ALLOW/DENY + reason (Access Lab) |

## Guarded (38 routes)

| Method | Path | Guard | Notes |
| --- | --- | --- | --- |
| PUT | /auth/profile | user:update_own (self) | name 2–80 |
| PUT | /auth/password | user:update_own (self) | currentPassword, newPassword (8+, letter + number, different); signs out other devices, returns a fresh token |
| GET | /admin/users | user:assign_role | |
| PUT | /admin/users/:id/role | user:assign_role | roleId; 403 SELF_CHANGE for yourself; 404 unknown user; applies on the next request |
| PUT | /admin/users/:id/active | user:deactivate | isActive; 403 SELF_CHANGE; deactivating bumps token_version. This is the "Ban" button on the Approvals page |
| DELETE | /admin/users/:id | user:delete | Permanent. 403 SELF_CHANGE (yourself), 403 LOCKOUT (an ADMIN account), 409 IN_USE if the account owns products or orders (deactivate instead), 404 unknown; 204. The shop is deleted with it (CASCADE); audit rows stay |
| GET | /admin/sellers | user:approve | status = PENDING \| APPROVED \| REJECTED (omit for all) → `{ sellers, counts }` |
| PUT | /admin/sellers/:id/approve | user:approve | PENDING → APPROVED; 409 NOT_PENDING otherwise; 404 no shop |
| PUT | /admin/sellers/:id/reject | user:approve | reason 3–300 (400 if missing) → REJECTED, reason shown to the seller; 409 NOT_PENDING |
| GET | /admin/roles | role:manage | Roles with direct and effective permissions, depth |
| GET | /admin/permissions | role:manage | |
| POST | /admin/roles | role:manage | name CAPITALS_AND_UNDERSCORES (2–39), description, parentRoleId?; rebuilds the cache |
| PUT | /admin/roles/:id/parent | role:manage | parentRoleId or null; **409 CYCLE**; rebuilds the cache (left out of the S4.3 page for now, D-SELF) |
| PUT | /admin/roles/:id/permissions | role:manage | {grant:[ids], revoke:[ids]} in one transaction; 403 LOCKOUT if ADMIN would lose role:manage or user:assign_role; rebuilds the cache |
| GET | /admin/audit | audit:read | page, pageSize ≤ 100, decision, resource; newest first; every entry has `ip` |
| GET | /admin/audit/ips | audit:read | Top 10 IPs of the last 7 days: ip, total, denied, accounts, lastSeen; most refusals first |
| GET | /admin/report | role:manage | Permission report + warnings, cacheBuiltAt, cacheBuildMs |
| GET | /admin/overview | role:manage | Admin dashboard numbers |
| GET | /admin/categories | category:manage | |
| POST | /admin/categories | category:manage | name 2–60, parentId?; slug made from the name |
| PUT | /admin/categories/:id | category:manage | name, parentId; **409 CYCLE** if moved under its own child |
| DELETE | /admin/categories/:id | category:manage | 409 IN_USE while products are in it; 204 if empty |
| GET | /seller/products | product:create | The caller's products |
| POST | /seller/products | product:create | Ayush, 9447021. name 2–120, description ≤ 400, price, mrp ≥ price, stock, categoryIds 1–8, image, imageUrl? → 201. Saved as **APPROVED** with categories in one transaction. 403 SHOP_NOT_APPROVED while the shop is not approved |
| POST | /seller/products/upload-image | product:create | Raw PNG/JPG/WebP ≤ 5 MB, magic bytes checked → `{ imageUrl }`. 403 SHOP_NOT_APPROVED as above |
| PATCH | /catalog/products/:id | product:update (own) | price 0–10,000,000, stock whole 0–100,000; stock 0 ⇄ SOLD_OUT; 403 NOT_OWNER; **403 SHOP_NOT_APPROVED** for a SELLER whose shop is not approved |
| PUT | /seller/products/:id/categories | product:update (own) | categoryIds: 1–8 existing ids; 403 SHOP_NOT_APPROVED as above |
| PUT | /seller/products/:id/featured | product:update (own) | featured true/false; 403 SHOP_NOT_APPROVED as above |
| GET | /seller/products/:id/stats | product:update (own) | |
| GET | /seller/stats | product:create | Seller insights; sales.available = false |
| GET | /seller/shop | shop:update (self) | Includes status, reviewNote, reviewedAt, appliedAt, and `canReapplyAt` when REJECTED; plus `reapplyDays` |
| POST | /seller/shop/reapply | shop:update (self) | REJECTED → PENDING once SHOP_REAPPLY_DAYS (default 7) have passed since the decision. 409 NOT_REJECTED, 409 TOO_SOON (`details.canReapplyAt`) |
| PUT | /seller/shop | shop:update (self) | name, slug (unique), about, returnPolicy; 409 SLUG_TAKEN |
| POST | /seller/shop/logo, /seller/shop/banner | shop:update (self) | raw image body ≤ 2 MB, magic bytes checked; 400 fake image; 409 NO_SHOP |
| GET | /ops/stock | stock:read | All products, any status |
| PATCH | /ops/stock/:id | stock:update | Stock only (warehouse); Finance gets 403 |
| GET | /admin/products | product:approve | PENDING listings, oldest first (with shopStatus) |
| PUT | /catalog/products/:id/approve | product:approve | PENDING → APPROVED (SOLD_OUT if stock 0). 404 unknown, 409 NOT_PENDING, 409 SHOP_NOT_APPROVED while the seller's shop is not approved |

Note: the seller permission is `shop:update_own`. The route asks for `shop:update` with owner = self, so authorize() falls back to the `_own` grant.

## Error catalogue

| Status | Code | When |
| --- | --- | --- |
| 400 | BAD_JSON | Body isn't valid JSON |
| 400 | VALIDATION | Field errors in `details` (also min price > max, fake image) |
| 401 | NO_TOKEN | Route needs a signed-in user |
| 401 | BAD_TOKEN | Token tampered, malformed or expired |
| 401 | SESSION_ENDED | Token revoked (logout, password change, deactivation, inactive) |
| 401 | BAD_CREDENTIALS | Wrong password or unknown email (same message) |
| 401 | INACTIVE | Account deactivated |
| 401 | WRONG_PORTAL | Wrong sign-in page (`details.portalHint`) |
| 401 | ROLE_MISMATCH | Customer or seller page used by a different role (`details.portalHint`) |
| 403 | NO_PERMISSION | Role lacks the permission |
| 403 | NOT_OWNER | Only `_own` is held and the row is someone else's |
| 403 | SELF_CHANGE | Admin changing or deactivating themselves |
| 403 | LOCKOUT | Revoking ADMIN's critical permissions; deleting an ADMIN account |
| 403 | SHOP_NOT_APPROVED | A seller changing products before the shop is approved |
| 404 | NOT_FOUND | Unknown route, user, role, product (also PENDING or unapproved shop) or shop (also not approved) |
| 409 | EMAIL_TAKEN · SLUG_TAKEN · IN_USE · NO_SHOP · CYCLE · NOT_PENDING · NOT_REJECTED · TOO_SOON · SHOP_NOT_APPROVED | Conflicts |
| 413 | TOO_LARGE | Body over 100 KB (upload over 2 MB) |
| 429 | LOCKED · IP_LIMIT | Sign-in protection (message states the 15-min wait) |
| 500 | SERVER_ERROR | Unexpected bug (fixed message, logged on the server) |
| 503 | DB_DOWN · FAIL_CLOSED | MySQL unreachable; cache not ready or audit write failed |
| 503 | SERVER_DOWN | Sent by the Vite dev proxy when the API isn't running |
| — | NETWORK | Frontend only: the browser couldn't reach the site |

Frontend `api.js` throws `ApiError`. `ours = true` for 5xx, network and server-down errors, so the page tells the customer "Something went wrong on our side, not with your details."

## Not built (no routes)

- Orders, checkout, payments, refunds, invoices, reviews
- Product rename and delete
- Paging
- Any order routes (`GET /api/orders` → 404)


## Staff accounts and HR -> Admin account requests (built 30 Nov, D-ACC; tests written, not yet run)

| Method | Path | Guard | Notes |
| --- | --- | --- | --- |
| GET | /accounts/roles | account_request:create | Roles HR may request: staff roles only (`staff_login = 1`, except CEO): FINANCE, WAREHOUSE_STAFF, HR today |
| GET | /accounts/directory | account_request:create | Staff accounts HR may target (same rule): id, name, email, role, isActive |
| GET | /accounts/requests | account_request:read | ?status=PENDING\|APPROVED\|REJECTED; newest first, pending on top; `{ requests, pending }` |
| POST | /accounts/requests | account_request:create | type CREATE: name, email, roleId (staff role only, 400 otherwise), candidateId? (must be OFFERED), reason 3–300. type DEACTIVATE/DELETE: targetUserId, reason. 409 EMAIL_TAKEN / DUPLICATE_REQUEST / ALREADY_INACTIVE; 403 SELF_CHANGE / NOT_STAFF (target is not a staff account) |
| PUT | /accounts/requests/:id/approve | account_request:decide | CREATE needs tempPassword (8+, letter + number); account created with must_change_password = 1. DEACTIVATE bumps token_version. DELETE refused 409 IN_USE if the account owns products/orders or is referenced (refunds etc.). Account change + request update in one transaction (request row FOR UPDATE). 409 NOT_PENDING, 403 SELF_APPROVAL |
| PUT | /accounts/requests/:id/reject | account_request:decide | note 3–300 (shown to HR) |
| GET | /admin/staff | user:read | Every account whose role is not CUSTOMER or SELLER, with role, isActive, mustChangePassword, locked |
| POST | /admin/users | user:create | name, email, roleId, tempPassword → 201, must_change_password = 1; 409 EMAIL_TAKEN |
| PUT | /admin/users/:id | user:update | name, email; signs the person out (token_version bump); 403 SELF_CHANGE for yourself; 409 EMAIL_TAKEN |
| PUT | /admin/users/:id/password | user:update | tempPassword; temporary again, signs out, clears lockout; 403 SELF_CHANGE |

**Temporary passwords:** while `mustChangePassword` is true, `guard()` refuses every protected action except `user:update_own` (change password / name) with **403 PASSWORD_CHANGE_REQUIRED**, and writes a DENY audit row. Public routes and `/auth/me`, `/auth/logout`, `/auth/activity` still work. `PUT /auth/password` clears the flag. Login and `/auth/me` return `user.mustChangePassword`.

`DELETE /admin/users/:id` now returns **409 IN_USE** (instead of a 500) when a foreign key still references the account.


## Added 30 Nov (D-ROLES, D-SUP, D-WH): teams, refunds, tickets, intake, orders

| Method | Path | Guard | Notes |
| --- | --- | --- | --- |
| POST | /accounts/requests (type PROMOTE) | account_request:create | targetUserId + roleId (a staff role, not the current one); Admin approves via /accounts/requests/:id/approve; approval changes the role and clears manager_id |
| GET | /team | team:manage | `{ associateRole, members, available }`: own team + associates of the officer's parent role who are in nobody's team; 409 NO_TEAM_ROLE (e.g. HR) |
| POST | /team/members | team:manage | userId; 409 WRONG_ROLE / ALREADY_IN_TEAM (atomic: `WHERE manager_id IS NULL`) |
| DELETE | /team/members/:id | team:manage | 204; 404 if not in your team |
| PATCH | /ops/refunds/:id | refund:approve | Now **403 ABOVE_LIMIT** when amount > REFUND_ASSOCIATE_LIMIT and the caller lacks refund:approve_any |
| POST | /ops/refunds/:id/escalate | refund:approve | Associate above the limit → escalated_to = their manager (NULL = any officer); 409 NOT_NEEDED / CONFLICT |
| GET | /ops/refunds/limits | refund:approve | `{ associateLimit, canApproveAny, managerId }` |
| POST | /customer/orders/:id/refund | refund:request_own | Now creates the refund row (409 DUPLICATE_REFUND / NO_PAID_TX) |
| GET/POST | /my/tickets | ticket:read_own / ticket:create_own (own) | orderId (own, paid), category, subject 3–120, body 2–1000; 409 DUPLICATE_TICKET / NOT_PAID |
| GET | /my/tickets/:id, POST /my/tickets/:id/messages | ticket:read_own (owner) | 403 NOT_OWNER for others; 409 NOT_OPEN after resolution |
| GET | /support/tickets, /support/tickets/:id | ticket:read | ?status=OPEN\|RESOLVED; detail includes the order |
| POST | /support/tickets/:id/messages | ticket:resolve | reply while OPEN |
| POST | /support/tickets/:id/resolve | ticket:resolve | resolution REFUND (refund request, Finance approves) \| EXCHANGE (free replacement order, status PAID, stock taken; only if DELIVERED; productIds optional) \| NO_ACTION; note 3–500; one transaction |
| PATCH | /ops/orders/:id/status | order:update_status | PACKED / SHIPPED / DELIVERED / CANCELLED, one legal step only (409 INVALID_TRANSITION) |
| POST | /orders | order:create | Now **409 OUT_OF_STOCK** (`details.available`) and reduces stock |
| GET | /ops/intake, POST /ops/intake/:id/confirm, /reject, /new | stock:read / stock:update | MySQL `stock_receipts`; confirm/reject only once (409 ALREADY_DECIDED); seller = product owner |
| POST | /seller/intake | product:update (own) + approved shop | Seller declares a shipment of their own product |
| (removed) | POST /ops/orders/reset | — | did nothing on MySQL |


## Delivery (D-DEL)

| Method | Path | Guard | Notes |
| --- | --- | --- | --- |
| GET | /ops/delivery/board | delivery:read | warehouse, maxStops, drivers (+ open run), ready.local (PACKED, in zones, not in an active run), ready.outstation, runs, zones |
| POST | /ops/delivery/preview | delivery:assign | orderIds → planned order, legs, totalKm, naiveKm (nearest neighbour alone); 409 CANNOT_PLAN with a reason per order |
| POST | /ops/delivery/runs | delivery:assign | driverId, orderIds (1–15), pickupAt? (default now + 30 min) → 201 run with stops in route order; 409 NOT_A_DRIVER / DRIVER_BUSY / NOT_READY / ALREADY_ASSIGNED / CANNOT_PLAN |
| DELETE | /ops/delivery/runs/:id | delivery:assign | only PLANNED (409 NOT_PLANNED) |
| GET | /driver/runs | delivery:read_own | own runs, open first |
| GET | /driver/runs/:id | delivery:read (own via read_own) | |
| POST | /driver/runs/:id/start | delivery:update (own) | PLANNED → ON_ROUTE; PACKED orders → OUT_FOR_DELIVERY (history note names the driver) |
| POST | /driver/runs/:id/stops/:orderId/delivered | delivery:update (own) | note?; order → DELIVERED; 409 NOT_ON_ROUTE / ALREADY_DONE |
| POST | /driver/runs/:id/stops/:orderId/failed | delivery:update (own) | reason 3–200; order → PACKED (back to the warehouse); last stop closes the run (DONE) |


## Checkout (D-CHK) and sign-in privacy (D-PRIV)

| Method | Path | Guard | Notes |
| --- | --- | --- | --- |
| POST | /orders | order:create | items + (addressId \| typed shipping fields) + idempotencyKey? (or Idempotency-Key header). **shippingFee from the body is ignored.** 201 new / 200 `replayed: true` for the same key. Order has `expiresAt` (10 min). 409 OUT_OF_STOCK / NOT_AVAILABLE (unapproved shop) |
| POST | /checkout/quote | order:create | Same body, nothing saved: lines (price, problem), kind LOCAL\|COURIER, km, area, fee, subtotal, total, freeAbove, canOrder |
| POST | /orders/:id/pay | payment:create (own) | Now 409 ORDER_EXPIRED after the window (the order is cancelled, stock released) |
| GET/POST | /my/addresses | address:read_own / update_own | max 10; label, name, phone (10–15 digits), line1, line2?, city, state, pincode (6) |
| PUT/DELETE | /my/addresses/:id | address:update_own | own only (404 otherwise); deleting the default promotes the newest |
| PUT | /my/addresses/:id/default | address:update_own | exactly one default |

`POST /auth/login`: WRONG_PORTAL / ROLE_MISMATCH now carry the neutral message "This account can't sign in on this page." and **no `details.portalHint`**; BAD_CREDENTIALS never mentions remaining attempts.
