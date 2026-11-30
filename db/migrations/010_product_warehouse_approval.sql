-- 010: Warehouse Manager Product Listing Approval workflow
-- Every new seller product starts as PENDING_WAREHOUSE until a Warehouse Manager verifies stock and approves it.

ALTER TABLE products ADD COLUMN IF NOT EXISTS listing_status ENUM('PENDING_WAREHOUSE', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING_WAREHOUSE';
ALTER TABLE products ADD COLUMN IF NOT EXISTS verified_stock_qty INT UNSIGNED NULL;
ALTER TABLE products ADD COLUMN IF NOT EXISTS reviewed_by INT NULL;
ALTER TABLE products ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP(3) NULL;
ALTER TABLE products ADD COLUMN IF NOT EXISTS rejection_reason VARCHAR(255) NULL;
ALTER TABLE products ADD CONSTRAINT fk_prod_reviewed_by FOREIGN KEY IF NOT EXISTS (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;

-- Keep all existing storefront products live so existing catalog & checkout flows continue uninterrupted.
UPDATE products
   SET listing_status = 'APPROVED',
       verified_stock_qty = COALESCE(verified_stock_qty, stock)
 WHERE status IN ('APPROVED', 'SOLD_OUT') AND id <= 12;

-- Sample PENDING_WAREHOUSE products for immediate Warehouse Manager verification demo.
INSERT IGNORE INTO products (id, seller_id, name, description, price, mrp, rating, reviews, stock, image, image_url, featured, status, listing_status) VALUES
 (13, 4, 'Terracotta Planter Set', 'Handcrafted terracotta indoor planters with drainage trays (set of 2).', 1899, 2499, 4.0, 0, 25, 'luxe-vase', '/img/products/luxe-vase.png', 0, 'APPROVED', 'PENDING_WAREHOUSE'),
 (14, 4, 'Studio Monitor Stand', 'Solid walnut desktop riser for studio speakers and audio gear.', 3499, 4299, 4.0, 0, 18, 'woofer', '/img/products/woofer.png', 0, 'APPROVED', 'PENDING_WAREHOUSE');

INSERT IGNORE INTO product_categories (product_id, category_id) VALUES
 (13, 4), (13, 6),
 (14, 1), (14, 2);
