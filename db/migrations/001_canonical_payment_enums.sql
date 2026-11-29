-- 001: Align transactions method & status ENUMs with canonical E2/E4 enums (O-4)
-- Idempotent across both fresh schema.sql installs and older v4/Sprint-2 databases.

ALTER TABLE transactions
  MODIFY COLUMN method ENUM('MOCK_CARD','MOCK_UPI','MOCK_COD','UPI','CARD','NETBANKING') NOT NULL;

UPDATE transactions SET method = 'UPI' WHERE method = 'MOCK_UPI';
UPDATE transactions SET method = 'CARD' WHERE method = 'MOCK_CARD';
UPDATE transactions SET method = 'NETBANKING' WHERE method = 'MOCK_COD';

ALTER TABLE transactions
  MODIFY COLUMN method ENUM('UPI','CARD','NETBANKING') NOT NULL;

ALTER TABLE transactions
  MODIFY COLUMN status ENUM('INITIATED','PENDING','SUCCESS','FAILED') NOT NULL DEFAULT 'PENDING';

UPDATE transactions SET status = 'PENDING' WHERE status = 'INITIATED';

ALTER TABLE transactions
  MODIFY COLUMN status ENUM('PENDING','SUCCESS','FAILED') NOT NULL DEFAULT 'PENDING';

SET @col_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions' AND COLUMN_NAME = 'failure_reason'
);
SET @sql = IF(
  @col_exists = 0,
  'ALTER TABLE transactions ADD COLUMN failure_reason VARCHAR(200) NULL AFTER provider_ref',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
