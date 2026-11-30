-- 008: realistic demo prices (Manthan, 30 Nov: "a couch costing 1 lakh"; a ₹1,95,000 vase and a ₹55,000 face cream were worse).
-- Idempotent and safe on a live laptop database: each UPDATE only touches a row that still holds the OLD seed value,
-- so a seller's own price change and every real order stay exactly as they are. db:reset gets the same values from seed.sql.

/* ---------- products: price, mrp ---------- */
UPDATE products SET price = 1299,  mrp = 1999  WHERE id = 1  AND name = 'Jacquard Case'     AND price = 4000;
UPDATE products SET price = 29990, mrp = 34990 WHERE id = 2  AND name = 'ANC Zony XM5'      AND price = 55000;
UPDATE products SET price = 4999,  mrp = 7999  WHERE id = 3  AND name = 'True Wireless Bud' AND price = 7000;
UPDATE products SET price = 18999, mrp = 22999 WHERE id = 4  AND name = 'Woofer'            AND price = 79999;
UPDATE products SET price = 24999, mrp = 29999 WHERE id = 5  AND name = 'Cleopatric Chair'  AND price = 45000;
UPDATE products SET price = 32999, mrp = 32999 WHERE id = 6  AND name = 'Borivili Chase'    AND price = 55000;
UPDATE products SET price = 64999, mrp = 79999 WHERE id = 7  AND name = '3-Seater Lounger'  AND price = 99000;
UPDATE products SET price = 2499,  mrp = 2499  WHERE id = 8  AND name = 'Luxe Vase'         AND price = 195000;
UPDATE products SET price = 3999,  mrp = 4499  WHERE id = 9  AND name = 'Jacquard Vase Duo' AND price = 77000;
UPDATE products SET price = 1299,  mrp = 1499  WHERE id = 10 AND name = 'Skin Velore Creme' AND price = 55000;
UPDATE products SET price = 899,   mrp = 1099  WHERE id = 11 AND name = 'Alu Serum'         AND price = 7000;
UPDATE products SET price = 1199,  mrp = 1199  WHERE id = 12 AND name = 'Alu Foundation'    AND price = 79999;

/* ---------- the 5 seed orders, their items, payments and refunds (only while still at the old seed totals) ---------- */
UPDATE order_items SET unit_price = 1299.00,  line_total = 1299.00  WHERE order_id IN (1, 3) AND product_id = 1 AND unit_price = 4000.00;
UPDATE order_items SET unit_price = 29990.00, line_total = 29990.00 WHERE order_id IN (1, 4) AND product_id = 2 AND unit_price = 55000.00;
UPDATE order_items SET unit_price = 4999.00,  line_total = 9998.00  WHERE order_id = 2 AND product_id = 3 AND unit_price = 7000.00;
UPDATE order_items SET unit_price = 32999.00, line_total = 65998.00 WHERE order_id = 5 AND product_id = 6 AND unit_price = 55000.00;

UPDATE orders SET subtotal = 31289.00, shipping_fee = 0.00,   total = 31289.00 WHERE id = 1 AND total = 59000.00;
UPDATE orders SET subtotal = 9998.00,  shipping_fee = 0.00,   total = 9998.00  WHERE id = 2 AND total = 14150.00;
UPDATE orders SET subtotal = 1299.00,  shipping_fee = 149.00, total = 1448.00  WHERE id = 3 AND total = 4100.00;
UPDATE orders SET subtotal = 29990.00, shipping_fee = 0.00,   total = 29990.00 WHERE id = 4 AND total = 55000.00;
UPDATE orders SET subtotal = 65998.00, shipping_fee = 0.00,   total = 65998.00 WHERE id = 5 AND total = 110000.00;

UPDATE transactions SET amount = 31289.00 WHERE order_id = 1 AND amount = 59000.00;
UPDATE transactions SET amount = 9998.00  WHERE order_id = 2 AND amount = 14150.00;
UPDATE transactions SET amount = 1448.00  WHERE order_id = 3 AND amount = 4100.00;
UPDATE transactions SET amount = 29990.00 WHERE order_id = 4 AND amount = 55000.00;
UPDATE transactions SET amount = 65998.00 WHERE order_id = 5 AND amount = 110000.00;

UPDATE refunds SET amount = 9998.00 WHERE order_id = 2 AND amount = 14150.00;
UPDATE refunds SET amount = 1448.00 WHERE order_id = 3 AND amount = 4100.00;
