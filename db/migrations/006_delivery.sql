-- 006: own-fleet delivery. Our drivers deliver within the warehouse city (pincodes in delivery_zones);
-- orders to other pincodes keep using the courier "Dispatch" (SHIPPED) flow.
-- Flow: PACKED -> (manager plans a run) -> driver starts run -> OUT_FOR_DELIVERY -> DELIVERED, or FAILED -> back to PACKED.
-- Idempotent, so db:reset can run it after schema.sql + seed.sql.

ALTER TABLE orders MODIFY COLUMN status
  ENUM('PENDING_PAYMENT','PAID','PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','CANCELLED') NOT NULL DEFAULT 'PENDING_PAYMENT';

/* ---------- role + permissions ---------- */
INSERT IGNORE INTO roles (name, description, parent_role_id, staff_login)
SELECT 'DELIVERY_DRIVER', 'Delivery driver: sees their own runs, picks up at the warehouse, marks stops delivered or failed', r.id, 1
  FROM roles r WHERE r.name = 'EMPLOYEE';

INSERT IGNORE INTO permissions (resource, action, description) VALUES
  ('delivery', 'read', 'See every delivery run'),
  ('delivery', 'assign', 'Plan delivery runs and assign them to drivers'),
  ('delivery', 'read_own', 'See your own delivery runs'),
  ('delivery', 'update_own', 'Start your own run and mark its stops delivered or failed');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON
     (r.name IN ('WAREHOUSE_STAFF', 'ADMIN') AND CONCAT(p.resource, ':', p.action) IN ('delivery:read', 'delivery:assign'))
  OR (r.name = 'DELIVERY_DRIVER'           AND CONCAT(p.resource, ':', p.action) IN ('delivery:read_own', 'delivery:update_own'));

/* ---------- where we deliver: pincode -> approximate centre (our own table, so planning works offline) ---------- */
CREATE TABLE IF NOT EXISTS delivery_zones (
  pincode   CHAR(6)      PRIMARY KEY,
  area      VARCHAR(80)  NOT NULL,
  city      VARCHAR(60)  NOT NULL,
  latitude  DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL
);

INSERT IGNORE INTO delivery_zones (pincode, area, city, latitude, longitude) VALUES
  ('560001', 'MG Road',          'Bengaluru', 12.975700, 77.606100),
  ('560008', 'Old Airport Road', 'Bengaluru', 12.959200, 77.647400),
  ('560010', 'Rajajinagar',      'Bengaluru', 12.991000, 77.552000),
  ('560011', 'Jayanagar',        'Bengaluru', 12.929900, 77.582600),
  ('560034', 'Koramangala',      'Bengaluru', 12.935200, 77.624500),
  ('560037', 'Marathahalli',     'Bengaluru', 12.956900, 77.701100),
  ('560038', 'Indiranagar',      'Bengaluru', 12.978400, 77.640800),
  ('560043', 'Kalyan Nagar',     'Bengaluru', 13.028000, 77.640000),
  ('560064', 'Yelahanka',        'Bengaluru', 13.100700, 77.596300),
  ('560066', 'Whitefield',       'Bengaluru', 12.969800, 77.750000),
  ('560076', 'BTM Layout',       'Bengaluru', 12.916600, 77.610100),
  ('560078', 'JP Nagar',         'Bengaluru', 12.906300, 77.585700),
  ('560102', 'HSR Layout',       'Bengaluru', 12.911600, 77.647400),
  ('560103', 'Bellandur',        'Bengaluru', 12.930400, 77.678400);

/* ---------- runs and stops ---------- */
CREATE TABLE IF NOT EXISTS delivery_runs (
  id           INT PRIMARY KEY AUTO_INCREMENT,
  driver_id    INT NOT NULL,
  status       ENUM('PLANNED','ON_ROUTE','DONE') NOT NULL DEFAULT 'PLANNED',
  pickup_at    DATETIME NOT NULL,                      -- when the driver collects the parcels at the warehouse
  total_km     DECIMAL(7,2) NOT NULL DEFAULT 0,        -- planned tour (nearest neighbour + 2-opt)
  naive_km     DECIMAL(7,2) NOT NULL DEFAULT 0,        -- nearest neighbour alone, to show what 2-opt saved
  created_by   INT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at   DATETIME NULL,
  finished_at  DATETIME NULL,
  KEY ix_run_driver (driver_id, status),
  KEY ix_run_status (status, id),
  CONSTRAINT fk_run_driver  FOREIGN KEY (driver_id)  REFERENCES users(id),
  CONSTRAINT fk_run_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS delivery_stops (
  run_id      INT NOT NULL,
  order_id    INT NOT NULL,
  stop_no     INT NOT NULL,                            -- visiting order chosen by the route algorithm, 1 = first
  status      ENUM('PENDING','DELIVERED','FAILED') NOT NULL DEFAULT 'PENDING',
  note        VARCHAR(200) NOT NULL DEFAULT '',
  finished_at DATETIME NULL,
  PRIMARY KEY (run_id, order_id),
  UNIQUE KEY uq_stop_no (run_id, stop_no),
  KEY ix_stop_order (order_id),
  CONSTRAINT fk_stop_run   FOREIGN KEY (run_id)   REFERENCES delivery_runs(id) ON DELETE CASCADE,
  CONSTRAINT fk_stop_order FOREIGN KEY (order_id) REFERENCES orders(id)
);

/* ---------- demo drivers (password Password@123) ---------- */
INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active)
SELECT 'Ravi Driver', 'driver1@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1 FROM roles r WHERE r.name = 'DELIVERY_DRIVER';
INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active)
SELECT 'Kiran Driver', 'driver2@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1 FROM roles r WHERE r.name = 'DELIVERY_DRIVER';
