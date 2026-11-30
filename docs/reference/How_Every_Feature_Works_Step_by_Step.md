# Team 3 Store — How Every Feature Works, Step by Step

Nov 23, 2026 · @Manthan

## 0. How to use this guide

Each section explains one feature that works **today**, in the order the code runs it: what the browser does, what the server checks, what the database stores, and what comes back. Anything not built yet is said plainly, so you never claim it in a viva.

**The journey every request takes** (the same road for every feature below):

1. **Browser (React):** the page sends a request with `fetch`, as JSON, through one helper file, `api.js`, which also attaches the sign-in token.
2. **Body reader:** `express.json()` turns the JSON into a JavaScript object, `req.body`. Bodies over 100 KB are refused (413) and broken JSON is refused (400).
3. **Security headers** are added to the reply.
4. **identify()** works out who is calling. No token means you continue as an anonymous visitor.
5. **Router** sends the request to the right route.
6. **guard()** (only on protected routes) asks E1: is this person allowed? If not: 401 or 403, and the route never runs.
7. **Validation** inside the route checks the input. Bad input: 400, nothing saved.
8. **Data layer (E3)** reads or writes MySQL, always with `?` placeholders.
9. **Reply:** JSON. Every error from every engine has the same shape: `{ error, message, details }`.

Who owns what: **E1** (DAA & OS, Manthan) decides who may do what. **E2** (OOPS, Sohan) holds the product rules. **E3** (DBMS, Ayush) owns the database. **E4** (WT, Kushvendra) is the web layer and the React pages.

## 1. Running the system

1. **`npm install`** downloads the packages into `node_modules` (once per fresh folder; the zip does not include them).
2. **`npm run db:reset`** runs `db/schema.sql` (drops and recreates every table) and then `db/seed.sql` (demo data: 7 roles, 28 permissions, 8 users, 9 categories, 12 products, 2 shops). It **wipes all data**, so it is for your laptop only, never a live database. Every demo account uses the password `Password@123`.
3. **`npm run dev`** (`scripts/dev.mjs`) starts two servers in one terminal: `[api]` is Express on port **4000**, `[web]` is Vite on port **5173**. You open 5173 in the browser. `Ctrl + C` stops both.
4. **The Vite proxy** (`vite.config.mjs`) forwards every `/api` call from 5173 to 4000, so the browser sees one site and no CORS setup is needed. If the API is not running, the proxy answers **503 SERVER\_DOWN** with a clear message instead of a blank failure.
5. **At startup** the server builds the permission cache ("7 roles in about 30 ms" in the log). If MySQL is down at that moment, the cache is not built and every protected request is refused until you restart (fail closed).
6. **For deployment:** `npm run build` makes the website files in `frontend/dist`, and `npm start` runs only Express, which then serves both the API and the website on one port.

**Protocol.** On your laptop everything travels over **plain HTTP** (the data never leaves your machine). When deployed, the host (Render, Railway and so on) provides **HTTPS** in front of our server and handles the certificate; our code is HTTPS-ready: `trust proxy`, HSTS, secure cookies and a Content-Security-Policy switch on with `NODE_ENV=production`, and the server refuses to start in production without a strong `JWT_SECRET` (32+ characters) and a database password. We do not handle HTTPS inside our code because the host already does it and renews the certificate automatically.

## 2. Register

**In the browser (React):**

1. As you type, the name, email and password live in a React **state object in the browser's memory** (`useState`). Nothing is saved anywhere yet.
2. On "Create account", the browser sends `POST /api/auth/register` with those three fields as JSON.

**On the server (Express):**

3. `express.json()` turns the JSON into a JavaScript object, `req.body`. It only exists in the server's memory for that one request and is thrown away afterwards (garbage collected). It is never written to a file.
4. **Clean-up:** the name is trimmed, and the email is trimmed and lowercased, so `Manthan@Gmail.com` and `manthan@gmail.com` count as the same account.
5. **Validation**, with every problem reported at once:
   - name: 2–80 characters
   - email: must look like an email
   - password: at least 8 characters, with at least one letter and one number
6. **Email already used?** One database lookup. If it is taken, the answer is **409 EMAIL\_TAKEN**.
7. **Hash the password with bcrypt** (cost 10, `bcryptjs` library). The result looks like `$2b$10$KIMPw0dfl5svl90Qyva9ae…` and contains:
   - `2b`: the algorithm version
   - `10`: the cost, 2¹⁰ = 1,024 rounds, deliberately slow to guess
   - the next 22 characters: a **random salt**, so two people with the same password get different hashes
   - the rest: the actual hash
8. **Save to MySQL:** one `INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)`, with `?` placeholders so SQL injection cannot work. The role is **always CUSTOMER**; if the request asks for ADMIN, the server ignores it.
9. **Audit log:** writes the row "REGISTERED".
10. **Reply:** **201** with your name, email and role. The password and the hash are never sent back.
11. **Signed in automatically:** the browser immediately runs the normal login (section 3) with the same email and password.

**The plain password is never stored anywhere.** Only the hash goes into the database. Even we cannot read your password.

**Objects in this flow (for the OOPS question):** Express creates `req`, `res` and `req.body` automatically (`req` and `res` are instances of Node's classes, extended by Express: inheritance). Our code creates the `validator()` object (it hides its list of mistakes: encapsulation), a `new HttpError(...)` when something fails (our own class, `extends Error`: inheritance), and the `{ name, email, passwordHash, roleId }` object passed to `data.users.create()`. We do **not** have our own `User` class yet.

**Weak spot:** two registrations with the same email at the exact same moment can both pass step 6; the database's `UNIQUE(email)` stops the second, but that user sees a generic 500 instead of "email taken".

## 3. Login

There are four sign-in pages, and each tells the server which area it is for:

| Page | Address | Who may use it | What the page sends |
| --- | --- | --- | --- |
| Customer | `/login` | CUSTOMER accounts | portal `staff`, role `CUSTOMER` |
| Seller | `/seller/login` | SELLER accounts | portal `staff`, role `SELLER` |
| Staff | `/staff/login` | Finance, Warehouse, CEO (roles marked `staff_login = 1`) | portal `staff`, **no role**: the team is read from the account |
| Admin | `/admin/login` | ADMIN accounts | portal `admin` |

**In the browser:** the page keeps email and password in React state, then sends `POST /api/auth/login` as JSON.

**On the server, in this order:**

1. **Basic check:** valid email, password not empty. If not: **400**.
2. **Too many attempts from your network?** 30 wrong passwords from one IP in 15 minutes gives **429** (section 6). This blocks the attacker's IP, not anyone's account.
3. **Find the user by email:** one query on an indexed column; it returns the user and their stored hash.
4. **Email not found?** We still run bcrypt against a dummy hash, so the answer takes the same time as a real check, then **401 "Incorrect email or password."** An attacker cannot tell from the timing or the message which emails exist.
5. **Known device?** A browser that signed in to this account before carries a signed cookie; the account lock in step 6 does not apply to it.
6. **Account locked?** After 5 wrong passwords from unknown devices, the account locks for 15 minutes for new devices only: **429** for the attacker, while the owner on their usual browser still gets in.
7. **Check the password** (the key step):

   > `bcrypt.compare(typedPassword, storedHash)` reads the **salt and cost** from inside the stored hash, hashes what you just typed **with that same salt**, and compares the two results. Equal means the password is correct.

   Nothing is ever decrypted: a hash cannot be reversed, we only re-hash and compare. Wrong password: the failure counters go up, and the answer is **401** with the same message as an unknown email (plus "2 attempts left" just before a lock).
8. **Account deactivated?** **401 INACTIVE.**
9. **Right page for this account?** Admin page: admins only. Customer and seller pages: the account's role must equal the page's role. Staff page: the account's role must be a staff role. Anything else: **401** with a link to the right page ("This is a seller account. Go to Seller Central →"). Admins are refused on every page except the admin page.
10. **Success:** reset the failure counters, set the **trusted-device cookie** (HMAC-signed, `httpOnly` so page scripts cannot read it, `SameSite=Lax`, `Secure` once on HTTPS), write "GRANTED" to the audit log, and create a **JWT**: signed with HS256 and our secret key, valid **2 hours**, carrying only `{ sub: userId, tv: tokenVersion }`.
11. **Reply:** **200** with the token and your name, email and role. The browser saves the token and goes to your area (store, Seller Central, staff workspace or admin console).

**The role always comes from the database, never from the form.** The role a page sends is only used to decide whether that page is the right one.

## 4. Staying signed in

**In the browser:**

1. The token from login is saved in **localStorage** under `team3.token`. There is one per browser, shared by every tab.
2. `AuthContext` calls `GET /api/auth/me` to learn who you are: your name, role, role chain (for example FINANCE → EMPLOYEE) and every permission you hold. Pages use this only to **hide** buttons; the server checks again on every call.
3. Every API call goes through `api.js`, which adds the header `Authorization: Bearer <token>`.

**On the server, identify() runs on every request** (except the health check and uploaded images, which come before it):

4. **No token?** You carry on as an anonymous visitor. Public pages (browse, search, sign-in) work; protected routes answer 401 at the guard.
5. **Check the signature** with our secret key (a fast calculation in memory). A forged or expired token: **401**.
6. **Read the user fresh from the database** by id (one indexed lookup, well under a millisecond). The account must be active, and the token's version `tv` must equal the user's current `token_version`. If not: **401 SESSION\_ENDED**.
7. The user is attached to the request as `req.user`, and the request continues.

Because the user is re-read every time, a role change made by an admin applies on that user's **very next request**.

**One account per browser:**

- If you are already signed in, every sign-in page shows "You are signed in as …" with two buttons: **Continue** or **Sign out and switch account**. You cannot quietly sign in as a second person.
- Starting a new sign-in **revokes the old token on the server first** (it is revoked before the new one is issued, so the new token is never caught by it).
- **Other open tabs follow:** when one tab signs in or out, the browser fires a `storage` event in the other tabs, and they reload who you are and show a notice. Before this fix, an old tab could keep showing staff screens while its requests already carried the admin's token.
- If any request comes back 401, the page clears the token and shows "Your session ended. Please sign in again."

## 5. Logout, password change and name change

A JWT cannot be "deleted" once it exists: any copy keeps a valid signature until it expires. So we revoke it with a **version number** instead.

**Logout** (`POST /api/auth/logout`):

1. The server adds 1 to your `token_version` in the `users` table.
2. It writes "LOGOUT" to the audit log and answers **204**.
3. The browser deletes its copy of the token.
4. Any old copy of that token now carries the old version, so identify() refuses it with **401** on the very next request.

**Change password** (Account page, `PUT /api/auth/password`):

1. Needs your **current** password, checked with `bcrypt.compare`. Wrong: 400 on that field.
2. The new one must be 8+ characters with a letter and a number, and different from the current one.
3. The new hash is saved and `token_version` goes up, so **every other device is signed out**.
4. This browser gets a fresh token straight away, so you stay signed in here.

**Change your name** (`PUT /api/auth/profile`): 2–80 characters. Protected by `guard('user', 'update_own')` with you as the owner, so you can only change your own name. Email cannot be changed yet.

**Deactivation by an admin:** the account's `is_active` becomes 0. identify() checks it on every request, so the user is out on their next click, and sign-in answers 401 INACTIVE.

## 6. Sign-in protection

The goal: stop password guessing **without** letting an attacker lock real users out. Two layers do this (`server/engines/e1-access/loginGuard.js`).

**Layer 1, per IP address (a sliding window):**

1. For each IP, the server keeps a list of the times of wrong passwords.
2. On every attempt, entries older than 15 minutes are dropped (that is the "sliding" part).
3. More than 30 left: that IP gets **429** "Too many sign-in attempts from your network" until old entries slide out.
4. No account is touched, so the real user on another network is unaffected.

**Layer 2, per account, unknown devices only:**

1. Each wrong password from a browser that has **never** signed in to this account adds 1 to `failed_logins`.
2. At 5, `locked_until` is set 15 minutes ahead. New devices then get **429** even with the right password.
3. A browser that signed in successfully before carries the **trusted-device cookie**: an id signed with HMAC, so it cannot be forged. That browser ignores the lock. **The password is still required every time**: the cookie only proves "this browser signed in before".
4. A successful sign-in resets the counter.

**Result:** an attacker hammering your account gets locked out, while you, on your usual browser, still sign in. Settings (30 per IP per 15 minutes, 5 per account, 15-minute lock, device remembered 180 days) come from `config.js` and can be changed with environment variables.

**Limit to admit:** the IP counters live in the server's memory, so they reset when the server restarts and are not shared between several servers.

## 7. Permission checks: who may do what

Every permission is a pair, `resource:action`, for example `product:update` or `role:manage`. Roles hold permissions, and users hold one role.

**The role tree.** A child role gets its own permissions **plus** everything above it. EMPLOYEE is a parent role nobody holds directly; FINANCE and WAREHOUSE\_STAFF inherit from it. ADMIN, CUSTOMER, SELLER and CEO are top-level roles.

**Building the cache (PermissionResolver, at startup and after any role edit):**

1. Read all roles and all grants from the database.
2. Run one **depth-first search** from every top-level role, using a stack (no recursion). Each role's set = its parent's set + its own grants.
3. Store the result in a hash map: role → (permission → which role granted it). Cost: about O(R × P) once, for R roles and P permissions (7 roles in about 30 ms).
4. Any role stuck in a loop gets an **empty** set and is reported (fail closed).
5. The new map is built off to the side and swapped in with one assignment, so no request ever sees a half-built cache (Node runs one piece of JavaScript at a time).

**A protected request (guard → authorize):**

1. The route is declared with its permission, e.g. `guard('product', 'update', ownerOfProduct)`.
2. Nobody signed in: the attempt is logged and the answer is **401**.
3. If the route has an owner check, the guard first looks up who owns the row (for example the product's `seller_id`).
4. `authorize()` decides with **one hash lookup, O(1)**, however deep the tree:

| Answer | Reason | When |
| --- | --- | --- |
| ALLOW | GRANTED | the role or an ancestor holds `resource:action` |
| ALLOW | GRANTED\_OWN | only `resource:action_own` is held, and the row is yours |
| DENY | NOT\_OWNER | only the `_own` version is held, and the row belongs to someone else |
| DENY | NO\_PERMISSION | nothing grants it: **deny by default** |
| DENY | NO\_TOKEN | not signed in |
| DENY | FAIL\_CLOSED | the cache is not built, or the audit write failed |

5. The decision is written to the audit log **before** it is returned (section 8).
6. ALLOW: the route runs. DENY: **403** ("You can only change items that belong to you." or "Your role (X) is not allowed to do this."). FAIL\_CLOSED: **503**.

**Why it is safe:** hiding a button in the browser protects nothing, so the browser's `can()` only hides things; the guard on the server is the real check. A missing permission costs nothing extra to refuse, because a missing key in the map already means no.

**Limits to admit:** if someone edits roles directly in the database (not through the admin pages), the cache keeps the old permissions until a restart or an admin edit. A request that passed its check a moment before a role change finishes under the old rule (a window of milliseconds).

## 8. The audit log

1. **Every** decision lands in the `audit_log` table: every permission check (allowed or refused), every sign-in attempt, registration and logout.
2. Each row stores: user id, email, resource, action, row owner, ALLOW or DENY, the reason (GRANTED, NOT\_OWNER, BAD\_CREDENTIALS, WRONG\_PORTAL and so on), the IP address and the time to the millisecond.
3. The row is written **before** the answer is returned. If writing it fails, the answer becomes **DENY**: a decision that was not recorded never happens.
4. The table is **insert-only** by design: our code has no UPDATE or DELETE for it. (Nothing in the database enforces this yet; a trigger or insert-only permissions would.)
5. The email is a **snapshot** of what was used at that moment, like a receipt. It is also the only record of failed sign-ins from unknown emails, which have no user id. That is why `user_id` has no foreign key: the log must survive even if a user is deleted.
6. Two indexes, `(user_id, id)` and `(decision, id)`, make "this user's history" and "all refusals" fast.

**Where you see it:** the admin Audit page (filter by allowed or refused and by resource, 15 per page), the admin dashboard ("Refused this week", refusal reasons, 7-day chart), and your own last 15 decisions on the Account page.

**Trade-off to admit:** every protected request waits for its log row, so a slow or locked database slows every request, and a failed write refuses the request.

## 9. Admin console

Only ADMIN accounts can sign in at `/admin/login`. Every admin page is protected twice: the browser hides it from other roles, and every API call behind it has a `guard`.

**Users** (`/admin/users`, needs `user:assign_role`):

1. Lists every account with role, active or not, and locked or not. Password hashes and counters are never sent.
2. **Change a role** (`PUT /api/admin/users/:id/role`): applies on that user's very next request, because identify() re-reads the role every time.
3. **Deactivate or reactivate** (`PUT /api/admin/users/:id/active`, needs `user:deactivate`): a deactivated user is refused on their next click. Reactivating also clears their failed-login counter.
4. **Lock-out guards:** an admin cannot change their own role or deactivate their own account (403 SELF\_CHANGE), so the last admin can never lock themselves out.

**Roles** (`/admin/roles`, needs `role:manage`):

1. **Create a role** with an optional parent.
2. **Move a role under a new parent:** before saving, a depth-first search walks **down** through the role's children (stack + visited set, O(R)). If the new parent is found among them, or is the role itself, the move would create a loop: **409 CYCLE**, nothing saved. Otherwise it is saved and the cache is rebuilt.
3. **Grant and revoke permissions** in one database **transaction**: all of it happens or none of it does. Then the cache is rebuilt.
4. **Lock-out guard:** ADMIN can never lose `role:manage` or `user:assign_role` (403 LOCKOUT), or nobody could fix roles again.

**Permission matrix** (`/admin/matrix`): the role × permission grid, showing which permissions are direct and which are inherited, with a CSV download. It reads the **same cache** that makes real decisions, so it always agrees with them. It also lists warnings, such as a role with users but no permissions, a permission nobody holds, or a role caught in a loop.

**Audit log** (`/admin/audit`): section 8.

**Self-test** (`/admin/selftest`): runs 18 real requests against the live server (no token, forged token, wrong password, deactivated account, wrong sign-in page, ownership and so on) and shows pass or fail for each.

**Access Lab** (`/lab`, any signed-in user): pick any `resource:action` and, optionally, a row owner, and the page asks the real `authorize()` (`POST /api/auth/check`). The answer shows ALLOW or DENY, the reason and which role granted it. It is audited like any other check.

## 10. Admin: category tree and overview dashboard

**Categories** (`/admin/categories`, needs `category:manage`, which only ADMIN holds):

1. **Add** a category with a name and an optional parent (Dairy → Milk). The web address (slug) is made from the name; a taken one gives **409 SLUG\_TAKEN**.
2. **Rename or move** a category. Moving it under one of its own sub-categories would create a loop: **409 CYCLE**, nothing saved.
3. **Delete** only works when nothing uses it. Products or sub-categories still attached: **409 IN\_USE** with the counts.
4. Each row shows how many products and sub-categories it has.

Assumption, not a team decision: only admins create categories; sellers pick from the list.

**Overview dashboard** (`/admin/dashboard`, needs `role:manage`; others get 403):

1. A greeting with today's date, and four headline numbers: accounts, live products (and how many await approval), low stock (15 or fewer left), and refused requests this week.
2. **Needs your attention:** listings waiting for approval, low stock, sold out, and refused requests (with a link to the audit log). If nothing needs attention, it says so.
3. **Charts**, hand-drawn in SVG (no chart library): allowed vs refused decisions over the last 7 days, accounts by role, products by status, and the top refusal reasons.
4. **Orders and revenue** shows "No orders yet": checkout is not built, so there is nothing to count. The numbers on this page are all real database counts, nothing made up.

## 11. Storefront: home page, categories and the Shop menu

The storefront is public: no sign-in is needed, and none of these routes has a guard.

**Loading the categories:**

1. The layout calls `GET /api/catalog/categories`.
2. The server returns every category with its parent and how many approved products it has, plus a rolled-up total (a parent's total includes its sub-categories) and a cover photo.
3. The browser builds the tree (`buildTree`) and shows it in the **Shop** menu: Beauty → Makeup, Skincare; Electronics → Audio, Mobile accessories; Home & Living → Decor, Furniture.
4. **If that request fails** (for example the page opened while the API was still starting), it tries again after 3 s, 6 s, 12 s and so on, and again on every page change, instead of leaving the menu empty until a reload.

**The home page, top to bottom:**

1. **Hero:** "Built for performance from Rs. X\*", where X is the cheapest electronics product right now. The photo keeps its shape at every screen width, and a live clock on the laptop screen shows the visitor's own time.
2. **Curated pieces:** products the sellers marked as featured.
3. **Shop by category** tiles, then **Best sellers** (most reviewed), an account band, **Loved by customers** (highest rated), and a "Sell with us" band.

Every list only ever shows **APPROVED** products. A product added to the bag from any card goes into the cart (section 13).

## 12. Search, filters, sorting and typo correction

**In the browser:**

1. You type in the search box or click filter chips (category and sub-category, price range, customer rating) and pick a sort.
2. Every choice is written into the **address bar** (`/s?q=headphones&category=audio&sort=price_asc`), so a search can be bookmarked or shared and the Back button works.
3. The page sends `GET /api/catalog/products` with those values. All filtering happens on the **server**; the browser never downloads the whole catalog.

**On the server** (public route, no guard):

4. **Clean the input:** the search text is trimmed and cut to 60 characters, the category must look like a slug, the list is capped at 60 products, and the sort must be one of `featured`, `price_asc`, `price_desc`, `rating`, `newest` (anything else becomes `featured`).
5. **Validation:** prices must be 0 or more, the minimum cannot be above the maximum, and the rating must be 0–5. Otherwise **400**.
6. **Category with sub-categories:** choosing Electronics also finds Audio and Mobile accessories. The server collects the category's whole subtree with a depth-first walk. An unknown category returns **no** products, never "everything".
7. **Search** with MySQL's **FULLTEXT** index on name and description (boolean mode), plus a `LIKE` fallback for partial words. Characters that FULLTEXT treats as commands are removed first, so text like `' OR 1=1 --` is just searched for, and finds nothing. Only **APPROVED** products are ever returned. All values go through `?` placeholders.
8. **Typo correction, only if that search found nothing:**
   - The server keeps a vocabulary of every word in approved products, rebuilt at most once a minute.
   - A **trigram index** (each word split into 3-letter chunks) quickly finds words that share chunks with what you typed.
   - **Damerau-Levenshtein distance** (dynamic programming) counts the edits needed: insert, delete, replace, or swap two neighbouring letters.
   - A word is corrected only if the closest match is within **1 edit** (words of 5 letters or fewer) or **2 edits** (longer words).
   - The search runs **once more** with the corrected words.
9. **Reply:** the products, the corrected words (if any) and the store's price range ("Prices in store: Rs. 4,000 – Rs. 1,95,000").

**Back in the browser:** results show with the count and sort, and if the spelling was fixed, a line says "Showing results for **wireless headphones**. No matches for ~~wireles headphines~~; our search corrected the spelling."

## 13. Product page, cart and shop pages

**Product page** (`/p/:id`, public):

1. `GET /api/catalog/products/:id` returns the product with its photo, price, MRP and discount, rating, stock, all its categories and its seller's shop.
2. Low stock shows "Only 14 left in stock". Category chips link to that category's search; the shop name links to the shop page.
3. A **SOLD\_OUT** product's page still opens (old links keep working), but it is hidden from search and lists.

**Cart** (`/cart`):

1. The cart lives **only in the browser**, in localStorage under `baguette.cart`, like a guest cart. Nothing is sent to the server yet.
2. Adding the same product again raises its quantity, up to 10 per product. Setting a quantity to 0 removes it.
3. All tabs stay in sync (the browser's `storage` event), and the bag icon shows the count.
4. Because the cart is in the browser, **nothing in it is trusted**: at checkout (Sprint 2) the server will re-read every price.
5. **Checkout is not built.** Signed out, you see "Sign in to check out". Signed in as a customer (who holds `order:create`), "Proceed to buy" is shown but disabled, with a note that checkout opens in Sprint 2. Staff and sellers see "Your account cannot place orders".

**Shop pages** (`/shop/:slug`, public, for example `/shop/kavya-crafts`):

1. `GET /api/shops/:slug` returns the shop: name, about, return policy, logo, banner and its approved products, featured ones first.
2. Each seller has exactly one shop (section 15).

## 14. Seller Central: inventory

Sellers sign in at `/seller/login` and land in Seller Central. The Inventory tab lists **only their own** products (`GET /api/seller/products`).

**Changing price or stock** (`PATCH /api/catalog/products/:id`):

1. The seller types a new price or stock and saves.
2. identify() confirms who they are.
3. **guard('product', 'update', ownerOfProduct):** the guard first loads the product to find its owner (`seller_id`), then asks `authorize()`. Sellers hold only `product:update_own`, so: their own product gives **GRANTED\_OWN**; anyone else's gives **403 NOT\_OWNER**, and the route code never runs.
4. **Validation:** price 0 to 1,00,00,000; stock a whole number 0 to 1,00,000. Both mistakes are reported together, and nothing is saved if either fails.
5. **One UPDATE does it all:** the new price and stock, and the status rule in the same query:
   - stock becomes **0** → status **SOLD\_OUT** (hidden from search, page still opens)
   - stock goes above 0 again → back to **APPROVED**
   - a **PENDING** product stays PENDING until an admin approves it
6. The updated product comes back, and the table refreshes.

As a second safety net, the database itself refuses negative stock or price (`CHECK (stock >= 0)`), even if our code were bypassed.

**Categories per product** (`PUT /api/seller/products/:id/categories`): same owner check. Pick 1 to 8 existing categories; the old set is **replaced in one transaction**, so a product is never left with no categories halfway.

**Featured** (`PUT /api/seller/products/:id/featured`): same owner check. Featured products show first on the shop page and in the home page's "Curated pieces".

**Not built:** sellers cannot add a new product or delete one yet. All 12 products come from the demo data.

## 15. Seller Central: My shop and image upload

Each seller has **exactly one** shop: in the database `shops.seller_id` is both the primary key and a foreign key to `users` (one-to-one).

**Saving shop details** (`PUT /api/seller/shop`):

1. The guard checks `shop:update_own` with the caller as the owner, so a seller can only ever edit their own shop.
2. **Validation:** name 2–80 characters; web address 3–60 lowercase letters, digits and dashes (e.g. `kavya-crafts`); about up to 600 characters; return policy up to 1,000.
3. **Web address taken by another shop?** **409 SLUG\_TAKEN.** (The database's `UNIQUE(slug)` backs this up.)
4. Saved with one insert-or-update, then the shop comes back.

**Uploading a logo or banner** (`POST /api/seller/shop/logo` or `/banner`):

1. The browser sends the **raw image bytes** (not JSON), with type `image/png`, `image/jpeg` or `image/webp`, and the token.
2. Same guard: `shop:update_own`, own shop only.
3. The server reads at most **2 MB**; anything bigger is refused.
4. **Magic-byte check:** we do not trust the file name or the type the browser claims. We read the file's first bytes: a real PNG starts with `89 50 4E 47`, a JPEG with `FF D8 FF`, a WebP with `RIFF…WEBP`. A text file renamed `logo.png` fails: **400**.
5. **Shop not saved yet?** **409 NO\_SHOP:** save the details first.
6. The file is saved under a name **we** choose, `shop-<sellerId>-logo-<time>.png`, never the uploaded name, so nobody can overwrite another file or use a path like `../../`.
7. Its address is stored in `shops.logo_url` (or `banner_url`) and served from `/api/uploads`, with folder listing switched off. The uploads folder is in `.gitignore`.

The shop tab also shows the seller's featured products, and a link to the public shop page.

## 16. Seller insights

The Shop insights tab calls `GET /api/seller/stats` (needs `product:create`, which sellers hold; ADMIN holds it too, but the numbers are always the caller's own products). The server works everything out from the seller's own products, so the numbers are always real.

**What the server returns:** the seller's products (id, name, stock, status, price, categories, featured), how many are in each status, the low-stock line (**15**), the stock value (price × units, added up), and how many products sit in each category.

**What the page shows:**

1. A greeting with today's date, and four headline numbers: active listings, low stock, out of stock, and stock value.
2. **Needs your attention:** each product at or below 15 units (sold out ones first, in red) with a **Restock** link, and any listing still waiting for approval.
3. **Stock per product**, with a dashed line at 15, so low ones stand out in orange.
4. **Listings by status** (active, out of stock, awaiting approval) as a ring chart.
5. **Products per category.** One product can sit in several categories, so these can add up to more than the listing count.
6. **Products sold** and **Money made**, by day, week, month or year; **Best sellers**; and **One product up close** (pick a product to see its own sales and revenue).

All the sales charts in point 6 are **drawn but empty**, labelled "No sales yet": there are no orders until checkout exists, and the server says so (`sales: { available: false }`) instead of making numbers up.

The charts are hand-drawn SVG components (`charts.jsx`), so no chart library is downloaded.

## 17. Staff workspace: warehouse stock and product approval

Staff sign in at `/staff/login` with just email and password; their team is read from their account (section 3). They land in the staff workspace (`/ops`).

**What each staff role can do today** (from the seed data):

| Role | Holds | Can do in the app today |
| --- | --- | --- |
| WAREHOUSE\_STAFF | `stock:read`, `stock:update`, `order:read`, `order:update_status` | See every product's stock and correct it |
| FINANCE | `order:read`, `payment:read`, `refund:approve`, `report:read` | Sign in; its pages wait for orders, payments and refunds (Sprint 2) |
| CEO | nothing, on purpose | Sign in; every protected request is denied by default |

FINANCE and WAREHOUSE\_STAFF also inherit `product:read` and their own profile permissions from EMPLOYEE.

**Correcting stock** (`PATCH /api/ops/stock/:id`, needs `stock:update`):

1. Warehouse staff see all products with their stock (`GET /api/ops/stock`).
2. They type a new count. Validation: a whole number from 0 to 1,00,000.
3. The same UPDATE as section 14 runs, with the price left unchanged, so the SOLD\_OUT rule applies here too.
4. **They cannot change prices:** the price route needs `product:update`, which warehouse staff do not hold, so it answers **403** (test TC-E2-04).

**Approving a product** (`PUT /api/catalog/products/:id/approve`, needs `product:approve`, admin only): a PENDING product becomes APPROVED (or SOLD\_OUT if its stock is 0). The API works and is tested, but **there is no approve button in the admin pages yet**; pending listings only show up in the dashboard's "Needs your attention".

## 18. Errors: one format on the server, three kinds in the browser

**On the server**, every error from every engine comes back in one shape:

```json
{ "error": "VALIDATION", "message": "Please fix the highlighted fields.", "details": { "price": "must be 0 or more" } }
```

1. **`HttpError`**, our own class (`extends Error`): any route writes `throw new HttpError(409, 'SLUG_TAKEN', '…')` and stops.
2. **`wrap(fn)`** wraps every async route, so an error or a failed database call is caught and passed on instead of crashing the server.
3. **The last middleware** turns everything into the shape above:
   - broken JSON → **400 BAD\_JSON**; body over 100 KB → **413 TOO\_LARGE**
   - MySQL not reachable → **503 DB\_DOWN** ("Is MySQL running in XAMPP?")
   - anything unexpected → **500 SERVER\_ERROR**. The real error is printed in the server terminal and **never** sent to the browser.
4. An unknown `/api` address → **404 NOT\_FOUND** as JSON, never an HTML page. A wrong page address in the browser shows the React "We couldn't find that page" screen.

**Status codes we use:** 400 bad input · 401 not signed in or session ended · 403 not allowed · 404 not found · 409 conflict (taken, loop, in use) · 413 too large · 429 too many attempts · 503 database down or access checks unavailable.

**In the browser**, `api.js` sorts every error into one of three kinds, so the user always knows whose problem it is:

| Kind | Example | What the user sees |
| --- | --- | --- |
| Your input | wrong password, price below 0 | a red border and message on that field |
| Your account | deactivated, locked, wrong sign-in page | a red banner saying what to do, with a link to the right page |
| Our side | server down, database down, network lost | a calm "this is not your fault" message; on localhost, a developer hint such as "start MySQL in XAMPP" |

Any 401 on a signed-in request also clears the token and shows "Your session ended".

## 19. Security layer

**Headers on every response** (one middleware near the top of `server/index.js`):

| Header | What it blocks |
| --- | --- |
| `X-Content-Type-Options: nosniff` | a text file being secretly run as a script |
| `X-Frame-Options: DENY` | our pages loaded inside an invisible frame on another site to trick clicks |
| `Referrer-Policy: same-origin` | our page addresses leaking to other sites |
| `Strict-Transport-Security` (production) | after one visit, the browser never uses plain HTTP for us again |
| `Content-Security-Policy` (production) | scripts that are not ours: even if script got into a page, the browser would refuse to run it |
| `X-Powered-By` removed | telling attackers we run Express |

**Request limits:** JSON bodies up to 100 KB; shop images up to 2 MB and checked by magic bytes; search text cut to 60 characters; lists capped at 60 products.

**Settings and secrets** (`server/config.js`):

1. Every setting comes from environment variables: a `.env` file on the laptop (listed in `.gitignore`, so it never reaches GitHub), the host's dashboard when deployed.
2. In production the server **refuses to start** if `JWT_SECRET` is missing, is the development value or is shorter than 32 characters, or if `DB_PASSWORD` is empty. A badly set-up server never goes live by accident.
3. `trust proxy` lets the server read the visitor's real IP and protocol from the host's HTTPS front door. The login IP limit depends on it.
4. `DB_SSL=true` turns on an encrypted, certificate-checked connection to a hosted MySQL.

**What else protects users:** passwords as bcrypt hashes only; `?` placeholders in every query (no SQL injection); the server re-checks everything the browser hides; httpOnly signed device cookies; deny by default; fail closed.

**Limits to admit:** no HTTPS until deployed; only sign-in is rate limited (not the whole API); the token sits in localStorage, which page scripts can read (the production CSP makes injecting a script much harder); no email verification or password reset yet.

## 20. The database

**One MySQL database** (`team3_store`) for every engine, run locally through XAMPP. Only E3's data layer (`server/engines/e3-data/`) may talk to it; every other engine calls functions like `data.users.create()` or `data.catalog.storefront()`. The connection pool keeps up to **10** connections open and reuses them.

**Tables in use (9):**

| Table | Stores | Key rules |
| --- | --- | --- |
| roles | roles and their parent | name UNIQUE; parent\_role\_id → roles (a tree) |
| permissions | resource + action pairs | UNIQUE (resource, action) |
| role\_permissions | which role has which permission | PK (role\_id, permission\_id) |
| users | accounts | email UNIQUE; bcrypt hash; token\_version; failed\_logins; locked\_until |
| audit\_log | every decision | insert-only; no FK on user\_id on purpose |
| categories | the category tree | slug UNIQUE; parent\_id → categories |
| products | the catalog | seller\_id FK; price and stock CHECK ≥ 0; status ENUM; FULLTEXT |
| product\_categories | product ↔ category links | PK (product\_id, category\_id) |
| shops | one shop per seller | seller\_id is PK and FK; slug UNIQUE |

**Created for Sprint 2, not used by any code yet (9):** product\_images, stock (history of stock changes), product\_availability (stock held during checkout), orders, order\_items, order\_status\_history, transactions, refunds, invoices. These exist only once you apply the new `schema.sql`.

**Rules the database enforces itself**, even if our code had a bug: primary keys, UNIQUE (email, slugs), foreign keys (with CASCADE or SET NULL on delete), CHECK (price and stock 0 or more), ENUM statuses, and DECIMAL for money (no rounding errors).

**Relationships:** many-to-many through link tables (roles ↔ permissions, products ↔ categories); one-to-one (seller ↔ shop); trees through a column pointing to the same table (roles, categories).

**Transactions** (all or nothing): granting and revoking a role's permissions, and replacing a product's categories. Any error rolls everything back (test TC-E3-04).

**Safe queries:** every value goes through `?` placeholders, sent separately from the SQL, so typed text never becomes SQL. Product lists bring each product's category names in the same query with `GROUP_CONCAT`, and the shop name with a `LEFT JOIN`, instead of one extra query per product.

## 21. Tests, and what is not built yet

**Tests:** `npm run test:all` runs **50** automated tests against the real server and database (the API must be running). All pass as of 23 Nov 2026.

| Group | What it proves |
| --- | --- |
| E1 sign-in (FR-02) | wrong password and unknown email give the same message; wrong page refused; staff sign in with no role sent; customers, sellers and admins refused on the staff page; deactivated accounts refused |
| E1 access | register always makes a CUSTOMER; inherited permissions; deny by default; ownership; role changes and logout apply at once; lockout, with the known device still getting in; every decision audited; typo search |
| E2 catalog | only APPROVED shown; stock 0 → SOLD\_OUT and back; bad price and stock refused with both messages; warehouse can fix stock but not price |
| E3 database | CHECK refuses negative stock; UNIQUE email; foreign key refuses a missing seller; transaction rolls back; SQL injection text is harmless |
| E4 web | broken JSON → 400; unknown route → 404 JSON; security headers present; body over 100 KB refused |
| BAGUETTE features | several categories per product; parent filter includes children; min above max price refused; category loop and in-use delete refused; shop page; taken web address; fake image refused; seller insights; admin overview is admin-only |

The admin **Self-test** page also runs 18 live checks from the browser.

**Not built yet (say so plainly if asked):**

- **Checkout, orders, payments, refunds, invoices** (the tables exist, the code does not). So all sales charts show "No sales yet".
- **Stock locking** for two buyers racing for the last item (designed: lock rows in product-id order).
- **Sellers adding or deleting products**, and an **approve button** for admins (the approve API exists).
- **E2's own OOP classes** (Product, Category, Shop, Order and so on). Today the rules are written as functions.
- **Deployment / HTTPS**, whole-API rate limiting, email verification, password reset, a lock on two admins moving roles at the same instant.
- Who may create categories was never decided by the team; today only admins can.
