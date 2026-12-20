-- Team 3 Store · schema (MySQL 8 / MariaDB 10.4+ via XAMPP)
-- E3 owns these tables. E1 (authorization) reads roles/permissions and writes audit_log.
-- Run with: npm run db:reset   (drops and recreates everything, then loads seed.sql)

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS password_resets, product_review_votes, product_reviews, addresses, delivery_stops, delivery_runs, delivery_zones, ticket_messages, support_tickets, stock_receipts, account_requests, candidates, schema_migrations, invoices, refunds, transactions, order_status_history, order_items, orders,
  product_availability, stock, product_images,
  audit_log, product_categories, shops, products, categories, role_permissions, users, permissions, roles;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE schema_migrations (
  id         INT PRIMARY KEY AUTO_INCREMENT,
  filename   VARCHAR(255) NOT NULL UNIQUE,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Role tree: parent_role_id points UP. A child inherits every permission of its ancestors.
CREATE TABLE roles (
  id             INT PRIMARY KEY AUTO_INCREMENT,
  name           VARCHAR(40)  NOT NULL UNIQUE,
  description    VARCHAR(160) NOT NULL DEFAULT '',
  parent_role_id INT NULL,
  staff_login    TINYINT(1)   NOT NULL DEFAULT 0,   -- 1 = can be picked on a staff sign-in page
  CONSTRAINT fk_role_parent FOREIGN KEY (parent_role_id) REFERENCES roles(id) ON DELETE SET NULL
);

-- "resource:action". An action ending in _own is limited to rows the user owns (FR-10).
CREATE TABLE permissions (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  resource    VARCHAR(40)  NOT NULL,
  action      VARCHAR(40)  NOT NULL,
  description VARCHAR(160) NOT NULL DEFAULT '',
  UNIQUE KEY uq_perm (resource, action)
);

CREATE TABLE role_permissions (
  role_id       INT NOT NULL,
  permission_id INT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

CREATE TABLE users (
  id             INT PRIMARY KEY AUTO_INCREMENT,
  name           VARCHAR(80)  NOT NULL,
  email          VARCHAR(120) NOT NULL UNIQUE,
  password_hash  CHAR(60)     NOT NULL,              -- bcrypt, cost factor 10
  role_id        INT          NOT NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  token_version  INT          NOT NULL DEFAULT 0,    -- bumped on logout / password change / deactivate: old JWTs stop working
  failed_logins  INT          NOT NULL DEFAULT 0,
  locked_until   DATETIME     NULL,                  -- 5 wrong passwords = locked for 15 minutes
  must_change_password TINYINT(1) NOT NULL DEFAULT 0, -- 1 = password was set by an admin; must be changed before anything else
  manager_id     INT          NULL,                  -- team: the officer/manager this associate reports to (self-relation)
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_role FOREIGN KEY (role_id) REFERENCES roles(id),
  CONSTRAINT fk_user_manager FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE password_resets (
  id         INT PRIMARY KEY AUTO_INCREMENT,
  user_id    INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pr_user (user_id),
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Insert-only. Every ALLOW and DENY decision lands here (FR-11).
CREATE TABLE audit_log (
  id         BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id    INT NULL,
  email      VARCHAR(120) NULL,
  resource   VARCHAR(40) NOT NULL,
  action     VARCHAR(40) NOT NULL,
  owner_id   INT NULL,
  decision   ENUM('ALLOW','DENY') NOT NULL,
  reason     VARCHAR(40) NOT NULL,
  ip         VARCHAR(45) NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_audit_user (user_id, id),
  KEY ix_audit_decision (decision, id)
);

-- Minimal catalog so the storefront has real rows to show. E2 will own the full catalog logic.
CREATE TABLE categories (
  id        INT PRIMARY KEY AUTO_INCREMENT,
  slug      VARCHAR(40) NOT NULL UNIQUE,
  name      VARCHAR(60) NOT NULL,
  parent_id INT NULL,                                -- category tree (Dairy -> Milk); NULL = top level
  UNIQUE KEY uq_category_name (name),
  CONSTRAINT fk_cat_parent FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
);

CREATE TABLE products (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  seller_id   INT NOT NULL,                          -- owner, used by FR-10 ownership checks
  name        VARCHAR(120) NOT NULL,
  description VARCHAR(400) NOT NULL DEFAULT '',
  details     TEXT NULL,                             -- json product details
  price       DECIMAL(10,2) NOT NULL CHECK (price >= 0),
  mrp         DECIMAL(10,2) NOT NULL CHECK (mrp >= 0),
  rating      DECIMAL(2,1)  NOT NULL DEFAULT 4.0,
  reviews     INT           NOT NULL DEFAULT 0,
  stock       INT           NOT NULL DEFAULT 0 CHECK (stock >= 0),
  image       VARCHAR(40)   NOT NULL,                -- short image key (fallback illustration)
  image_url   VARCHAR(255)  NULL,                    -- product photo, e.g. /img/products/woofer.png
  featured    TINYINT(1)    NOT NULL DEFAULT 0,      -- shown first on the seller's shop page
  status      ENUM('PENDING','APPROVED','SOLD_OUT') NOT NULL DEFAULT 'APPROVED',
  listing_status     ENUM('PENDING_WAREHOUSE','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING_WAREHOUSE',
  verified_stock_qty INT UNSIGNED NULL,
  reviewed_by        INT NULL,
  reviewed_at        TIMESTAMP(3) NULL,
  rejection_reason   VARCHAR(255) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prod_seller FOREIGN KEY (seller_id) REFERENCES users(id),
  CONSTRAINT fk_prod_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_prod_stock_status CHECK (NOT (stock = 0 AND status = 'APPROVED')),
  FULLTEXT KEY ft_products (name, description)
);

-- A product can sit in several categories (a phone case: Electronics > Mobile accessories AND Audio).
CREATE TABLE product_categories (
  product_id  INT NOT NULL,
  category_id INT NOT NULL,
  PRIMARY KEY (product_id, category_id),
  KEY ix_pc_category (category_id),
  CONSTRAINT fk_pc_product  FOREIGN KEY (product_id)  REFERENCES products(id)   ON DELETE CASCADE,
  CONSTRAINT fk_pc_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

-- One shop page per seller (1 : 1 with users).
-- Seller approval: a new shop starts PENDING (fail closed). Until an admin approves it, the shop and its
-- products are hidden from customers and the seller cannot change products. REJECTED shops may reapply
-- after a cooldown (SHOP_REAPPLY_DAYS, default 7) counted from reviewed_at.
CREATE TABLE shops (
  seller_id     INT PRIMARY KEY,
  slug          VARCHAR(60)   NOT NULL UNIQUE,
  name          VARCHAR(80)   NOT NULL,
  about         VARCHAR(600)  NOT NULL DEFAULT '',
  return_policy VARCHAR(1000) NOT NULL DEFAULT '',
  logo_url      VARCHAR(255)  NULL,
  banner_url    VARCHAR(255)  NULL,
  status        ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  review_note   VARCHAR(300)  NOT NULL DEFAULT '',     -- the admin's reason when rejecting
  reviewed_by   INT NULL,                              -- the admin who approved or rejected
  reviewed_at   DATETIME NULL,
  applied_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- first application, or the latest reapply
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_shop_status (status, applied_at),
  CONSTRAINT fk_shop_seller   FOREIGN KEY (seller_id)   REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_shop_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);


-- =====================================================================================
-- NOT IMPLEMENTED YET: tables for checkout, orders, payments and refunds (Sprint 2).
-- Created now so the whole design lives in one database. No code uses them and no seed rows are added.
-- =====================================================================================

-- Extra photos per product (products.image_url stays the main photo).
CREATE TABLE product_images (
  id         INT PRIMARY KEY AUTO_INCREMENT,
  product_id INT NOT NULL,
  url        VARCHAR(255) NOT NULL,
  alt_text   VARCHAR(160) NOT NULL DEFAULT '',
  position   INT NOT NULL DEFAULT 0,                 -- display order, 0 = first
  CONSTRAINT fk_pimg_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  KEY ix_pimg_product (product_id, position)
);

-- Stock history: every change to products.stock, and why. products.stock stays the current number.
CREATE TABLE stock (
  id         BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id INT NOT NULL,
  change_qty INT NOT NULL,                           -- +10 restock, -2 sale, ...
  reason     ENUM('RESTOCK','SALE','RESERVE','RELEASE','CORRECTION','REFUND') NOT NULL,
  order_id   INT NULL,                               -- set when the change comes from an order
  actor_id   INT NULL,                               -- who made the change (seller, warehouse, system = NULL)
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_stock_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  KEY ix_stock_product (product_id, id)
);

-- Stock held for a checkout in progress (expires if payment does not finish in time).
CREATE TABLE product_availability (
  id         BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id INT NOT NULL,
  order_id   INT NOT NULL,
  quantity   INT NOT NULL CHECK (quantity > 0),
  status     ENUM('HELD','CONFIRMED','RELEASED') NOT NULL DEFAULT 'HELD',
  expires_at DATETIME NOT NULL,                      -- e.g. 10 minutes after the hold is made
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_avail_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  KEY ix_avail_expiry (status, expires_at)           -- lets the clean-up job find expired holds fast
);

CREATE TABLE orders (
  id               INT PRIMARY KEY AUTO_INCREMENT,
  customer_id      INT NOT NULL,
  status           ENUM('PENDING_PAYMENT','PAID','PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','CANCELLED') NOT NULL DEFAULT 'PENDING_PAYMENT',
  subtotal         DECIMAL(12,2) NOT NULL CHECK (subtotal >= 0),
  shipping_fee     DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  total            DECIMAL(12,2) NOT NULL CHECK (total >= 0),
  shipping_name    VARCHAR(80)  NOT NULL,
  shipping_address VARCHAR(400) NOT NULL,
  shipping_pincode CHAR(6)      NOT NULL,
  shipping_phone   VARCHAR(15)  NOT NULL,
  idempotency_key  CHAR(36)     NULL,                -- one order per checkout click, even if "Place order" is sent twice
  expires_at       DATETIME     NULL,                -- PENDING_PAYMENT orders are cancelled (stock back) after this
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_customer FOREIGN KEY (customer_id) REFERENCES users(id),
  UNIQUE KEY uq_order_idem (customer_id, idempotency_key),
  KEY ix_order_customer (customer_id, id),
  KEY ix_order_status (status, id),
  KEY ix_order_expiry (status, expires_at)
);

-- One row per product in an order. Name and price are copied at checkout, so later edits never change old orders.
CREATE TABLE order_items (
  order_id   INT NOT NULL,
  product_id INT NOT NULL,
  seller_id  INT NOT NULL,                           -- lets each seller see only their part of an order
  name       VARCHAR(120)  NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity   INT NOT NULL CHECK (quantity > 0),
  line_total DECIMAL(12,2) NOT NULL CHECK (line_total >= 0),
  PRIMARY KEY (order_id, product_id),
  CONSTRAINT fk_oi_order   FOREIGN KEY (order_id)   REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_oi_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_oi_seller  FOREIGN KEY (seller_id)  REFERENCES users(id),
  KEY ix_oi_seller (seller_id)
);

-- Every status change of an order: who, from what, to what, when (insert-only, like audit_log).
CREATE TABLE order_status_history (
  id          BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id    INT NOT NULL,
  from_status VARCHAR(20) NULL,                      -- NULL for the first row (order created)
  to_status   VARCHAR(20) NOT NULL,
  changed_by  INT NULL,                              -- NULL = the system (e.g. hold expired)
  note        VARCHAR(200) NOT NULL DEFAULT '',
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_osh_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  KEY ix_osh_order (order_id, id)
);

-- Payments through the internal mock payment simulator (no real money).
CREATE TABLE transactions (
  id              BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id        INT NOT NULL,
  amount          DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  method          ENUM('UPI','CARD','NETBANKING') NOT NULL,
  status          ENUM('PENDING','SUCCESS','FAILED') NOT NULL DEFAULT 'PENDING',
  idempotency_key CHAR(36) NOT NULL UNIQUE,          -- the same payment request sent twice is charged once
  provider_ref    VARCHAR(64) NULL,                  -- reference returned by the simulator
  failure_reason  VARCHAR(200) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tx_order FOREIGN KEY (order_id) REFERENCES orders(id),
  KEY ix_tx_order (order_id)
);

-- HR: Job applicant pipeline (E2 Candidate state machine).
CREATE TABLE candidates (
  id               INT PRIMARY KEY AUTO_INCREMENT,
  name             VARCHAR(100) NOT NULL,
  email            VARCHAR(120) NOT NULL,
  phone            VARCHAR(20)  NOT NULL DEFAULT '',
  role_applied     VARCHAR(80)  NOT NULL,
  experience_years DECIMAL(4,1) NOT NULL DEFAULT 0,
  resume_note      VARCHAR(500) NOT NULL DEFAULT '',
  status           ENUM('APPLIED','SHORTLISTED','INTERVIEWED','OFFERED','REJECTED') NOT NULL DEFAULT 'APPLIED',
  reviewed_by      INT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cand_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  KEY ix_cand_status (status, id)
);

-- HR -> Admin account requests (maker-checker). HR asks; only Admin approves. Nothing happens to an account
-- until approval. Snapshots (name, email) keep the record readable after the account is deleted, and every
-- user FK is SET NULL so deleting an account never deletes the history. audit_log is untouched by deletes.
CREATE TABLE account_requests (
  id               INT PRIMARY KEY AUTO_INCREMENT,
  type             ENUM('CREATE','DEACTIVATE','DELETE','PROMOTE') NOT NULL,
  status           ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  requested_by     INT NULL,                             -- the HR user
  target_user_id   INT NULL,                             -- DEACTIVATE / DELETE: the account
  candidate_id     INT NULL,                             -- CREATE: optional, the hired applicant
  name             VARCHAR(80)  NOT NULL DEFAULT '',      -- CREATE: new account; others: snapshot of the target
  email            VARCHAR(120) NOT NULL DEFAULT '',
  role_id          INT NULL,                             -- CREATE: role to give (never ADMIN or CEO)
  reason           VARCHAR(300) NOT NULL,
  decided_by       INT NULL,                             -- the Admin
  decided_at       DATETIME NULL,
  decision_note    VARCHAR(300) NOT NULL DEFAULT '',
  created_user_id  INT NULL,                             -- CREATE: the account made on approval
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_acr_status (status, id),
  CONSTRAINT fk_acr_requested_by FOREIGN KEY (requested_by)    REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_target       FOREIGN KEY (target_user_id)  REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_candidate    FOREIGN KEY (candidate_id)    REFERENCES candidates(id) ON DELETE SET NULL,
  CONSTRAINT fk_acr_role         FOREIGN KEY (role_id)         REFERENCES roles(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_decided_by   FOREIGN KEY (decided_by)      REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_created_user FOREIGN KEY (created_user_id) REFERENCES users(id)      ON DELETE SET NULL
);

-- Customer cancels -> Finance approves or rejects -> money goes back through the simulator.
CREATE TABLE refunds (
  id             INT PRIMARY KEY AUTO_INCREMENT,
  order_id       INT NOT NULL,
  transaction_id BIGINT NOT NULL,                    -- the payment being refunded
  amount         DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  reason         VARCHAR(300) NOT NULL DEFAULT '',
  status         ENUM('REQUESTED','APPROVED','REJECTED','PAID') NOT NULL DEFAULT 'REQUESTED',
  requested_by   INT NOT NULL,                       -- the customer
  decided_by     INT NULL,                           -- the Finance user who approved or rejected
  decided_at     DATETIME NULL,
  raised_by      INT NULL,                           -- the support agent who raised it from a ticket (NULL = the customer)
  escalated_to   INT NULL,                           -- above the associate limit: the associate's own officer
  escalated_by   INT NULL,
  escalated_at   DATETIME NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ref_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_ref_tx    FOREIGN KEY (transaction_id) REFERENCES transactions(id),
  CONSTRAINT fk_ref_req   FOREIGN KEY (requested_by) REFERENCES users(id),
  CONSTRAINT fk_ref_dec   FOREIGN KEY (decided_by) REFERENCES users(id),
  CONSTRAINT fk_ref_raised       FOREIGN KEY (raised_by)    REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_ref_escalated_to FOREIGN KEY (escalated_to) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_ref_escalated_by FOREIGN KEY (escalated_by) REFERENCES users(id) ON DELETE SET NULL,
  KEY ix_ref_status (status, id)
);

-- Customer support: a customer opens a ticket on an order; support replies and resolves it with a refund request
-- (Finance still approves the money), a free replacement order (exchange) or no action with an explanation.
CREATE TABLE support_tickets (
  id                INT PRIMARY KEY AUTO_INCREMENT,
  order_id          INT NOT NULL,
  customer_id       INT NOT NULL,
  category          ENUM('DAMAGED','WRONG_ITEM','MISSING_ITEM','NOT_DELIVERED','QUALITY','OTHER') NOT NULL,
  subject           VARCHAR(120) NOT NULL,
  status            ENUM('OPEN','RESOLVED') NOT NULL DEFAULT 'OPEN',
  resolution        ENUM('REFUND','EXCHANGE','NO_ACTION') NULL,
  resolution_note   VARCHAR(500) NOT NULL DEFAULT '',
  resolved_by       INT NULL,
  resolved_at       DATETIME NULL,
  refund_id         INT NULL,
  exchange_order_id INT NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_ticket_status (status, id),
  KEY ix_ticket_customer (customer_id, id),
  CONSTRAINT fk_ticket_order    FOREIGN KEY (order_id)          REFERENCES orders(id),
  CONSTRAINT fk_ticket_customer FOREIGN KEY (customer_id)       REFERENCES users(id),
  CONSTRAINT fk_ticket_resolver FOREIGN KEY (resolved_by)       REFERENCES users(id)  ON DELETE SET NULL,
  CONSTRAINT fk_ticket_refund   FOREIGN KEY (refund_id)         REFERENCES refunds(id) ON DELETE SET NULL,
  CONSTRAINT fk_ticket_exchange FOREIGN KEY (exchange_order_id) REFERENCES orders(id)  ON DELETE SET NULL
);

CREATE TABLE ticket_messages (
  id          BIGINT PRIMARY KEY AUTO_INCREMENT,
  ticket_id   INT NOT NULL,
  author_id   INT NULL,
  author_role VARCHAR(40) NOT NULL,
  body        VARCHAR(1000) NOT NULL,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_tmsg_ticket (ticket_id, id),
  CONSTRAINT fk_tmsg_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_tmsg_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Seller -> warehouse intake: the seller (or warehouse) declares a shipment; warehouse staff count it on arrival.
-- products.stock goes up only when it is RECEIVED, in the same transaction, with a row in `stock` (RESTOCK).
CREATE TABLE stock_receipts (
  id              INT PRIMARY KEY AUTO_INCREMENT,
  product_id      INT NOT NULL,
  seller_id       INT NOT NULL,
  expected_qty    INT NOT NULL CHECK (expected_qty > 0),
  received_qty    INT NULL CHECK (received_qty >= 0),
  status          ENUM('PENDING_INSPECTION','RECEIVED','REJECTED') NOT NULL DEFAULT 'PENDING_INSPECTION',
  batch_number    VARCHAR(40)  NOT NULL DEFAULT '',
  carrier         VARCHAR(80)  NOT NULL DEFAULT '',
  tracking_number VARCHAR(60)  NOT NULL DEFAULT '',
  bay_location    VARCHAR(40)  NOT NULL DEFAULT '',
  notes           VARCHAR(500) NOT NULL DEFAULT '',
  declared_by     INT NULL,
  received_by     INT NULL,
  dispatch_date   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  received_at     DATETIME NULL,
  KEY ix_receipt_status (status, id),
  CONSTRAINT fk_receipt_product  FOREIGN KEY (product_id)  REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_receipt_seller   FOREIGN KEY (seller_id)   REFERENCES users(id),
  CONSTRAINT fk_receipt_declared FOREIGN KEY (declared_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_receipt_received FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE SET NULL
);

-- One invoice per paid order. Amounts are copied so the invoice never changes later.
CREATE TABLE invoices (
  id             INT PRIMARY KEY AUTO_INCREMENT,
  order_id       INT NOT NULL UNIQUE,
  invoice_number VARCHAR(20) NOT NULL UNIQUE,        -- e.g. INV-2026-000123
  subtotal       DECIMAL(12,2) NOT NULL,
  tax            DECIMAL(12,2) NOT NULL DEFAULT 0,
  total          DECIMAL(12,2) NOT NULL,
  issued_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_order FOREIGN KEY (order_id) REFERENCES orders(id)
);

-- Own-fleet delivery (migration 006). Our drivers deliver to pincodes in delivery_zones (warehouse city);
-- other pincodes go by courier (SHIPPED). Sample zones and demo drivers are inserted by the migration.
CREATE TABLE delivery_zones (
  pincode   CHAR(6)      PRIMARY KEY,
  area      VARCHAR(80)  NOT NULL,
  city      VARCHAR(60)  NOT NULL,
  latitude  DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL
);

CREATE TABLE delivery_runs (
  id           INT PRIMARY KEY AUTO_INCREMENT,
  driver_id    INT NOT NULL,
  status       ENUM('PLANNED','ON_ROUTE','DONE') NOT NULL DEFAULT 'PLANNED',
  pickup_at    DATETIME NOT NULL,
  total_km     DECIMAL(7,2) NOT NULL DEFAULT 0,
  naive_km     DECIMAL(7,2) NOT NULL DEFAULT 0,
  created_by   INT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at   DATETIME NULL,
  finished_at  DATETIME NULL,
  KEY ix_run_driver (driver_id, status),
  KEY ix_run_status (status, id),
  CONSTRAINT fk_run_driver  FOREIGN KEY (driver_id)  REFERENCES users(id),
  CONSTRAINT fk_run_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE delivery_stops (
  run_id      INT NOT NULL,
  order_id    INT NOT NULL,
  stop_no     INT NOT NULL,
  status      ENUM('PENDING','DELIVERED','FAILED') NOT NULL DEFAULT 'PENDING',
  note        VARCHAR(200) NOT NULL DEFAULT '',
  finished_at DATETIME NULL,
  PRIMARY KEY (run_id, order_id),
  UNIQUE KEY uq_stop_no (run_id, stop_no),
  KEY ix_stop_order (order_id),
  CONSTRAINT fk_stop_run   FOREIGN KEY (run_id)   REFERENCES delivery_runs(id) ON DELETE CASCADE,
  CONSTRAINT fk_stop_order FOREIGN KEY (order_id) REFERENCES orders(id)
);

-- Saved delivery addresses (migration 007). Orders still COPY the address into their shipping_* columns, so editing
-- or deleting a saved address never changes where a past order was sent. One default per customer (set in code).
CREATE TABLE addresses (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  user_id     INT NOT NULL,
  label       VARCHAR(30)  NOT NULL,
  name        VARCHAR(80)  NOT NULL,
  phone       VARCHAR(15)  NOT NULL,
  line1       VARCHAR(200) NOT NULL,
  line2       VARCHAR(200) NOT NULL DEFAULT '',
  city        VARCHAR(60)  NOT NULL,
  state       VARCHAR(60)  NOT NULL,
  pincode     CHAR(6)      NOT NULL,
  is_default  TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_addr_user (user_id, id),
  CONSTRAINT fk_addr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Customer Reviews & Ratings (migration 009).
CREATE TABLE product_reviews (
  id            INT PRIMARY KEY AUTO_INCREMENT,
  product_id    INT NOT NULL,
  user_id       INT NOT NULL,
  rating        TINYINT UNSIGNED NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title         VARCHAR(120) NOT NULL DEFAULT '',
  comment       TEXT NOT NULL,
  helpful_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_product_review_user (product_id, user_id),
  KEY ix_review_product (product_id, rating, id),
  CONSTRAINT fk_pr_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_pr_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE
);

CREATE TABLE product_review_votes (
  review_id  INT NOT NULL,
  user_id    INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (review_id, user_id),
  CONSTRAINT fk_prv_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_prv_user   FOREIGN KEY (user_id)   REFERENCES users(id)           ON DELETE CASCADE
);
