-- 003: Seed canonical payment transactions for the initial seed orders (idempotent)

INSERT IGNORE INTO transactions (id, order_id, amount, method, status, idempotency_key, provider_ref, failure_reason) VALUES
  (1, 1, 31289.00,  'UPI',        'SUCCESS', 'seed-tx-00000000-0000-0000-0000-000000000001', 'UPI-SEED-9011',  NULL),
  (2, 2, 9998.00,   'CARD',       'SUCCESS', 'seed-tx-00000000-0000-0000-0000-000000000002', 'CARD-SEED-9012', NULL),
  (3, 3, 1448.00,   'UPI',        'SUCCESS', 'seed-tx-00000000-0000-0000-0000-000000000003', 'UPI-SEED-9013',  NULL),
  (4, 4, 29990.00,  'CARD',       'SUCCESS', 'seed-tx-00000000-0000-0000-0000-000000000004', 'CARD-SEED-9014', NULL),
  (5, 5, 65998.00,  'NETBANKING', 'SUCCESS', 'seed-tx-00000000-0000-0000-0000-000000000005', 'NB-SEED-9015',   NULL);
