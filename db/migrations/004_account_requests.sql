-- 004: HR -> Admin account requests (maker-checker), Admin staff management, temporary passwords.
-- Idempotent: db:reset already creates all of this from schema.sql + seed.sql, then runs this file again
-- (IF NOT EXISTS / INSERT IGNORE make the second run a no-op). ADD COLUMN IF NOT EXISTS needs MariaDB (XAMPP).

ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS account_requests (
  id               INT PRIMARY KEY AUTO_INCREMENT,
  type             ENUM('CREATE','DEACTIVATE','DELETE') NOT NULL,
  status           ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  requested_by     INT NULL,
  target_user_id   INT NULL,
  candidate_id     INT NULL,
  name             VARCHAR(80)  NOT NULL DEFAULT '',
  email            VARCHAR(120) NOT NULL DEFAULT '',
  role_id          INT NULL,
  reason           VARCHAR(300) NOT NULL,
  decided_by       INT NULL,
  decided_at       DATETIME NULL,
  decision_note    VARCHAR(300) NOT NULL DEFAULT '',
  created_user_id  INT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_acr_status (status, id),
  CONSTRAINT fk_acr_requested_by FOREIGN KEY (requested_by)    REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_target       FOREIGN KEY (target_user_id)  REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_candidate    FOREIGN KEY (candidate_id)    REFERENCES candidates(id) ON DELETE SET NULL,
  CONSTRAINT fk_acr_role         FOREIGN KEY (role_id)         REFERENCES roles(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_decided_by   FOREIGN KEY (decided_by)      REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_acr_created_user FOREIGN KEY (created_user_id) REFERENCES users(id)      ON DELETE SET NULL
);

INSERT IGNORE INTO permissions (resource, action, description) VALUES
  ('user', 'create', 'Create accounts directly (with a temporary password)'),
  ('user', 'update', 'Edit account name and email, reset passwords'),
  ('account_request', 'create', 'Ask Admin to create, deactivate or delete an account'),
  ('account_request', 'read', 'See account requests and their status'),
  ('account_request', 'decide', 'Approve or reject account requests');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON
     (r.name = 'ADMIN' AND CONCAT(p.resource, ':', p.action) IN ('user:create', 'user:update', 'account_request:read', 'account_request:decide'))
  OR (r.name = 'HR'    AND CONCAT(p.resource, ':', p.action) IN ('account_request:create', 'account_request:read'));
