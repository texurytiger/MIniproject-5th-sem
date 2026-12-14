# Frontend (React 18 + Vite, E4): BAGUETTE storefront and consoles

## Routes (from `frontend/src/engines/e1-access/index.jsx` and `frontend/src/storefront/index.jsx`)

| Path | Page | Access |
| --- | --- | --- |
| / | HomePage (hero with laptop + live clock, category tiles, shelves) | public |
| /s | SearchPage (filters: category, price range, rating, sort; typo banner) | public |
| /p/:id | ProductPage | public |
| /cart | CartPage (cart kept in localStorage; **no checkout**) | public |
| /shop/:slug | ShopPage (seller's public shop) | public |
| /login | CustomerLogin (sends role CUSTOMER) | public |
| /register | RegisterPage | public |
| /seller/login | SellerLogin (sends role SELLER) | public |
| /seller/register | SellerRegister (account + shop; the shop starts PENDING) | public |
| /staff/login | StaffLogin (**no role picker**; shows "Teams that sign in here: Finance · Warehouse · Leadership" from /auth/staff-roles) | public |
| /admin/login | AdminLogin | public |
| /account | AccountPage (profile, password, activity) | signed in |
| /lab | AccessLabPage (try authorize() for any permission) | signed in |
| /seller | SellerHome = Seller Central (inventory: price, stock, categories, featured; shop page editor with logo/banner upload; insights with charts; sales "pending"). A `ShopGate` banner shows on every tab while the shop is PENDING or REJECTED (reason + "Apply again" once the cooldown ends), and product controls are disabled | product:create |
| /ops | OpsHome (stock table; Warehouse can edit stock; Finance/CEO view) | roles FINANCE, WAREHOUSE_STAFF, CEO, ADMIN |
| /admin → /admin/dashboard | DashboardPage (overview, KPIs, attention items, greeting) | role:manage |
| /admin/approvals | ApprovalsPage: seller shops (Waiting / Rejected / Approved tabs; Approve, Reject with reason, Ban, Delete) and listings awaiting approval (Approve) | user:approve (listings section needs product:approve) |
| /admin/categories | CategoriesPage (create, rename, move, delete) | category:manage |
| /admin/users | UsersPage (change role, deactivate, delete with confirm) | user:assign_role |
| /admin/roles | RolesPage (create role, move parent, grant/revoke) | role:manage |
| /admin/matrix | MatrixPage (role × permission grid) | role:manage |
| /admin/audit | AuditPage (Time, User, **IP address**, Request, Decision, Reason) + a "Top IP addresses" card (last 7 days, most refusals first) | audit:read |
| /admin/lab | AccessLabPage | role:manage |
| /admin/selftest | SelfTestPage (18 live E1 scenarios) | role:manage |

Routes are data. The guard in `App.jsx` checks `public`, `roles` or `permission` against `/auth/me` (UX only: the server is the real check).

## Key files

- `app/api.js`: `api()` adds the JWT and parses JSON. It throws `ApiError(status, code, message, details, ours)`. `tokenStore` wraps `localStorage` in try/catch. `TOKEN_KEY` is exported.
- `app/AuthContext.jsx`: `me`, `login`, `logout`, `register`, `refresh`, `changePassword`, `updateName`. **login() revokes the existing token first** (POST /auth/logout, clear, setMe(null)), and a `storage` listener syncs tabs (one account per browser, D-12).
- `engines/e1-access/auth/shared.jsx`: `useSignIn(portal, role)`, the error display with a "Go to <right sign-in page>" link from `portalHint`, and `AlreadySignedIn({wanted})` (the gate with "Sign out and switch account"), used by all 5 sign-in pages.
- `storefront/StoreLayout.jsx`: header and Shop menu. The categories fetch **retries with backoff** (3 s doubling to a 30 s cap, keyed on `[cats.length, pathname]`), which fixed D-13 (empty Shop menu when the page opened before the API was ready).
- `storefront/portals/charts.jsx`: Kpi, Attention, greeting and chart components for the dashboards.
- CSS: `baguette.css` (brand), `storefront/store.css`, `styles.css`. BAGUETTE palette: brown `#312219`, tan `#ECCEAA`, cream `#EDE6DE`.
- `frontend/public/img/`: hero images, `leather.jpg`, and product photos in `img/products/*.png` (12).

## Design history

- **The team liked the original black + cream design.** Navy/burgundy/ivory was only a mockup. The frontend was overhauled from Canva designs into BAGUETTE on 22 Nov, keeping the home page's "Shop by category" and "Best sellers" sections and the search page layout.
- 23 Nov:
  - hero aspect ratio fixed at every breakpoint;
  - a live clock added on the laptop screen in the hero (LaptopClock);
  - dashboards polished, with Best sellers back to a normal-width card;
  - a stray "t3 />" favicon text bug fixed (D-15).

## Known frontend gaps

- No checkout, orders, paging, or product create/rename/delete UI.
- Sales charts are empty ("No sales yet").
- Home page shelves come from one top-60 request (see ARCHITECTURE.md §9).


## Added 30 Nov (D-ACC)

- `/admin/staff` → `StaffPage` (permission `user:read`, nav "Staff accounts"): HR requests (Waiting / All; Approve with a temporary password for CREATE, Reject with a note), a "Create a staff account" form, and the staff table (Edit name/email, Reset password, Deactivate/Reactivate, Delete).
- Staff portal tab **"Account requests"** (`account_request:create`) → `storefront/portals/HrAccountRequests.jsx`: request a new account (optionally pre-filled from an OFFERED applicant), request deactivate/delete, and see every request with its status and Admin's note.
- `App.jsx` `Protected`: if `me.user.mustChangePassword`, every protected page redirects to `/account#security`; the account page shows a "Choose your own password" banner and hides the orders section until it is changed.


## Added 30 Nov (D-ROLES, D-SUP, D-WH)

- **Temporary password locks the whole site**: `PasswordGate` in `App.jsx` wraps every route (public store pages too) and sends the user to `/account#security`; the account page then shows only "Set your password".
- Staff portal tabs: **Support tickets** (`ticket:read`, `SupportTickets.jsx`: queue, thread, reply, resolve with refund/exchange/no action) and **My team** (`team:manage`, `TeamPage.jsx`). HR "Account requests" can now request **Promote / change role**.
- Account page: **Help with an order** (`CustomerTickets.jsx`) for customers.
- Refunds tab: shows the associate limit, "Escalate to officer" above it, and highlights refunds escalated to you.
- Warehouse orders: 44px thumbnails (`.oi-thumb`, the art no longer stretches), "Mark delivered" on shipped orders, reset button removed. Logistics intake shows the seller (product owner) instead of a free-text box.
- `STAFF_ROLES` in AuthContext lists every staff-portal role (used by `/ops`, `homeFor`, the staff sign-in page).


## Delivery (D-DEL)

- Staff portal tabs: **Delivery runs** (`delivery:read`, `DeliveryBoard.jsx`: ready orders, live route preview, assign driver + pickup time, runs list with cancel) and **My deliveries** (`delivery:read_own`, `DriverRuns.jsx`: pickup time, X of Y stops left, route, Navigate / Delivered / Could not deliver).
- `RouteMap.jsx`: street map (Leaflet + OpenStreetMap tiles) with numbered stops and a Street map / Simple sketch switch. If tiles fail to load it shows the offline SVG sketch. On phones the stop labels show when you tap a pin. Also has `googleMapsLink()` for directions.
- Customer timeline shows "Out for delivery" and the real latest event; the invented "BlueDart / AWB TRK-T3-99214" text was removed.


## Checkout (D-CHK)

- `/checkout` → `CheckoutPage.jsx` (order:create): saved/new address, live server quote (fee by zone distance or courier), mock payment (UPI / test card / net banking), countdown while the order is reserved, retry after a declined payment, confirmation. The cart's "Proceed to buy" now opens it.
- Account page: **Your addresses** (`AddressBook.jsx`).
- Charts: `axisTicks()` in `charts.jsx` gives whole-number ticks for counts (no 1.25 / 3.75 units).
- Sign-in error box no longer names the account type; it lists the three sign-in pages instead.

## UI polish (30 Nov 2026)

- **Line charts** (`charts.jsx` `LineChart`): hovering anywhere over a period highlights its dot and shows a label with the period and value ("Nov 26 · 5 units" or "₹…"); a `<title>` gives the same text as a native tooltip.
- **Checkout** (`CheckoutPage.jsx`): numbered step headings, selectable address tiles, payment-method tiles (UPI / Card / Net banking), test-value note folded into a "Demo payment" expander. The confirmation page shows a small green tick, order number + method, a 4-step progress strip (Paid → Packed → Out for delivery/courier → Delivered), the items, the delivery address and "Track my order". It is built from what the checkout already had (quote + chosen address), not an extra API call.
- **Admin Roles** (`RolesPage.jsx`): role tree with permission counts; editor shows the inheritance chain (clickable), counts (direct / inherited / total), search, "only what this role has" filter, per-resource "Select all/Clear", each permission's description, and for inherited ones which ancestor grants it. Unsaved changes are marked "adding/removing" and a sticky bar shows +N/−M with Save/Discard; switching role or changing parent with unsaved changes asks first / is disabled. Same API calls as before (no server change).

## Acknowledgements, cart stepper, price range, checkout v2 (30 Nov 2026)

- **Toasts** (`frontend/src/app/toast.jsx`, mounted in `main.jsx`): bottom-right pop-ups, auto-dismiss (4 s, errors 6.5 s).
  - `api()` pops a generic acknowledgement after every successful POST/PUT/PATCH/DELETE, worded per endpoint (`ACK` table in `app/api.js`, e.g. intake confirm → "Restock accepted. Stock has been added."). Silent for sign-in, quotes, previews, order/pay (checkout says its own), access-lab checks.
  - Pages that already set a specific message use `useFlash()` (drop-in for `useState` msg); a specific message replaces the generic one, so each action is acknowledged once.
  - Sign-in ("Signed in as …"), sign-out ("You have been signed out"), session expiry, add/remove cart, payment success all pop. The old `alert()` calls in OpsHome/DeliveryBoard are now error toasts.
- **Cart quantity**: `QtyStepper` (− n +; at 1 the minus is a remove ✕) in `components.jsx`. Product page: once added, "Add to cart" becomes an "In your cart" box with the stepper bound to the cart and "Go to cart"; capped at min(10, stock). Cart page uses the same stepper. "Buy now" goes straight to /checkout.
- **Fix**: `/cart` opened directly (refresh) no longer bounces a signed-in user to login (waits for the session).
- **Shop filter**: custom min/max price (₹) under the price bands (`PriceRange` in `SearchPage.jsx`), using the existing `minPrice`/`maxPrice` query params; rejects min > max.
- **Checkout v2**: centred 1120 px layout, Cart → Checkout → Done progress, address cards in a grid with an "Add a new address" card, item rows with product thumbnails, dark summary card with free-shipping progress bar, tan pay button and trust notes; confirmation scrolls to top and pops "Payment received".

## Fixes (30 Nov 2026, later)

- Status pills (`.badge.dot`) were squashed to a 10 px box everywhere (warehouse queue, delivery runs, driver stops) by a global `.dot` rule added with the Roles legend; it is now scoped to `.perm-legend .dot`.
- `RouteMap.jsx`: the "Warehouse" label goes on the side away from both the first stop and the dashed return line; stop labels flip left near the right edge; labels have a light outline so lines never hide them; the map is capped at 720 × 420 px.
- Shop filter price bands (`SearchPage.jsx` `PRICE_STEPS`): Under Rs. 2k · 2k–10k · 10k–30k · Over Rs. 30k (D-PRICE).
- Home page: the floating pill nav overlapped the top strip by ~11 px (absolute child of the flex-column page starts at the top). It now hangs from a zero-height `.nav-anchor` under the strip: 22 px gap (`StoreLayout.jsx`, `baguette.css`).

## Responsive pass (done, 30 Nov)

Every page for every role was measured at 320, 375, 768, 1024 and 1440 px (no sideways page scroll; wide content scrolls inside its own box). Desktop (≥1101 px) looks as before.

- Sign-in pages: headline scales with the screen; cream button wraps; staff top bar wraps.
- Data tables: below 900 px a table scrolls sideways inside itself; above that, the box holding a table scrolls if needed (Admin → Staff at 1024 px).
- Seller Central, staff workspace and admin console (≤1100 px): the side menu becomes one swipeable row of tabs that keeps the active tab in view (`PortalLayout.jsx`), and the top pill is one line (logo + icons).
- Fixed-column layouts written inline in components (order cards `1fr 280px`, delivery `300px + 320px`, two-column forms, `180px 1fr`) carry `.rgrid` and stack to one column on phones.
- All `repeat(auto-fit|auto-fill, minmax(Npx, 1fr))` grids now use `minmax(min(Npx, 100%), 1fr)` so a column can never be wider than the screen.
- Smallest phones (≤380 px): store pill, search results bar and shop header shrink; product page is one shrinkable column; chart titles, team rows, order-card headers and the warehouse queue filter wrap or scroll.
- All rules are in `frontend/src/baguette.css` (end of file).
