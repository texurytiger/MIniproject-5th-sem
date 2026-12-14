-- Customer Reviews & Ratings (product_reviews + product_review_votes)
-- Supports 1..5 star ratings, one review per user per product, and one helpful vote per user per review.

CREATE TABLE IF NOT EXISTS product_reviews (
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

CREATE TABLE IF NOT EXISTS product_review_votes (
  review_id  INT NOT NULL,
  user_id    INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (review_id, user_id),
  CONSTRAINT fk_prv_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_prv_user   FOREIGN KEY (user_id)   REFERENCES users(id)           ON DELETE CASCADE
);

-- Realistic sample reviews across seeded products so product pages immediately display ratings & breakdown bars.
INSERT IGNORE INTO product_reviews (id, product_id, user_id, rating, title, comment, helpful_count, created_at) VALUES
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
