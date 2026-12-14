-- Team 3 Store · seed data. Every demo password is Password@123 (bcrypt cost 10).
-- IDs matter: the self-test page expects these exact ids.

INSERT INTO roles (id, name, description, parent_role_id, staff_login) VALUES
 (1, 'ADMIN',           'Runs the platform: users, roles, audit',            NULL, 0),
 (2, 'CUSTOMER',        'Shops, places orders, tracks deliveries',           NULL, 0),
 (3, 'EMPLOYEE',        'Base role for internal staff (abstract parent)',    NULL, 0),
 (4, 'FINANCE',         'Payments, refunds and financial reports',           3,    1),
 (5, 'WAREHOUSE_STAFF', 'Packs and ships orders, keeps stock accurate',      3,    1),
 (6, 'SELLER',          'Lists products and manages own inventory',          NULL, 0),
 (7, 'CEO',             'Future scope: oversight (no permissions yet)',      NULL, 1),
 (8, 'HR',              'Human resources: reviews job applicants and hiring pipeline', 3, 1);

INSERT INTO permissions (resource, action, description) VALUES
 ('user','read','See every user account'),
 ('user','read_own','See your own profile'),
 ('user','update_own','Edit your own profile and password'),
 ('user','assign_role','Change another user''s role'),
 ('user','deactivate','Deactivate or reactivate accounts'),
 ('role','manage','Create roles, change parents, grant permissions'),
 ('audit','read','Read the authorization audit log'),
 ('product','read','Browse the catalog'),
 ('product','create','List a new product'),
 ('product','update','Edit any product'),
 ('product','update_own','Edit products you listed'),
 ('product','delete_own','Remove products you listed'),
 ('product','approve','Approve listings for the storefront'),
 ('stock','read','See stock levels'),
 ('stock','update','Correct stock levels'),
 ('order','create','Place an order'),
 ('order','read','See every order'),
 ('order','read_own','See your own orders'),
 ('order','cancel_own','Cancel your own order'),
 ('order','update_status','Move orders through packing and shipping'),
 ('payment','create','Pay for an order'),
 ('payment','read','See every payment'),
 ('payment','read_own','See your own payments'),
 ('refund','request_own','Request a refund for your own order'),
 ('refund','approve','Approve or reject refunds'),
 ('report','read','Read financial reports'),
 ('category','manage','Create, rename, move and delete categories'),
 ('shop','update_own','Customise your own shop page'),
 -- added for seller approval (appended so existing permission ids do not move)
 ('user','approve','Approve or reject seller shops'),
 ('user','delete','Delete an account permanently'),
 ('candidate','read','View job applicants and hiring pipeline'),
 ('candidate','update','Advance or reject job applicants'),
 -- added for HR -> Admin account requests and staff management (appended: older ids do not move)
 ('user','create','Create accounts directly (with a temporary password)'),
 ('user','update','Edit account name and email, reset passwords'),
 ('account_request','create','Ask Admin to create, deactivate or delete an account'),
 ('account_request','read','See account requests and their status'),
 ('account_request','decide','Approve or reject account requests');

-- helper: grant by name
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON
 (r.name = 'ADMIN' AND p.resource IN ('user','role','audit','product','stock','order','payment','refund','report','category','candidate')
                   AND (p.action NOT LIKE '%\_own' OR p.resource = 'user')
                   -- admin runs the platform; it does not shop, so no order:create / payment:create
                   AND CONCAT(p.resource,':',p.action) NOT IN ('order:create','payment:create'))
 OR (r.name = 'CUSTOMER' AND CONCAT(p.resource,':',p.action) IN
     ('product:read','order:create','order:read_own','order:cancel_own','payment:create','payment:read_own',
      'refund:request_own','user:read_own','user:update_own'))
 OR (r.name = 'EMPLOYEE' AND CONCAT(p.resource,':',p.action) IN ('product:read','user:read_own','user:update_own'))
 OR (r.name = 'FINANCE' AND CONCAT(p.resource,':',p.action) IN ('order:read','payment:read','refund:approve','report:read'))
 OR (r.name = 'WAREHOUSE_STAFF' AND CONCAT(p.resource,':',p.action) IN ('order:read','order:update_status','stock:read','stock:update'))
 OR (r.name = 'ADMIN' AND CONCAT(p.resource,':',p.action) IN ('account_request:read','account_request:decide'))
 OR (r.name = 'HR' AND CONCAT(p.resource,':',p.action) IN ('candidate:read','candidate:update','account_request:create','account_request:read'))
 OR (r.name = 'SELLER' AND CONCAT(p.resource,':',p.action) IN
     ('product:read','product:create','product:update_own','product:delete_own','stock:read','user:read_own','user:update_own',
      'shop:update_own'));
-- CEO gets nothing on purpose: every protected request is denied by default.

INSERT INTO users (id, name, email, password_hash, role_id, is_active) VALUES
 (1, 'Riya Admin',      'admin@team3.test',     '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 1, 1),
 (2, 'Arjun Mehta',     'customer@team3.test',  '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 2, 1),
 (3, 'Kavya Crafts',    'seller1@team3.test',   '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 6, 1),
 (4, 'Nilgiri Goods',   'seller2@team3.test',   '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 6, 1),
 (5, 'Priya Finance',   'finance@team3.test',   '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 4, 1),
 (6, 'Rahul Warehouse', 'warehouse@team3.test', '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 5, 1),
 (7, 'Vikram CEO',      'ceo@team3.test',       '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 7, 1),
 (8, 'Old Account',     'inactive@team3.test',  '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 2, 0),
 (9, 'Meera HR',        'hr@team3.test',        '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly', 8, 1);

INSERT INTO categories (id, slug, name, parent_id) VALUES
 (1,'electronics','Electronics',NULL), (2,'audio','Audio',1), (3,'mobile','Mobile accessories',1),
 (4,'home','Home & Living',NULL), (5,'furniture','Furniture',4), (6,'decor','Decor',4),
 (7,'beauty','Beauty',NULL), (8,'skincare','Skincare',7), (9,'makeup','Makeup',7);

-- Product photos live in frontend/public/img/products. Prices are the BAGUETTE demo prices.
INSERT INTO products (id, seller_id, name, description, price, mrp, rating, reviews, stock, image, image_url, featured, status, listing_status, verified_stock_qty) VALUES
 (1, 3,'Jacquard Case','Soft-touch silicone phone case in warm tan, raised edges for the camera.',1299,1999,4.5,1240,60,'jacquard-case','/img/products/jacquard-case.png',1,'APPROVED','APPROVED',60),
 (2, 3,'ANC Zony XM5','Over-ear wireless headphones with adaptive noise cancelling and 30 h battery.',29990,34990,4.7,3301,14,'anc-zony-xm5','/img/products/anc-zony-xm5.png',1,'APPROVED','APPROVED',14),
 (3, 4,'True Wireless Bud','Compact earbuds with charging case, 24 h total playback.',4999,7999,4.3,2876,40,'true-wireless-bud','/img/products/true-wireless-bud.png',1,'APPROVED','APPROVED',40),
 (4, 4,'Woofer','Bookshelf speaker in matte black, deep bass from a 6.5 inch driver.',18999,22999,4.4,640,9,'woofer','/img/products/woofer.png',0,'APPROVED','APPROVED',9),
 (5, 3,'Cleopatric Chair','Rust-brown lounge chair with tapered walnut legs.',24999,29999,4.6,412,6,'cleopatric-chair','/img/products/cleopatric-chair.png',0,'APPROVED','APPROVED',6),
 (6, 4,'Borivili Chase','Tufted boucle armchair with a curved shell and wooden legs.',32999,32999,4.5,288,4,'borivili-chase','/img/products/borivili-chase.png',1,'APPROVED','APPROVED',4),
 (7, 3,'3-Seater Lounger','Linen three-seater sofa, cushions and throw included.',64999,79999,4.8,190,3,'three-seater-lounger','/img/products/three-seater-lounger.png',1,'APPROVED','APPROVED',3),
 (8, 4,'Luxe Vase','Hand-thrown stoneware ring vase, matte cream glaze.',2499,2499,4.2,96,12,'luxe-vase','/img/products/luxe-vase.png',0,'APPROVED','APPROVED',12),
 (9, 3,'Jacquard Vase Duo','A pair of sculptural ceramic vases in sand and chalk.',3999,4499,4.4,154,0,'jacquard-vase-duo','/img/products/jacquard-vase-duo.png',0,'SOLD_OUT','APPROVED',0),
 (10,4,'Skin Velore Creme','Nourishing face cream, 50 g, for daily hydration.',1299,1499,4.4,1520,30,'skin-velore-creme','/img/products/skin-velore-creme.png',0,'APPROVED','APPROVED',30),
 (11,3,'Alu Serum','Lightweight radiance serum that doubles as a sheer tint.',899,1099,4.1,980,50,'alu-serum','/img/products/alu-serum.png',0,'APPROVED','APPROVED',50),
 (12,4,'Alu Foundation','Buildable natural-finish liquid foundation, 30 ml.',1199,1199,4.0,0,25,'alu-foundation','/img/products/alu-foundation.png',0,'PENDING','APPROVED',25),
 (13,4,'Terracotta Planter Set','Handcrafted terracotta indoor planters with drainage trays (set of 2).',1899,2499,4.0,0,25,'luxe-vase','/img/products/luxe-vase.png',0,'APPROVED','PENDING_WAREHOUSE',NULL),
 (14,4,'Studio Monitor Stand','Solid walnut desktop riser for studio speakers and audio gear.',3499,4299,4.0,0,18,'woofer','/img/products/woofer.png',0,'APPROVED','PENDING_WAREHOUSE',NULL);

INSERT INTO product_categories (product_id, category_id) VALUES
 (1,1),(1,3), (2,1),(2,2), (3,1),(3,2),(3,3), (4,1),(4,2),
 (5,4),(5,5), (6,4),(6,5), (7,4),(7,5), (8,4),(8,6), (9,4),(9,6),
 (10,7),(10,8), (11,7),(11,8),(11,9), (12,7),(12,9),
 (13,4),(13,6), (14,1),(14,2);

-- The two demo shops are already approved by the admin (new shops start PENDING).
INSERT INTO shops (seller_id, slug, name, about, return_policy, logo_url, banner_url, status, reviewed_by, reviewed_at) VALUES
 (3,'kavya-crafts','Kavya Crafts','Handpicked tech accessories and living-room pieces, chosen for warm materials and quiet design.','Returns accepted within 7 days of delivery in original packaging.',NULL,NULL,'APPROVED',1,NOW()),
 (4,'nilgiri-goods','Nilgiri Goods','Audio, ceramics and skincare from small makers across South India.','Unused items can be returned within 10 days. Skincare is non-returnable once opened.',NULL,NULL,'APPROVED',1,NOW());


-- Initial seed orders for Warehouse & Fulfillment testing (Sprint 2)
INSERT INTO orders (id, customer_id, status, subtotal, shipping_fee, total, shipping_name, shipping_address, shipping_pincode, shipping_phone) VALUES
 (1, 2, 'PAID', 31289.00, 0.00, 31289.00, 'Arjun Mehta', 'Flat 402, Royal Palms, 12th Main, Indiranagar, Bengaluru', '560038', '9876543210'),
 (2, 2, 'PAID', 9998.00, 0.00, 9998.00, 'Arjun Mehta', 'Villa 12, Palm Meadows, Whitefield, Bengaluru', '560066', '9876543210'),
 (3, 2, 'PACKED', 1299.00, 149.00, 1448.00, 'Pooja Sharma', 'Plot 88, Road No. 36, Jubilee Hills, Hyderabad', '500033', '9812345678'),
 (4, 2, 'SHIPPED', 29990.00, 0.00, 29990.00, 'Rohan Verma', 'Sector 14, DLF Phase 2, Gurugram, Haryana', '122002', '9988776655'),
 (5, 2, 'PAID', 65998.00, 0.00, 65998.00, 'Neha Kapoor', 'B-104, Sea Mist Apts, Bandra West, Mumbai', '400050', '9820011223');

INSERT INTO order_items (order_id, product_id, seller_id, name, unit_price, quantity, line_total) VALUES
 (1, 1, 3, 'Jacquard Case', 1299.00, 1, 1299.00),
 (1, 2, 3, 'ANC Zony XM5', 29990.00, 1, 29990.00),
 (2, 3, 4, 'True Wireless Bud', 4999.00, 2, 9998.00),
 (3, 1, 3, 'Jacquard Case', 1299.00, 1, 1299.00),
 (4, 2, 3, 'ANC Zony XM5', 29990.00, 1, 29990.00),
 (5, 6, 4, 'Borivili Chase', 32999.00, 2, 65998.00);

INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES
 (1, NULL, 'PENDING_PAYMENT', 2, 'Order placed by customer'),
 (1, 'PENDING_PAYMENT', 'PAID', NULL, 'Mock payment confirmed via UPI'),
 (2, NULL, 'PENDING_PAYMENT', 2, 'Order placed by customer'),
 (2, 'PENDING_PAYMENT', 'PAID', NULL, 'Mock payment confirmed via Card'),
 (3, NULL, 'PENDING_PAYMENT', 2, 'Order placed by customer'),
 (3, 'PENDING_PAYMENT', 'PAID', NULL, 'Payment settled'),
 (3, 'PAID', 'PACKED', 6, 'Packed into Parcel Box P-2 by Rahul Warehouse'),
 (4, NULL, 'PENDING_PAYMENT', 2, 'Order placed by customer'),
 (4, 'PENDING_PAYMENT', 'PAID', NULL, 'Payment settled'),
 (4, 'PAID', 'PACKED', 6, 'Packed with bubble wrap'),
 (4, 'PACKED', 'SHIPPED', 6, 'Dispatched via BlueDart Express (AWB: TRK-T3-99214)'),
 (5, NULL, 'PENDING_PAYMENT', 2, 'Order placed by customer'),
 (5, 'PENDING_PAYMENT', 'PAID', NULL, 'Payment settled via NetBanking');

-- Seed transactions & refund requests for Finance (payments, refund approval, reports)
INSERT INTO transactions (id, order_id, amount, method, status, idempotency_key, provider_ref) VALUES
 (1, 1, 31289.00,  'UPI',        'SUCCESS', '11111111-1111-4111-8111-111111111101', 'UPI-T3-10001'),
 (2, 2,  9998.00,  'CARD',       'SUCCESS', '11111111-1111-4111-8111-111111111102', 'CARD-T3-10002'),
 (3, 3,  1448.00,  'CARD',       'SUCCESS', '11111111-1111-4111-8111-111111111103', 'CARD-T3-10003'),
 (4, 4, 29990.00,  'UPI',        'SUCCESS', '11111111-1111-4111-8111-111111111104', 'UPI-T3-10004'),
 (5, 5, 65998.00,  'NETBANKING', 'PENDING', '11111111-1111-4111-8111-111111111105', 'NB-T3-10005');

INSERT INTO refunds (id, order_id, transaction_id, amount, reason, status, requested_by) VALUES
 (1, 2, 2,  9998.00, 'Ordered wrong variant by mistake', 'REQUESTED', 2),
 (2, 3, 3,  1448.00, 'Duplicate order placed',           'REQUESTED', 2);

-- Sample customer reviews across seeded products (Arjun Mehta #2 has orders for products 1, 2, 3, 6 -> Verified Purchase)
INSERT INTO product_reviews (id, product_id, user_id, rating, title, comment, helpful_count, created_at) VALUES
 (1,  1, 2, 5, 'Snug fit and great camera lip', 'The matte tan silicone feels grippy without picking up pocket lint, and the raised lip keeps the lenses safe.', 14, '2026-10-12 10:15:00.000'),
 (2,  1, 5, 4, 'Clean minimal look', 'Really nice texture and color. Slightly pricey for a case, but the stitching detail looks premium.', 6, '2026-10-18 14:30:00.000'),
 (3,  1, 6, 5, 'Survived two drops already', 'Dropped my phone on tile twice this week, zero scuffs on the frame or screen.', 9, '2026-11-02 09:20:00.000'),
 (4,  1, 9, 4, 'Good everyday case', 'Buttons are clicky and wireless charging works right through it.', 3, '2026-11-10 18:45:00.000'),
 (5,  2, 2, 5, 'Best ANC I have owned', 'Blocks out office chatter and metro noise effortlessly. 30-hour battery easily lasts my work week.', 28, '2026-10-05 11:00:00.000'),
 (6,  2, 5, 5, 'Warm sound and super light', 'Clamping force is gentle enough for 4-hour flights without ear fatigue.', 11, '2026-10-22 16:10:00.000'),
 (7,  2, 7, 4, 'Great headphones, bulky case', 'Audio and multipoint pairing are top notch. Carry case takes up a bit of bag space.', 5, '2026-11-04 12:05:00.000'),
 (8,  2, 9, 3, 'Good ANC, mic is average', 'Sound quality is stellar for music, though voice calls in windy outdoors are just okay.', 4, '2026-11-15 19:00:00.000'),
 (9,  3, 2, 5, 'Compact case, punchy bass', 'Fits in a coin pocket and pairs the instant the lid opens. Battery easily hits 24 hours with the case.', 17, '2026-10-14 08:40:00.000'),
 (10, 3, 6, 4, 'Solid daily earbuds', 'Comfortable ear tips and no dropouts during gym sessions.', 7, '2026-10-29 20:15:00.000'),
 (11, 3, 7, 2, 'Left bud needed a reset', 'Had to re-pair once out of the box, after that it worked fine.', 2, '2026-11-12 13:25:00.000'),
 (12, 4, 5, 5, 'Room-filling bass', 'The 6.5 inch driver delivers tight low end without muddying vocals. Matte black finish looks sleek on a shelf.', 12, '2026-10-19 15:00:00.000'),
 (13, 4, 6, 4, 'Heavy build, clear mids', 'Very solid cabinet with zero rattle at high volume.', 4, '2026-11-08 17:30:00.000'),
 (14, 5, 7, 5, 'Statement piece for our reading corner', 'Walnut legs and rust-brown fabric look even warmer in person. Firm supportive cushion.', 8, '2026-10-25 11:50:00.000'),
 (15, 5, 9, 4, 'Easy 10-minute assembly', 'Just screw in the four legs and you are done. Very comfortable.', 3, '2026-11-09 10:05:00.000'),
 (16, 6, 2, 5, 'Boucle fabric feels luxurious', 'Ordered two for our living room. The curved back is surprisingly ergonomic and sturdy.', 15, '2026-10-08 14:15:00.000'),
 (17, 6, 5, 4, 'Cozy and well-proportioned', 'Fits neatly in a smaller apartment without feeling cramped.', 5, '2026-11-01 16:40:00.000'),
 (18, 7, 7, 5, 'Worth every rupee', 'Deep linen cushions and the included throw ties the whole room together.', 10, '2026-10-30 12:00:00.000'),
 (19, 8, 9, 4, 'Lovely matte stoneware glaze', 'Looks sculptural even without flowers. Has a nice weighty base.', 6, '2026-11-06 09:30:00.000'),
 (20, 10, 5, 5, 'Absorbs fast, no greasy feel', 'Keeps skin hydrated all day under sunscreen. Subtle clean scent.', 19, '2026-10-21 08:15:00.000'),
 (21, 10, 9, 4, 'Gentle on sensitive skin', 'No redness or breakouts after three weeks of daily use.', 7, '2026-11-11 21:00:00.000'),
 (22, 11, 5, 4, 'Nice natural glow', 'Gives a sheer dewy tint without feeling heavy.', 8, '2026-11-03 10:45:00.000'),
 (23, 11, 2, 3, 'Decent serum, small dropper', 'Texture is light and pleasant, wish the bottle were a bit larger.', 2, '2026-11-14 15:20:00.000');

UPDATE products p
   SET rating  = COALESCE((SELECT ROUND(AVG(r.rating), 1) FROM product_reviews r WHERE r.product_id = p.id), p.rating),
       reviews = CASE
         WHEN EXISTS (SELECT 1 FROM product_reviews r WHERE r.product_id = p.id)
         THEN (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id)
         ELSE p.reviews
       END;
