-- 005: junior -> senior role tree (associates), officer teams, promotions, refund limit + escalation,
--      customer support tickets (refund / exchange), real seller -> warehouse stock intake.
-- Idempotent (IF NOT EXISTS / INSERT IGNORE / UPDATE ... WHERE), so db:reset can run it after schema.sql + seed.sql.
-- Needs MariaDB (XAMPP) for ADD COLUMN / FOREIGN KEY ... IF NOT EXISTS.

/* ---------- roles: a child inherits everything from its parent, so each SENIOR role sits below its JUNIOR role ---------- */
INSERT IGNORE INTO roles (name, description, parent_role_id, staff_login)
SELECT 'FINANCE_ASSOCIATE', 'Finance associate: sees orders and payments, approves refunds up to the associate limit', r.id, 1 FROM roles r WHERE r.name = 'EMPLOYEE';
INSERT IGNORE INTO roles (name, description, parent_role_id, staff_login)
SELECT 'WAREHOUSE_ASSOCIATE', 'Warehouse associate: picks, packs and ships orders, sees stock', r.id, 1 FROM roles r WHERE r.name = 'EMPLOYEE';
INSERT IGNORE INTO roles (name, description, parent_role_id, staff_login)
SELECT 'CUSTOMER_SUPPORT', 'Customer support: answers tickets and resolves them with a refund request, an exchange or an explanation', r.id, 1 FROM roles r WHERE r.name = 'EMPLOYEE';

UPDATE roles f JOIN roles a ON a.name = 'FINANCE_ASSOCIATE'
   SET f.parent_role_id = a.id, f.description = 'Finance officer: everything an associate can do, plus refunds of any amount, reports and a team'
 WHERE f.name = 'FINANCE';
UPDATE roles w JOIN roles a ON a.name = 'WAREHOUSE_ASSOCIATE'
   SET w.parent_role_id = a.id, w.description = 'Warehouse manager: everything an associate can do, plus stock corrections, seller intake and a team'
 WHERE w.name = 'WAREHOUSE_STAFF';

/* ---------- permissions (new ones only) ---------- */
INSERT IGNORE INTO permissions (resource, action, description) VALUES
  ('refund', 'approve_any', 'Approve refunds of any amount (above the associate limit)'),
  ('team', 'manage', 'Add or remove associates in your own team'),
  ('ticket', 'create_own', 'Open a support ticket on your own order'),
  ('ticket', 'read_own', 'See your own support tickets'),
  ('ticket', 'read', 'See every support ticket'),
  ('ticket', 'resolve', 'Reply to tickets and resolve them (refund request, exchange, no action)');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON
     (r.name = 'FINANCE_ASSOCIATE'   AND CONCAT(p.resource, ':', p.action) IN ('order:read', 'payment:read', 'refund:approve'))
  OR (r.name = 'FINANCE'             AND CONCAT(p.resource, ':', p.action) IN ('refund:approve_any', 'report:read', 'team:manage'))
  OR (r.name = 'WAREHOUSE_ASSOCIATE' AND CONCAT(p.resource, ':', p.action) IN ('order:read', 'order:update_status', 'stock:read'))
  OR (r.name = 'WAREHOUSE_STAFF'     AND CONCAT(p.resource, ':', p.action) IN ('stock:update', 'team:manage'))
  OR (r.name = 'CUSTOMER_SUPPORT'    AND CONCAT(p.resource, ':', p.action) IN ('order:read', 'ticket:read', 'ticket:resolve'))
  OR (r.name = 'CUSTOMER'            AND CONCAT(p.resource, ':', p.action) IN ('ticket:create_own', 'ticket:read_own'))
  OR (r.name = 'ADMIN'               AND CONCAT(p.resource, ':', p.action) IN ('refund:approve_any', 'ticket:read'));

-- Officers/managers now inherit these from their associate role, so drop the duplicate direct grants (effective rights unchanged).
DELETE rp FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
 WHERE (r.name = 'FINANCE'         AND CONCAT(p.resource, ':', p.action) IN ('order:read', 'payment:read', 'refund:approve'))
    OR (r.name = 'WAREHOUSE_STAFF' AND CONCAT(p.resource, ':', p.action) IN ('order:read', 'order:update_status', 'stock:read'));

/* ---------- teams: an associate belongs to at most one officer (self-relation on users) ---------- */
ALTER TABLE users ADD COLUMN IF NOT EXISTS manager_id INT NULL;
ALTER TABLE users ADD CONSTRAINT fk_user_manager FOREIGN KEY IF NOT EXISTS (manager_id) REFERENCES users(id) ON DELETE SET NULL;

/* ---------- promotions go through the HR -> Admin queue ---------- */
ALTER TABLE account_requests MODIFY COLUMN type ENUM('CREATE','DEACTIVATE','DELETE','PROMOTE') NOT NULL;

/* ---------- refunds: who raised it (support) and escalation above the associate limit ---------- */
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS raised_by    INT NULL;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS escalated_to INT NULL;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS escalated_by INT NULL;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS escalated_at DATETIME NULL;
ALTER TABLE refunds ADD CONSTRAINT fk_ref_raised       FOREIGN KEY IF NOT EXISTS (raised_by)    REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE refunds ADD CONSTRAINT fk_ref_escalated_to FOREIGN KEY IF NOT EXISTS (escalated_to) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE refunds ADD CONSTRAINT fk_ref_escalated_by FOREIGN KEY IF NOT EXISTS (escalated_by) REFERENCES users(id) ON DELETE SET NULL;

/* ---------- customer support tickets ---------- */
CREATE TABLE IF NOT EXISTS support_tickets (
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

CREATE TABLE IF NOT EXISTS ticket_messages (
  id          BIGINT PRIMARY KEY AUTO_INCREMENT,
  ticket_id   INT NOT NULL,
  author_id   INT NULL,
  author_role VARCHAR(40) NOT NULL,                    -- snapshot: CUSTOMER, CUSTOMER_SUPPORT, ...
  body        VARCHAR(1000) NOT NULL,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_tmsg_ticket (ticket_id, id),
  CONSTRAINT fk_tmsg_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_tmsg_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
);

/* ---------- seller -> warehouse stock intake (replaces the in-memory list) ---------- */
CREATE TABLE IF NOT EXISTS stock_receipts (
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

INSERT IGNORE INTO stock_receipts (id, product_id, seller_id, expected_qty, received_qty, status, batch_number, carrier, tracking_number, bay_location, notes, declared_by, dispatch_date, received_at) VALUES
  (1, 1, 3, 40, NULL, 'PENDING_INSPECTION', 'LOT-KC-9921', 'Delhivery Supply Chain', 'DEL-9921441', 'Bay B-04', 'Inbound truck at dock 3. Awaiting physical count.', 3, NOW() - INTERVAL 1 DAY, NULL),
  (2, 3, 4, 25, NULL, 'PENDING_INSPECTION', 'LOT-NG-4081', 'BlueDart Freight', 'BD-8812399', 'Bay A-12', '2 cartons, tamper-evident tape intact.', 4, NOW() - INTERVAL 18 HOUR, NULL),
  (3, 2, 3, 10, NULL, 'PENDING_INSPECTION', 'LOT-KC-7729', 'Ecom Express', 'EE-1299381', 'Bay C-02', 'High-value audio gear. Serial scan needed.', 3, NOW() - INTERVAL 6 HOUR, NULL),
  (4, 4, 4, 5, 5, 'RECEIVED', 'LOT-NG-1102', 'DTDC Cargo', 'DT-5510293', 'Bay D-08', 'Verified and shelved.', 4, NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 36 HOUR);

/* ---------- demo accounts for the new roles (password Password@123) ---------- */
INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active, manager_id)
SELECT 'Anil Finance Associate', 'finance.associate@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1,
       (SELECT id FROM users WHERE email = 'finance@team3.test')
  FROM roles r WHERE r.name = 'FINANCE_ASSOCIATE';
INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active, manager_id)
SELECT 'Sana Warehouse Associate', 'warehouse.associate@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1,
       (SELECT id FROM users WHERE email = 'warehouse@team3.test')
  FROM roles r WHERE r.name = 'WAREHOUSE_ASSOCIATE';
INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active)
SELECT 'Isha Support', 'support@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1
  FROM roles r WHERE r.name = 'CUSTOMER_SUPPORT';
INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active)
SELECT 'Dev Warehouse Associate', 'warehouse.associate2@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1
  FROM roles r WHERE r.name = 'WAREHOUSE_ASSOCIATE';
