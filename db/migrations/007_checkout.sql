-- 007: checkout. Saved addresses, one order per checkout click (idempotency key), and unpaid orders that expire.
-- Idempotent, so db:reset can run it after schema.sql + seed.sql.

/* ---------- orders: idempotent creation + payment deadline ---------- */
ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_key CHAR(36) NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS expires_at DATETIME NULL;   -- PENDING_PAYMENT orders are cancelled after this
ALTER TABLE orders ADD UNIQUE KEY IF NOT EXISTS uq_order_idem (customer_id, idempotency_key);
ALTER TABLE orders ADD KEY IF NOT EXISTS ix_order_expiry (status, expires_at);

/* ---------- address book ---------- */
CREATE TABLE IF NOT EXISTS addresses (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  user_id     INT NOT NULL,
  label       VARCHAR(30)  NOT NULL,                   -- Home, Work, ...
  name        VARCHAR(80)  NOT NULL,                   -- who receives the parcel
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

INSERT IGNORE INTO permissions (resource, action, description) VALUES
  ('address', 'read_own', 'See your own saved addresses'),
  ('address', 'update_own', 'Add, edit and delete your own saved addresses');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON
  r.name = 'CUSTOMER' AND CONCAT(p.resource, ':', p.action) IN ('address:read_own', 'address:update_own');

-- Demo customer gets one saved address (Indiranagar, inside our delivery zones).
INSERT INTO addresses (user_id, label, name, phone, line1, line2, city, state, pincode, is_default)
SELECT u.id, 'Home', 'Arjun Mehta', '9876543210', 'Flat 402, Royal Palms, 12th Main', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 1
  FROM users u WHERE u.email = 'customer@team3.test'
   AND NOT EXISTS (SELECT 1 FROM addresses a WHERE a.user_id = u.id);
