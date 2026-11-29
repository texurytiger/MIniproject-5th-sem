-- 002: HR role, candidate permissions, HR demo account, and candidates table

INSERT IGNORE INTO roles (name, description, parent_role_id, staff_login)
SELECT 'HR', 'Human resources: reviews job applicants and hiring pipeline', r.id, 1
FROM roles r
WHERE r.name = 'EMPLOYEE';

INSERT IGNORE INTO permissions (resource, action, description) VALUES
  ('candidate', 'read', 'View job applicants and hiring pipeline'),
  ('candidate', 'update', 'Advance or reject job applicants');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON CONCAT(p.resource, ':', p.action) IN ('candidate:read', 'candidate:update')
WHERE r.name IN ('HR', 'ADMIN');

INSERT IGNORE INTO users (name, email, password_hash, role_id, is_active)
SELECT 'Meera HR', 'hr@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', r.id, 1
FROM roles r
WHERE r.name = 'HR';

CREATE TABLE IF NOT EXISTS candidates (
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

INSERT IGNORE INTO candidates (id, name, email, phone, role_applied, experience_years, resume_note, status, reviewed_by) VALUES
  (1, 'Ananya Kulkarni',  'ananya.k@example.in',  '9845011223', 'Backend Engineer (Node/MySQL)', 3.5, 'Built REST APIs and payment webhook workers at a Bengaluru fintech.', 'APPLIED',     NULL),
  (2, 'Siddharth Nair',   'sid.nair@example.in',  '9820455667', 'Warehouse Operations Lead',     5.0, 'Managed 40-person pick/pack fulfillment hub with SLA tracking.',      'SHORTLISTED', NULL),
  (3, 'Divya Menon',      'divya.m@example.in',   '9900123456', 'Frontend Engineer (React)',     2.5, 'Designed accessible design systems and SVG analytics dashboards.',    'INTERVIEWED', NULL),
  (4, 'Kabir Malhotra',   'kabir.m@example.in',   '9811789012', 'Catalog Quality Analyst',       4.0, 'Led vendor onboarding and marketplace compliance audits.',             'OFFERED',     1),
  (5, 'Tanvi Deshmukh',   'tanvi.d@example.in',   '9765432109', 'Finance & Reconciliation Exec', 1.5, 'Handled GST invoicing, refund approvals, and settlement ledgers.',    'REJECTED',    1),
  (6, 'Raghavendra Rao',  'raghav.r@example.in',  '9886543210', 'DevOps & Cloud Engineer',       4.5, 'Automated zero-downtime MySQL migrations and CI pipelines.',          'APPLIED',     NULL);
