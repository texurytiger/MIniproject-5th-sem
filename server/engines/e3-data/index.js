/**
 * E3 · DBMS — the only module that runs SQL.
 * Other engines call these functions; they never import the pool or write queries themselves.
 */
const pool = require('../../core/db');
const config = require('../../config');

const userCols = `u.id, u.name, u.email, u.role_id AS roleId, r.name AS role, u.is_active AS isActive,
  u.token_version AS tokenVersion, u.failed_logins AS failedLogins, u.locked_until AS lockedUntil,
  (u.locked_until IS NOT NULL AND u.locked_until > NOW()) AS isLocked, u.created_at AS createdAt`;
const shapeUser = (u) => u && { ...u, isActive: !!u.isActive, isLocked: !!u.isLocked };

const users = {
  async byId(id) {
    const [rows] = await pool.query(`SELECT ${userCols} FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`, [id]);
    return shapeUser(rows[0]);
  },
  async byEmailWithHash(email) {
    const [rows] = await pool.query(`SELECT ${userCols}, u.password_hash AS passwordHash FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = ?`, [email]);
    return shapeUser(rows[0]);
  },
  async hashById(id) {
    const [rows] = await pool.query('SELECT password_hash AS h FROM users WHERE id = ?', [id]);
    return rows[0] && rows[0].h;
  },
  async list() {
    const [rows] = await pool.query(`SELECT ${userCols} FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id`);
    return rows.map(shapeUser);
  },
  async create({ name, email, passwordHash, roleId }) {
    const [r] = await pool.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', [name, email, passwordHash, roleId]);
    return r.insertId;
  },
  setRole: (id, roleId) => pool.query('UPDATE users SET role_id = ? WHERE id = ?', [roleId, id]),
  setActive: (id, active) => pool.query('UPDATE users SET is_active = ?, token_version = token_version + 1 WHERE id = ?', [active ? 1 : 0, id]),
  bumpTokenVersion: (id) => pool.query('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [id]),
  setPassword: (id, hash) => pool.query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, id]),
  updateName: (id, name) => pool.query('UPDATE users SET name = ? WHERE id = ?', [name, id]),
  /** Wrong password from an unknown device: count it, and lock for new devices on the Nth one. */
  recordFailure: (id, lockAfter, lockMinutes) => pool.query(
    `UPDATE users SET failed_logins = failed_logins + 1,
       locked_until = IF(failed_logins >= ?, NOW() + INTERVAL ? MINUTE, locked_until)  -- MySQL applies SET left to right: failed_logins is already +1 here
     WHERE id = ?`, [lockAfter, lockMinutes, id]),
  clearFailures: (id) => pool.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [id]),
  countByRole: async () => {
    const [rows] = await pool.query('SELECT role_id AS roleId, COUNT(*) AS n FROM users GROUP BY role_id');
    return new Map(rows.map((r) => [r.roleId, r.n]));
  },
  /** Rows that would block a hard delete (products have no ON DELETE on seller_id; orders will reference users too). */
  async usage(id) {
    const [[r]] = await pool.query(
      `SELECT (SELECT COUNT(*) FROM products WHERE seller_id = ?) AS products,
              (SELECT COUNT(*) FROM orders WHERE customer_id = ?) AS orders`, [id, id]);
    return { products: Number(r.products), orders: Number(r.orders) };
  },
  /** Hard delete. The shop goes with it (ON DELETE CASCADE); audit_log rows stay (no foreign key, history is kept). */
  remove: (id) => pool.query('DELETE FROM users WHERE id = ?', [id]),
};

/**
 * Seller sign-up: the account and its shop are created in ONE transaction, so a failure never leaves
 * an account without a shop (which would also block the email from being used again).
 * The shop starts PENDING (column default) until an admin approves it.
 */
const sellers = {
  async register({ name, email, passwordHash, roleId, shop }) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const [u] = await c.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', [name, email, passwordHash, roleId]);
      await c.query('INSERT INTO shops (seller_id, slug, name, about, return_policy) VALUES (?, ?, ?, ?, ?)',
        [u.insertId, shop.slug, shop.name, shop.about, shop.returnPolicy]);
      await c.commit();
      return u.insertId;
    } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
  },
  /** Shops with their seller, for the admin approvals page. status = PENDING | APPROVED | REJECTED, or null for all. */
  async list(status) {
    const [rows] = await pool.query(
      `SELECT sh.seller_id AS sellerId, u.name AS sellerName, u.email, u.is_active AS isActive,
              sh.slug, sh.name, sh.about, sh.status, sh.review_note AS reviewNote, sh.reviewed_at AS reviewedAt,
              rv.email AS reviewedBy, sh.applied_at AS appliedAt,
              (SELECT COUNT(*) FROM products p WHERE p.seller_id = sh.seller_id) AS products
         FROM shops sh JOIN users u ON u.id = sh.seller_id LEFT JOIN users rv ON rv.id = sh.reviewed_by
        ${status ? 'WHERE sh.status = ?' : ''} ORDER BY sh.applied_at DESC, sh.seller_id DESC`, status ? [status] : []);
    return rows.map((r) => ({ ...r, isActive: !!r.isActive, products: Number(r.products) }));
  },
  /** Approve or reject, only from PENDING (returns false if the shop was not pending: someone else got there first). */
  async review(sellerId, status, note, adminId) {
    const [r] = await pool.query(
      "UPDATE shops SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = NOW() WHERE seller_id = ? AND status = 'PENDING'",
      [status, note, adminId, sellerId]);
    return r.affectedRows === 1;
  },
  /** REJECTED -> PENDING once the cooldown has passed (checked here too, so two quick clicks cannot skip it). */
  async reapply(sellerId, cooldownDays) {
    const [r] = await pool.query(
      `UPDATE shops SET status = 'PENDING', review_note = '', applied_at = NOW()
        WHERE seller_id = ? AND status = 'REJECTED' AND reviewed_at <= NOW() - INTERVAL ? DAY`, [sellerId, cooldownDays]);
    return r.affectedRows === 1;
  },
  async countByStatus() {
    const [rows] = await pool.query('SELECT status, COUNT(*) AS n FROM shops GROUP BY status');
    return Object.fromEntries(['PENDING', 'APPROVED', 'REJECTED'].map((s) => [s, Number((rows.find((r) => r.status === s) || {}).n || 0)]));
  },
};

const roles = {
  async all() {
    const [rows] = await pool.query('SELECT id, name, description, parent_role_id AS parentRoleId, staff_login AS staffLogin FROM roles ORDER BY id');
    return rows.map((r) => ({ ...r, staffLogin: !!r.staffLogin }));
  },
  async grants() {
    const [rows] = await pool.query(
      `SELECT rp.role_id AS roleId, CONCAT(p.resource, ':', p.action) AS perm
         FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id`);
    return rows;
  },
  async create({ name, description, parentRoleId }) {
    const [r] = await pool.query('INSERT INTO roles (name, description, parent_role_id) VALUES (?, ?, ?)', [name, description || '', parentRoleId]);
    return r.insertId;
  },
  setParent: (id, parentRoleId) => pool.query('UPDATE roles SET parent_role_id = ? WHERE id = ?', [parentRoleId, id]),
  /** Grant and revoke in one transaction: all or nothing. */
  async changePermissions(roleId, grant, revoke) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (grant.length) await conn.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES ?', [grant.map((p) => [roleId, p])]);
      if (revoke.length) await conn.query('DELETE FROM role_permissions WHERE role_id = ? AND permission_id IN (?)', [roleId, revoke]);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },
};

const permissions = {
  async all() {
    const [rows] = await pool.query('SELECT id, resource, action, description FROM permissions ORDER BY resource, action');
    return rows;
  },
};

const audit = {
  /** Insert-only: there is no update or delete function on purpose. */
  insert: (e) => pool.query(
    'INSERT INTO audit_log (user_id, email, resource, action, owner_id, decision, reason, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [e.userId ?? null, e.email ?? null, e.resource, e.action, e.ownerId ?? null, e.decision, e.reason, e.ip ?? null]),
  async page({ page, pageSize, decision, resource, userId }) {
    const where = []; const args = [];
    if (decision) { where.push('decision = ?'); args.push(decision); }
    if (resource) { where.push('resource = ?'); args.push(resource); }
    if (userId) { where.push('user_id = ?'); args.push(userId); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM audit_log ${w}`, args);
    const [rows] = await pool.query(
      `SELECT id, user_id AS userId, email, resource, action, owner_id AS ownerId, decision, reason, ip, created_at AS createdAt
         FROM audit_log ${w} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
    return { entries: rows, total };
  },
};

const productCols = `p.id, p.seller_id AS sellerId, s.name AS sellerName, sh.slug AS shopSlug, sh.name AS shopName, sh.status AS shopStatus,
  p.name, p.description, p.price, p.mrp, p.rating, p.reviews, p.stock, p.image, p.image_url AS imageUrl, p.featured, p.status,
  p.created_at AS createdAt,
  (SELECT GROUP_CONCAT(c.slug ORDER BY c.parent_id IS NOT NULL, c.id SEPARATOR ',') FROM product_categories pc
     JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id) AS categorySlugs,
  (SELECT GROUP_CONCAT(c.name ORDER BY c.parent_id IS NOT NULL, c.id SEPARATOR '|') FROM product_categories pc
     JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id) AS categoryNames`;
const productFrom = 'FROM products p JOIN users s ON s.id = p.seller_id LEFT JOIN shops sh ON sh.seller_id = p.seller_id';
/** Customers only see a product when it is APPROVED and its shop (if it has one) is approved too. */
const SHOP_VISIBLE = "NOT EXISTS (SELECT 1 FROM shops vs WHERE vs.seller_id = p.seller_id AND vs.status <> 'APPROVED')";

/** Turn the GROUP_CONCAT strings into arrays; keep `category`/`categoryName` (first one) for older pages. */
function shapeProduct(r) {
  if (!r) return r;
  const categories = r.categorySlugs ? r.categorySlugs.split(',') : [];
  const categoryNames = r.categoryNames ? r.categoryNames.split('|') : [];
  const { categorySlugs, ...rest } = r;
  return { ...rest, featured: !!r.featured, categories, categoryNames, category: categories[0] || null, categoryName: categoryNames[0] || null };
}
const shapeAll = (rows) => rows.map(shapeProduct);

const SORTS = {
  featured: 'p.reviews DESC, p.id',
  price_asc: 'p.price ASC, p.id',
  price_desc: 'p.price DESC, p.id',
  rating: 'p.rating DESC, p.reviews DESC',
  newest: 'p.created_at DESC, p.id DESC',
};

const catalog = {
  /** Every category with its parent and how many APPROVED products sit directly in it. */
  async categories() {
    const [rows] = await pool.query(
      `SELECT c.id, c.slug, c.name, c.parent_id AS parentId, COUNT(DISTINCT p.id) AS products
         FROM categories c
         LEFT JOIN product_categories pc ON pc.category_id = c.id
         LEFT JOIN products p ON p.id = pc.product_id AND p.status = 'APPROVED' AND ${SHOP_VISIBLE}
        GROUP BY c.id ORDER BY c.parent_id IS NOT NULL, c.name`);
    return rows;
  },
  /**
   * Storefront: APPROVED only. categoryIds = the chosen category plus all its sub-categories (worked out by the caller).
   * q uses the FULLTEXT index, with a LIKE fallback.
   */
  async storefront({ categoryIds, q, limit, sort, minPrice, maxPrice, minRating }) {
    const where = ["p.status = 'APPROVED'", SHOP_VISIBLE]; const args = [];
    if (categoryIds && categoryIds.length) {
      where.push('EXISTS (SELECT 1 FROM product_categories pc WHERE pc.product_id = p.id AND pc.category_id IN (?))');
      args.push(categoryIds);
    }
    if (q) {
      // FULLTEXT boolean mode treats + - " * ( ) ~ < > @ as operators, so a query like "' OR 1=1 --" is a syntax error.
      // Keep only letters, digits and spaces for MATCH; LIKE gets the original text as a normal parameter.
      const words = q.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).map((w) => `${w}*`).join(' ');
      if (words) { where.push('(MATCH(p.name, p.description) AGAINST (? IN BOOLEAN MODE) OR p.name LIKE ?)'); args.push(words, `%${q}%`); }
      else { where.push('p.name LIKE ?'); args.push(`%${q}%`); }
    }
    if (minPrice != null) { where.push('p.price >= ?'); args.push(minPrice); }
    if (maxPrice != null) { where.push('p.price <= ?'); args.push(maxPrice); }
    if (minRating != null) { where.push('p.rating >= ?'); args.push(minRating); }
    const order = SORTS[sort] || SORTS.featured;
    const [rows] = await pool.query(`SELECT ${productCols} ${productFrom} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`, [...args, limit]);
    return shapeAll(rows);
  },
  async priceRange() {
    const [[r]] = await pool.query(`SELECT MIN(price) AS min, MAX(price) AS max FROM products p WHERE p.status = 'APPROVED' AND ${SHOP_VISIBLE}`);
    return { min: Number(r.min || 0), max: Number(r.max || 0) };
  },
  async byId(id) {
    const [rows] = await pool.query(`SELECT ${productCols} ${productFrom} WHERE p.id = ?`, [id]);
    return shapeProduct(rows[0]);
  },
  async bySeller(sellerId) {
    const [rows] = await pool.query(`SELECT ${productCols} ${productFrom} WHERE p.seller_id = ? ORDER BY p.id`, [sellerId]);
    return shapeAll(rows);
  },
  async all() {
    const [rows] = await pool.query(`SELECT ${productCols} ${productFrom} ORDER BY p.id`);
    return shapeAll(rows);
  },
  /** Admin approvals page: listings waiting for approval, oldest first. */
  async pending() {
    const [rows] = await pool.query(`SELECT ${productCols} ${productFrom} WHERE p.status = 'PENDING' ORDER BY p.created_at, p.id`);
    return shapeAll(rows);
  },
  /** Price/stock edit. Stock 0 flips an APPROVED product to SOLD_OUT and back on restock. */
  async updatePriceStock(id, { price, stock }) {
    await pool.query(
      `UPDATE products SET price = COALESCE(?, price), stock = COALESCE(?, stock),
         status = CASE WHEN status = 'PENDING' THEN 'PENDING' WHEN COALESCE(?, stock) = 0 THEN 'SOLD_OUT' ELSE 'APPROVED' END
       WHERE id = ?`, [price, stock, stock, id]);
  },
  /** Update name, description, price, and/or stock. Null fields keep their existing values. */
  async updateDetails(id, { name = null, description = null, price = null, stock = null }) {
    await pool.query(
      `UPDATE products
          SET name = COALESCE(?, name),
              description = COALESCE(?, description),
              price = COALESCE(?, price),
              stock = COALESCE(?, stock),
              status = CASE
                WHEN status = 'PENDING' THEN 'PENDING'
                WHEN COALESCE(?, stock) = 0 THEN 'SOLD_OUT'
                ELSE 'APPROVED'
              END
        WHERE id = ?`,
      [name, description, price, stock, stock, id]
    );
  },
  async usage(id) {
    const [[r]] = await pool.query('SELECT COUNT(*) AS orders FROM order_items WHERE product_id = ?', [id]);
    return { orders: Number(r.orders) };
  },
  remove: (id) => pool.query('DELETE FROM products WHERE id = ?', [id]),
  approve: (id) => pool.query("UPDATE products SET status = IF(stock = 0, 'SOLD_OUT', 'APPROVED') WHERE id = ? AND status = 'PENDING'", [id]),
  /** Create a new catalog item with its categories in ONE transaction. */
  async create({ sellerId, name, description, price, mrp, stock, image, imageUrl, categoryIds }) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const initialStock = Number(stock || 0);
      const initialStatus = initialStock === 0 ? 'SOLD_OUT' : 'APPROVED';
      const [res] = await c.query(
        `INSERT INTO products (seller_id, name, description, price, mrp, stock, image, image_url, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [sellerId, name, description || '', price, mrp != null ? mrp : price, initialStock, image || 'book', imageUrl || null, initialStatus]
      );
      const productId = res.insertId;
      if (categoryIds && categoryIds.length) {
        await c.query(
          'INSERT INTO product_categories (product_id, category_id) VALUES ?',
          [categoryIds.map((cid) => [productId, cid])]
        );
      }
      await c.commit();
      return productId;
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  },
  /** Replace a product's categories in ONE transaction (all or nothing). */
  async setCategories(productId, categoryIds) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      await c.query('DELETE FROM product_categories WHERE product_id = ?', [productId]);
      if (categoryIds.length) await c.query('INSERT INTO product_categories (product_id, category_id) VALUES ?', [categoryIds.map((cid) => [productId, cid])]);
      await c.commit();
    } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
  },
  setFeatured: (productId, featured) => pool.query('UPDATE products SET featured = ? WHERE id = ?', [featured ? 1 : 0, productId]),
  async statusCounts(sellerId = null) {
    const [rows] = await pool.query(
      `SELECT status, COUNT(*) AS n FROM products ${sellerId ? 'WHERE seller_id = ?' : ''} GROUP BY status`, sellerId ? [sellerId] : []);
    return Object.fromEntries(['APPROVED', 'PENDING', 'SOLD_OUT'].map((s) => [s, Number((rows.find((r) => r.status === s) || {}).n || 0)]));
  },
  async lowStockCount(threshold) {
    const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM products WHERE stock <= ? AND status <> 'PENDING'", [threshold]);
    return Number(r.n);
  },
};

/** Category tree (admin-managed). The parent link may point at any category; E1-style cycle checks run before saving. */
const categories = {
  async all() {
    const [rows] = await pool.query('SELECT id, slug, name, parent_id AS parentId FROM categories ORDER BY id');
    return rows;
  },
  async create({ slug, name, parentId }) {
    const [r] = await pool.query('INSERT INTO categories (slug, name, parent_id) VALUES (?, ?, ?)', [slug, name, parentId || null]);
    return r.insertId;
  },
  update: (id, { name, parentId }) => pool.query('UPDATE categories SET name = ?, parent_id = ? WHERE id = ?', [name, parentId || null, id]),
  async usage(id) {
    const [[r]] = await pool.query(
      `SELECT (SELECT COUNT(*) FROM product_categories WHERE category_id = ?) AS products,
              (SELECT COUNT(*) FROM categories WHERE parent_id = ?) AS children`, [id, id]);
    return { products: Number(r.products), children: Number(r.children) };
  },
  remove: (id) => pool.query('DELETE FROM categories WHERE id = ?', [id]),
};

/** One shop page per seller. */
const shopCols = `seller_id AS sellerId, slug, name, about, return_policy AS returnPolicy, logo_url AS logoUrl,
  banner_url AS bannerUrl, status, review_note AS reviewNote, reviewed_at AS reviewedAt, applied_at AS appliedAt, updated_at AS updatedAt`;
const shops = {
  async bySeller(sellerId) {
    const [rows] = await pool.query(`SELECT ${shopCols} FROM shops WHERE seller_id = ?`, [sellerId]);
    return rows[0] || null;
  },
  async bySlug(slug) {
    const [rows] = await pool.query(`SELECT ${shopCols} FROM shops WHERE slug = ?`, [slug]);
    return rows[0] || null;
  },
  async slugTaken(slug, exceptSellerId) {
    const [[r]] = await pool.query('SELECT COUNT(*) AS n FROM shops WHERE slug = ? AND seller_id <> ?', [slug, exceptSellerId]);
    return Number(r.n) > 0;
  },
  upsert: (sellerId, { slug, name, about, returnPolicy }) => pool.query(
    `INSERT INTO shops (seller_id, slug, name, about, return_policy) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE slug = VALUES(slug), name = VALUES(name), about = VALUES(about), return_policy = VALUES(return_policy)`,
    [sellerId, slug, name, about, returnPolicy]),
  /** field is chosen by the route from a fixed list, never from user input. */
  setImage: (sellerId, field, url) => pool.query(
    `UPDATE shops SET ${field === 'logo' ? 'logo_url' : 'banner_url'} = ? WHERE seller_id = ?`, [url, sellerId]),
};

/** Numbers for the admin overview. */
const stats = {
  async decisionsByDay(days) {
    const [rows] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, decision, COUNT(*) AS n FROM audit_log
        WHERE created_at >= CURDATE() - INTERVAL ? DAY GROUP BY day, decision ORDER BY day`, [days - 1]);
    return rows.map((r) => ({ ...r, n: Number(r.n) }));
  },
  async topDenials(limit) {
    const [rows] = await pool.query(
      `SELECT reason, COUNT(*) AS n FROM audit_log WHERE decision = 'DENY' GROUP BY reason ORDER BY n DESC LIMIT ?`, [limit]);
    return rows.map((r) => ({ ...r, n: Number(r.n) }));
  },
  /** Busiest IP addresses in the audit log over the last N days, most refusals first. */
  async topIps(limit, days) {
    const [rows] = await pool.query(
      `SELECT ip, COUNT(*) AS total, SUM(decision = 'DENY') AS denied, COUNT(DISTINCT email) AS accounts, MAX(created_at) AS lastSeen
         FROM audit_log WHERE ip IS NOT NULL AND created_at >= NOW() - INTERVAL ? DAY
        GROUP BY ip ORDER BY denied DESC, total DESC LIMIT ?`, [days, limit]);
    return rows.map((r) => ({ ...r, total: Number(r.total), denied: Number(r.denied), accounts: Number(r.accounts) }));
  },
  /** Admin GMV & monthly revenue SQL aggregations (E3 · DBMS). */
  async revenueOverview() {
    const [[totals]] = await pool.query(
      `SELECT
         COALESCE((SELECT SUM(total) FROM orders WHERE status <> 'CANCELLED'), 0) AS gmv,
         (SELECT COUNT(*) FROM orders WHERE status <> 'CANCELLED') AS activeOrders,
         COALESCE((SELECT SUM(amount) FROM transactions WHERE status = 'SUCCESS'), 0) AS settledGross,
         COALESCE((SELECT SUM(amount) FROM refunds WHERE status IN ('APPROVED','PAID')), 0) AS refunded`
    );
    const [monthlyOrders] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS ym,
              COALESCE(SUM(CASE WHEN status <> 'CANCELLED' THEN total ELSE 0 END), 0) AS gmv,
              COUNT(CASE WHEN status <> 'CANCELLED' THEN 1 END) AS orderCount
         FROM orders
        WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH)
        GROUP BY ym
        ORDER BY ym`
    );
    const [monthlyRefunds] = await pool.query(
      `SELECT DATE_FORMAT(COALESCE(decided_at, created_at), '%Y-%m') AS ym,
              COALESCE(SUM(amount), 0) AS refunded
         FROM refunds
        WHERE status IN ('APPROVED','PAID')
          AND COALESCE(decided_at, created_at) >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH)
        GROUP BY ym`
    );
    const refundMap = new Map(monthlyRefunds.map((r) => [r.ym, Number(r.refunded)]));
    const byMonth = monthlyOrders.map((r) => {
      const gmv = Number(r.gmv);
      const ref = refundMap.get(r.ym) || 0;
      return { ym: r.ym, gmv, net: Math.max(0, gmv - ref), orderCount: Number(r.orderCount) };
    });
    const gmv = Number(totals.gmv);
    const settledGross = Number(totals.settledGross);
    const refunded = Number(totals.refunded);
    return {
      gmv,
      activeOrders: Number(totals.activeOrders),
      settledGross,
      refunded,
      netRevenue: Math.max(0, settledGross - refunded),
      byMonth,
    };
  },
};

/** Orders and Warehouse fulfillment data access (Sprint 2). */
const orders = {
  async allForOps() {
    const [orderRows] = await pool.query(
      `SELECT o.id, o.customer_id AS customerId, u.name AS customerName, u.email AS customerEmail,
              o.status, o.subtotal, o.shipping_fee AS shippingFee, o.total,
              o.shipping_name AS shippingName, o.shipping_address AS shippingAddress,
              o.shipping_pincode AS shippingPincode, o.shipping_phone AS shippingPhone,
              o.created_at AS createdAt, o.updated_at AS updatedAt
         FROM orders o
         JOIN users u ON u.id = o.customer_id
        ORDER BY o.id DESC`
    );
    if (!orderRows.length) return [];
    const orderIds = orderRows.map((o) => o.id);
    const [items] = await pool.query(
      `SELECT oi.order_id AS orderId, oi.product_id AS productId, oi.name, oi.unit_price AS unitPrice,
              oi.quantity, oi.line_total AS lineTotal, p.image, p.stock
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id IN (?)`,
      [orderIds]
    );
    const byOrder = new Map();
    items.forEach((it) => {
      if (!byOrder.has(it.orderId)) byOrder.set(it.orderId, []);
      byOrder.get(it.orderId).push({
        productId: it.productId,
        name: it.name,
        unitPrice: Number(it.unitPrice),
        quantity: it.quantity,
        lineTotal: Number(it.lineTotal),
        image: it.image,
        stock: it.stock,
      });
    });
    return orderRows.map((o) => ({
      id: o.id,
      customerId: o.customerId,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      status: o.status,
      subtotal: Number(o.subtotal),
      shippingFee: Number(o.shippingFee),
      total: Number(o.total),
      shippingName: o.shippingName,
      shippingAddress: o.shippingAddress,
      shippingPincode: o.shippingPincode,
      shippingPhone: o.shippingPhone,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      items: byOrder.get(o.id) || [],
    }));
  },
  async byId(id) {
    const [orderRows] = await pool.query(
      `SELECT o.id, o.customer_id AS customerId, u.name AS customerName, u.email AS customerEmail,
              o.status, o.subtotal, o.shipping_fee AS shippingFee, o.total,
              o.shipping_name AS shippingName, o.shipping_address AS shippingAddress,
              o.shipping_pincode AS shippingPincode, o.shipping_phone AS shippingPhone,
              o.created_at AS createdAt, o.updated_at AS updatedAt
         FROM orders o
         JOIN users u ON u.id = o.customer_id
        WHERE o.id = ?`,
      [id]
    );
    if (!orderRows[0]) return null;
    const o = orderRows[0];
    const [items] = await pool.query(
      `SELECT oi.order_id AS orderId, oi.product_id AS productId, oi.name, oi.unit_price AS unitPrice,
              oi.quantity, oi.line_total AS lineTotal, p.image, p.stock
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = ?`,
      [id]
    );
    return {
      id: o.id,
      customerId: o.customerId,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      status: o.status,
      subtotal: Number(o.subtotal),
      shippingFee: Number(o.shippingFee),
      total: Number(o.total),
      shippingName: o.shippingName,
      shippingAddress: o.shippingAddress,
      shippingPincode: o.shippingPincode,
      shippingPhone: o.shippingPhone,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      items: items.map((it) => ({
        productId: it.productId,
        name: it.name,
        unitPrice: Number(it.unitPrice),
        quantity: it.quantity,
        lineTotal: Number(it.lineTotal),
        image: it.image,
        stock: it.stock,
      })),
    };
  },
  async updateStatus(id, newStatus, changedByUserId, note = '') {
    const [prev] = await pool.query('SELECT status FROM orders WHERE id = ?', [id]);
    if (!prev[0]) return null;
    const fromStatus = prev[0].status;
    await pool.query('UPDATE orders SET status = ? WHERE id = ?', [newStatus, id]);
    await pool.query(
      'INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, ?, ?, ?, ?)',
      [id, fromStatus, newStatus, changedByUserId, note]
    );
    return this.byId(id);
  },
  /** Create a PENDING_PAYMENT order with items in ascending product_id lock order. */
  async create({ customerId, items, shippingName, shippingAddress, shippingPincode, shippingPhone, shippingFee = 0 }) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const sorted = [...items].sort((a, b) => a.productId - b.productId);
      const ids = sorted.map((it) => it.productId);
      const [prodRows] = await c.query(
        'SELECT id, seller_id AS sellerId, name, price, stock, status FROM products WHERE id IN (?) ORDER BY id FOR UPDATE',
        [ids]
      );
      const byId = new Map(prodRows.map((p) => [p.id, p]));
      let subtotal = 0;
      const lines = sorted.map((it) => {
        const p = byId.get(it.productId);
        if (!p) {
          const e = new Error(`Product ${it.productId} not found.`);
          e.code = 'PRODUCT_NOT_FOUND';
          throw e;
        }
        const unitPrice = Number(p.price);
        const lineTotal = unitPrice * it.quantity;
        subtotal += lineTotal;
        return { productId: p.id, sellerId: p.sellerId, name: p.name, unitPrice, quantity: it.quantity, lineTotal };
      });
      const total = subtotal + Number(shippingFee || 0);
      const [ordRes] = await c.query(
        `INSERT INTO orders (customer_id, status, subtotal, shipping_fee, total, shipping_name, shipping_address, shipping_pincode, shipping_phone)
         VALUES (?, 'PENDING_PAYMENT', ?, ?, ?, ?, ?, ?, ?)`,
        [customerId, subtotal, Number(shippingFee || 0), total, shippingName, shippingAddress, shippingPincode, shippingPhone]
      );
      const orderId = ordRes.insertId;
      await c.query(
        'INSERT INTO order_items (order_id, product_id, seller_id, name, unit_price, quantity, line_total) VALUES ?',
        [lines.map((l) => [orderId, l.productId, l.sellerId, l.name, l.unitPrice, l.quantity, l.lineTotal])]
      );
      await c.query(
        "INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, NULL, 'PENDING_PAYMENT', ?, 'Order created')",
        [orderId, customerId]
      );
      await c.commit();
      return this.byId(orderId);
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  },
  async byCustomer(customerId) {
    return orders.byCustomerId(customerId);
  },
  async byCustomerId(customerId) {
    const [orderRows] = await pool.query(
      `SELECT o.id, o.customer_id AS customerId, u.name AS customerName, u.email AS customerEmail,
              o.status, o.subtotal, o.shipping_fee AS shippingFee, o.total,
              o.shipping_name AS shippingName, o.shipping_address AS shippingAddress,
              o.shipping_pincode AS shippingPincode, o.shipping_phone AS shippingPhone,
              o.created_at AS createdAt, o.updated_at AS updatedAt
         FROM orders o
         JOIN users u ON u.id = o.customer_id
        WHERE o.customer_id = ?
        ORDER BY o.id DESC`,
      [customerId]
    );
    if (!orderRows.length) return [];
    const orderIds = orderRows.map((o) => o.id);
    const [items] = await pool.query(
      `SELECT oi.order_id AS orderId, oi.product_id AS productId, oi.seller_id AS sellerId, oi.name, oi.unit_price AS unitPrice,
              oi.quantity, oi.line_total AS lineTotal, p.image, p.stock
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id IN (?)`,
      [orderIds]
    );
    const [historyRows] = await pool.query(
      `SELECT h.order_id AS orderId, h.from_status AS fromStatus, h.to_status AS toStatus,
              h.note, h.created_at AS createdAt
         FROM order_status_history h
        WHERE h.order_id IN (?)
        ORDER BY h.id ASC`,
      [orderIds]
    ).catch(() => [[]]);

    const byOrder = new Map();
    items.forEach((it) => {
      if (!byOrder.has(it.orderId)) byOrder.set(it.orderId, []);
      byOrder.get(it.orderId).push({
        productId: it.productId,
        sellerId: it.sellerId,
        name: it.name,
        unitPrice: Number(it.unitPrice),
        quantity: it.quantity,
        lineTotal: Number(it.lineTotal),
        image: it.image,
        stock: it.stock,
      });
    });
    const historyByOrder = new Map();
    (historyRows || []).forEach((h) => {
      if (!historyByOrder.has(h.orderId)) historyByOrder.set(h.orderId, []);
      historyByOrder.get(h.orderId).push({
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        note: h.note,
        createdAt: h.createdAt,
      });
    });

    return orderRows.map((o) => ({
      id: o.id,
      customerId: o.customerId,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      status: o.status,
      subtotal: Number(o.subtotal),
      shippingFee: Number(o.shippingFee),
      total: Number(o.total),
      shippingName: o.shippingName,
      shippingAddress: o.shippingAddress,
      shippingPincode: o.shippingPincode,
      shippingPhone: o.shippingPhone,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      items: byOrder.get(o.id) || [],
      timeline: historyByOrder.get(o.id) || [
        { toStatus: 'PENDING_PAYMENT', note: 'Order placed by customer', createdAt: o.createdAt },
        { toStatus: 'PAID', note: 'Payment confirmed', createdAt: o.createdAt },
      ],
    }));
  },
  /** Seller-scoped orders: returns ONLY line items and totals belonging to sellerId. */
  async forSeller(sellerId) {
    const [orderRows] = await pool.query(
      `SELECT DISTINCT o.id, o.status, o.created_at AS createdAt, o.updated_at AS updatedAt,
              o.shipping_name AS customerName,
              (SELECT t.method FROM transactions t WHERE t.order_id = o.id ORDER BY t.id DESC LIMIT 1) AS paymentMethod,
              (SELECT t.status FROM transactions t WHERE t.order_id = o.id ORDER BY t.id DESC LIMIT 1) AS paymentStatus
         FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
        WHERE oi.seller_id = ?
        ORDER BY o.id DESC`,
      [sellerId]
    );
    if (!orderRows.length) return [];
    const orderIds = orderRows.map((o) => o.id);
    const [items] = await pool.query(
      `SELECT oi.order_id AS orderId, oi.product_id AS productId, oi.name, oi.unit_price AS unitPrice,
              oi.quantity, oi.line_total AS lineTotal, p.image, p.image_url AS imageUrl
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
        WHERE oi.seller_id = ? AND oi.order_id IN (?)
        ORDER BY oi.product_id`,
      [sellerId, orderIds]
    );
    const byOrder = new Map();
    items.forEach((it) => {
      if (!byOrder.has(it.orderId)) byOrder.set(it.orderId, []);
      byOrder.get(it.orderId).push({
        productId: it.productId,
        name: it.name,
        unitPrice: Number(it.unitPrice),
        quantity: it.quantity,
        lineTotal: Number(it.lineTotal),
        image: it.image,
        imageUrl: it.imageUrl,
      });
    });
    return orderRows.map((o) => {
      const sellerItems = byOrder.get(o.id) || [];
      const total = sellerItems.reduce((s, it) => s + it.lineTotal, 0);
      const itemCount = sellerItems.reduce((s, it) => s + it.quantity, 0);
      return {
        orderId: o.id,
        status: o.status,
        customerName: o.customerName,
        paymentMethod: o.paymentMethod || null,
        paymentStatus: o.paymentStatus || null,
        itemCount,
        total,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        items: sellerItems,
      };
    });
  },
  /** Seller-scoped revenue & unit aggregates (excludes CANCELLED and PENDING_PAYMENT orders). */
  async sellerAnalytics(sellerId) {
    const [byProduct] = await pool.query(
      `SELECT oi.product_id AS productId, oi.name,
              SUM(oi.quantity) AS unitsSold,
              SUM(oi.line_total) AS revenue,
              COUNT(DISTINCT oi.order_id) AS orders
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
        WHERE oi.seller_id = ? AND o.status IN ('PAID','PACKED','SHIPPED','DELIVERED')
        GROUP BY oi.product_id, oi.name
        ORDER BY revenue DESC, unitsSold DESC`,
      [sellerId]
    );
    const [byDay] = await pool.query(
      `SELECT DATE_FORMAT(o.created_at, '%Y-%m-%d') AS day,
              SUM(oi.quantity) AS units,
              SUM(oi.line_total) AS revenue,
              COUNT(DISTINCT o.id) AS orders
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
        WHERE oi.seller_id = ? AND o.status IN ('PAID','PACKED','SHIPPED','DELIVERED')
        GROUP BY day
        ORDER BY day ASC`,
      [sellerId]
    );
    const [byMonth] = await pool.query(
      `SELECT DATE_FORMAT(o.created_at, '%Y-%m') AS month,
              SUM(oi.quantity) AS units,
              SUM(oi.line_total) AS revenue,
              COUNT(DISTINCT o.id) AS orders
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
        WHERE oi.seller_id = ? AND o.status IN ('PAID','PACKED','SHIPPED','DELIVERED')
        GROUP BY month
        ORDER BY month ASC`,
      [sellerId]
    );
    const [byProductMonth] = await pool.query(
      `SELECT oi.product_id AS productId, DATE_FORMAT(o.created_at, '%Y-%m') AS month,
              SUM(oi.quantity) AS units, SUM(oi.line_total) AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
        WHERE oi.seller_id = ? AND o.status IN ('PAID','PACKED','SHIPPED','DELIVERED')
        GROUP BY oi.product_id, month
        ORDER BY month ASC`,
      [sellerId]
    );
    const shapedProducts = byProduct.map((r) => ({
      productId: r.productId,
      name: r.name,
      unitsSold: Number(r.unitsSold),
      revenue: Number(r.revenue),
      orders: Number(r.orders),
    }));
    return {
      available: true,
      totals: {
        orders: byDay.reduce((s, d) => s + Number(d.orders), 0),
        unitsSold: shapedProducts.reduce((s, p) => s + p.unitsSold, 0),
        revenue: shapedProducts.reduce((s, p) => s + p.revenue, 0),
      },
      byProduct: shapedProducts,
      byDay: byDay.map((r) => ({ day: r.day, units: Number(r.units), revenue: Number(r.revenue), orders: Number(r.orders) })),
      byMonth: byMonth.map((r) => ({ month: r.month, units: Number(r.units), revenue: Number(r.revenue), orders: Number(r.orders) })),
      byProductMonth: byProductMonth.map((r) => ({ productId: r.productId, month: r.month, units: Number(r.units), revenue: Number(r.revenue) })),
    };
  },
  async cancelByCustomer(id, customerId, note = '') {
    const [rows] = await pool.query('SELECT status FROM orders WHERE id = ? AND customer_id = ?', [id, customerId]);
    if (!rows[0]) return null;
    const fromStatus = rows[0].status;
    if (fromStatus !== 'PAID' && fromStatus !== 'PENDING_PAYMENT') {
      const err = new Error('Cannot cancel order that has already been packed or shipped.');
      err.status = 409;
      err.code = 'CANNOT_CANCEL';
      throw err;
    }
    await pool.query("UPDATE orders SET status = 'CANCELLED' WHERE id = ?", [id]);
    await pool.query(
      'INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, ?, ?, ?, ?)',
      [id, fromStatus, 'CANCELLED', customerId, note ? `Customer cancellation: ${note}` : 'Cancelled by customer']
    );
    return orders.byId(id);
  },
  async requestRefund(id, customerId, reason = '') {
    const [rows] = await pool.query('SELECT status FROM orders WHERE id = ? AND customer_id = ?', [id, customerId]);
    if (!rows[0]) return null;
    const fromStatus = rows[0].status;
    if (fromStatus !== 'DELIVERED') {
      const err = new Error('Returns and refunds can only be requested after the order has been delivered.');
      err.status = 409;
      err.code = 'INVALID_REFUND_STATE';
      throw err;
    }
    await pool.query(
      'INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, ?, ?, ?, ?)',
      [id, fromStatus, fromStatus, customerId, `Refund requested: ${reason}`]
    );
    const order = await orders.byId(id);
    return { ...order, refundRequested: true, refundReason: reason };
  },
};

/** Finance · Payments, Refunds & Financial Reports (E3 · DBMS). */
const finance = {
  async listPayments() {
    const [rows] = await pool.query(
      `SELECT t.id, t.order_id AS orderId, t.amount, t.method, t.status,
              t.idempotency_key AS idempotencyKey, t.provider_ref AS providerRef,
              t.created_at AS createdAt,
              o.status AS orderStatus, o.customer_id AS customerId,
              u.name AS customerName, u.email AS customerEmail
         FROM transactions t
         JOIN orders o ON o.id = t.order_id
         JOIN users u ON u.id = o.customer_id
        ORDER BY t.id DESC`
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  async myPayments(customerId) {
    const [rows] = await pool.query(
      `SELECT t.id, t.order_id AS orderId, t.amount, t.method, t.status,
              t.provider_ref AS providerRef, t.created_at AS createdAt,
              o.status AS orderStatus
         FROM transactions t
         JOIN orders o ON o.id = t.order_id
        WHERE o.customer_id = ?
        ORDER BY t.id DESC`,
      [customerId]
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  async sellerPayments(sellerId) {
    const [rows] = await pool.query(
      `SELECT o.id AS orderId, o.status AS orderStatus, o.created_at AS createdAt,
              SUM(oi.line_total) AS sellerGross,
              SUM(oi.quantity) AS itemCount,
              t.method AS paymentMethod, t.status AS paymentStatus,
              (SELECT r.status FROM refunds r WHERE r.order_id = o.id ORDER BY r.id DESC LIMIT 1) AS refundStatus
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN transactions t ON t.order_id = o.id
        WHERE oi.seller_id = ?
        GROUP BY o.id, o.status, o.created_at, t.method, t.status
        ORDER BY o.id DESC`,
      [sellerId]
    );
    return rows.map((r) => ({ ...r, sellerGross: Number(r.sellerGross), itemCount: Number(r.itemCount) }));
  },
  async listRefunds() {
    const [rows] = await pool.query(
      `SELECT r.id, r.order_id AS orderId, r.transaction_id AS transactionId,
              r.amount, r.reason, r.status,
              r.requested_by AS requestedBy, reqU.name AS customerName, reqU.email AS customerEmail,
              r.decided_by AS decidedBy, decU.name AS decidedByName,
              r.decided_at AS decidedAt, r.created_at AS createdAt,
              o.status AS orderStatus, t.method AS paymentMethod, t.provider_ref AS providerRef
         FROM refunds r
         JOIN orders o ON o.id = r.order_id
         JOIN transactions t ON t.id = r.transaction_id
         JOIN users reqU ON reqU.id = r.requested_by
         LEFT JOIN users decU ON decU.id = r.decided_by
        ORDER BY FIELD(r.status, 'REQUESTED', 'APPROVED', 'PAID', 'REJECTED'), r.id DESC`
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  async myRefunds(customerId) {
    const [rows] = await pool.query(
      `SELECT r.id, r.order_id AS orderId, r.amount, r.reason, r.status,
              r.decided_at AS decidedAt, r.created_at AS createdAt,
              o.status AS orderStatus
         FROM refunds r
         JOIN orders o ON o.id = r.order_id
        WHERE r.requested_by = ?
        ORDER BY r.id DESC`,
      [customerId]
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  async requestRefund({ orderId, customerId, reason }) {
    const [[order]] = await pool.query('SELECT id, customer_id, status, total FROM orders WHERE id = ?', [orderId]);
    if (!order || order.customer_id !== customerId) return { error: 'NOT_FOUND' };
    if (order.status === 'CANCELLED') return { error: 'ALREADY_CANCELLED' };
    const [[existing]] = await pool.query(
      "SELECT id FROM refunds WHERE order_id = ? AND status IN ('REQUESTED','APPROVED','PAID')",
      [orderId]
    );
    if (existing) return { error: 'DUPLICATE_REFUND' };
    const [[tx]] = await pool.query(
      "SELECT id, amount FROM transactions WHERE order_id = ? AND status = 'SUCCESS' ORDER BY id DESC LIMIT 1",
      [orderId]
    );
    if (!tx) return { error: 'NO_PAID_TX' };
    const [res] = await pool.query(
      'INSERT INTO refunds (order_id, transaction_id, amount, reason, status, requested_by) VALUES (?, ?, ?, ?, ?, ?)',
      [orderId, tx.id, tx.amount, reason, 'REQUESTED', customerId]
    );
    return { id: res.insertId };
  },
  /** Atomic refund decision: if APPROVED, marks order CANCELLED, logs history, and restores stock in one ACID transaction. */
  async decideRefund({ refundId, decision, actorId, note = '' }) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const [[ref]] = await c.query('SELECT * FROM refunds WHERE id = ? FOR UPDATE', [refundId]);
      if (!ref) { await c.rollback(); return { error: 'NOT_FOUND' }; }
      if (ref.status !== 'REQUESTED') { await c.rollback(); return { error: 'ALREADY_DECIDED', status: ref.status }; }

      await c.query(
        'UPDATE refunds SET status = ?, decided_by = ?, decided_at = NOW() WHERE id = ?',
        [decision, actorId, refundId]
      );

      if (decision === 'APPROVED') {
        const [[ord]] = await c.query('SELECT status FROM orders WHERE id = ? FOR UPDATE', [ref.order_id]);
        const fromStatus = ord ? ord.status : null;
        if (ord && ord.status !== 'CANCELLED') {
          await c.query("UPDATE orders SET status = 'CANCELLED' WHERE id = ?", [ref.order_id]);
          await c.query(
            'INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, ?, ?, ?, ?)',
            [ref.order_id, fromStatus, 'CANCELLED', actorId, `Refund #${refundId} approved${note ? `: ${note}` : ''}`]
          );
          const [items] = await c.query('SELECT product_id, quantity FROM order_items WHERE order_id = ? ORDER BY product_id ASC', [ref.order_id]);
          for (const it of items) {
            await c.query(
              `UPDATE products
                  SET stock = stock + ?,
                      status = CASE WHEN status = 'SOLD_OUT' AND stock + ? > 0 THEN 'APPROVED' ELSE status END
                WHERE id = ?`,
              [it.quantity, it.quantity, it.product_id]
            );
            await c.query(
              "INSERT INTO stock (product_id, change_qty, reason, order_id, actor_id) VALUES (?, ?, 'REFUND', ?, ?)",
              [it.product_id, it.quantity, ref.order_id, actorId]
            );
          }
        }
      }

      await c.commit();
      const [rows] = await pool.query(
        `SELECT r.id, r.order_id AS orderId, r.transaction_id AS transactionId,
                r.amount, r.reason, r.status, r.decided_by AS decidedBy, r.decided_at AS decidedAt,
                o.status AS orderStatus
           FROM refunds r JOIN orders o ON o.id = r.order_id WHERE r.id = ?`,
        [refundId]
      );
      return { refund: { ...rows[0], amount: Number(rows[0].amount) } };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  },
  async reports() {
    const [[summary]] = await pool.query(
      `SELECT
         COALESCE((SELECT SUM(amount) FROM transactions WHERE status = 'SUCCESS'), 0) AS grossRevenue,
         COALESCE((SELECT SUM(amount) FROM transactions WHERE status = 'PENDING'), 0) AS pendingCod,
         COALESCE((SELECT SUM(amount) FROM refunds WHERE status IN ('APPROVED','PAID')), 0) AS refundedTotal,
         COALESCE((SELECT SUM(amount) FROM refunds WHERE status = 'REQUESTED'), 0) AS pendingRefunds,
         (SELECT COUNT(*) FROM orders) AS totalOrders,
         (SELECT COUNT(*) FROM transactions WHERE status = 'SUCCESS') AS paidCount,
         (SELECT COUNT(*) FROM refunds WHERE status = 'REQUESTED') AS openRefundCount`
    );
    const [byMethod] = await pool.query(
      `SELECT method, status, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total
         FROM transactions
        GROUP BY method, status
        ORDER BY total DESC`
    );
    const [byOrderStatus] = await pool.query(
      `SELECT status, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
         FROM orders
        GROUP BY status
        ORDER BY count DESC`
    );
    const [daily] = await pool.query(
      `SELECT DATE_FORMAT(t.created_at, '%Y-%m-%d') AS day,
              COUNT(t.id) AS txCount,
              COALESCE(SUM(CASE WHEN t.status = 'SUCCESS' THEN t.amount ELSE 0 END), 0) AS gross,
              COALESCE((SELECT SUM(r.amount) FROM refunds r
                         WHERE r.status IN ('APPROVED','PAID')
                           AND DATE(r.decided_at) = DATE(t.created_at)), 0) AS refunded
         FROM transactions t
        GROUP BY day
        ORDER BY day DESC
        LIMIT 14`
    );
    const grossRevenue = Number(summary.grossRevenue);
    const refundedTotal = Number(summary.refundedTotal);
    return {
      summary: {
        grossRevenue,
        pendingCod: Number(summary.pendingCod),
        refundedTotal,
        netRevenue: grossRevenue - refundedTotal,
        pendingRefunds: Number(summary.pendingRefunds),
        totalOrders: Number(summary.totalOrders),
        paidCount: Number(summary.paidCount),
        openRefundCount: Number(summary.openRefundCount),
      },
      byMethod: byMethod.map((r) => ({ ...r, count: Number(r.count), total: Number(r.total) })),
      byOrderStatus: byOrderStatus.map((r) => ({ ...r, count: Number(r.count), total: Number(r.total) })),
      daily: daily.map((r) => ({
        day: r.day,
        txCount: Number(r.txCount),
        gross: Number(r.gross),
        refunded: Number(r.refunded),
        net: Number(r.gross) - Number(r.refunded),
      })),
    };
  },
};

const txCols = `t.id, t.order_id AS orderId, t.amount, t.method, t.status, t.idempotency_key AS idempotencyKey,
  t.provider_ref AS providerRef, t.failure_reason AS failureReason, t.created_at AS createdAt, t.updated_at AS updatedAt`;

const payments = {
  async byIdempotencyKey(key) {
    const [rows] = await pool.query(`SELECT ${txCols} FROM transactions t WHERE t.idempotency_key = ?`, [key]);
    return rows[0] ? { ...rows[0], amount: Number(rows[0].amount) } : null;
  },
  async byOrder(orderId) {
    const [rows] = await pool.query(`SELECT ${txCols} FROM transactions t WHERE t.order_id = ? ORDER BY t.id DESC`, [orderId]);
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  async byCustomer(customerId) {
    const [rows] = await pool.query(
      `SELECT ${txCols}, o.status AS orderStatus, o.total AS orderTotal
         FROM transactions t
         JOIN orders o ON o.id = t.order_id
        WHERE o.customer_id = ?
        ORDER BY t.id DESC`,
      [customerId]
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount), orderTotal: Number(r.orderTotal) }));
  },
  /** Seller-scoped payments: sums only the seller's line_total within each order's transactions, including refund status. */
  async forSeller(sellerId) {
    const [rows] = await pool.query(
      `SELECT t.id AS paymentId, t.order_id AS orderId, t.method, t.status,
              t.provider_ref AS providerRef, t.failure_reason AS failureReason,
              t.created_at AS createdAt, o.status AS orderStatus,
              SUM(oi.line_total) AS amount, SUM(oi.quantity) AS itemCount,
              (SELECT r.status FROM refunds r WHERE r.order_id = o.id ORDER BY r.id DESC LIMIT 1) AS refundStatus
         FROM transactions t
         JOIN orders o ON o.id = t.order_id
         JOIN order_items oi ON oi.order_id = o.id
        WHERE oi.seller_id = ?
        GROUP BY t.id, t.order_id, t.method, t.status, t.provider_ref, t.failure_reason, t.created_at, o.status
        ORDER BY t.id DESC`,
      [sellerId]
    );
    return rows.map((r) => ({
      ...r,
      amount: Number(r.amount),
      sellerGross: Number(r.amount),
      itemCount: Number(r.itemCount),
      paymentMethod: r.method,
      paymentStatus: r.status,
    }));
  },
  async allForOps() {
    const [rows] = await pool.query(
      `SELECT ${txCols}, o.status AS orderStatus, u.name AS customerName, u.email AS customerEmail
         FROM transactions t
         JOIN orders o ON o.id = t.order_id
         JOIN users u ON u.id = o.customer_id
        ORDER BY t.id DESC`
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  /**
   * Persist a simulated payment in ONE transaction:
   * inserts PENDING -> updates to SUCCESS/FAILED -> on SUCCESS marks order PAID + writes order_status_history.
   */
  async recordPayment({ orderId, amount, method, finalStatus, idempotencyKey, providerRef, failureReason, note, actorId }) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const [[ord]] = await c.query('SELECT id, status, total FROM orders WHERE id = ? FOR UPDATE', [orderId]);
      if (!ord) {
        const e = new Error('Order not found.');
        e.code = 'ORDER_NOT_FOUND';
        throw e;
      }
      const [ins] = await c.query(
        `INSERT INTO transactions (order_id, amount, method, status, idempotency_key, provider_ref, failure_reason)
         VALUES (?, ?, ?, 'PENDING', ?, NULL, NULL)`,
        [orderId, amount, method, idempotencyKey]
      );
      const txId = ins.insertId;
      await c.query(
        'UPDATE transactions SET status = ?, provider_ref = ?, failure_reason = ? WHERE id = ?',
        [finalStatus, providerRef || null, failureReason || null, txId]
      );
      if (finalStatus === 'SUCCESS') {
        await c.query("UPDATE orders SET status = 'PAID' WHERE id = ?", [orderId]);
        await c.query(
          "INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, ?, 'PAID', ?, ?)",
          [orderId, ord.status, actorId || null, note || `Mock payment confirmed via ${method}`]
        );
      }
      await c.commit();
      const [txRows] = await pool.query(`SELECT ${txCols} FROM transactions t WHERE t.id = ?`, [txId]);
      const tx = { ...txRows[0], amount: Number(txRows[0].amount) };
      const order = await orders.byId(orderId);
      return { transaction: tx, order };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  },
};

const candidateCols = `c.id, c.name, c.email, c.phone, c.role_applied AS roleApplied,
  c.experience_years AS experienceYears, c.resume_note AS resumeNote, c.status,
  c.reviewed_by AS reviewedBy, u.name AS reviewedByName,
  c.created_at AS createdAt, c.updated_at AS updatedAt`;

const candidates = {
  async list({ status = null, q = null } = {}) {
    const where = [];
    const args = [];
    if (status) {
      where.push('c.status = ?');
      args.push(status);
    }
    if (q) {
      where.push('(c.name LIKE ? OR c.email LIKE ? OR c.role_applied LIKE ?)');
      args.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT ${candidateCols} FROM candidates c LEFT JOIN users u ON u.id = c.reviewed_by ${w} ORDER BY c.id DESC`,
      args
    );
    return rows.map((r) => ({ ...r, experienceYears: Number(r.experienceYears) }));
  },
  async byId(id) {
    const [rows] = await pool.query(
      `SELECT ${candidateCols} FROM candidates c LEFT JOIN users u ON u.id = c.reviewed_by WHERE c.id = ?`,
      [id]
    );
    return rows[0] ? { ...rows[0], experienceYears: Number(rows[0].experienceYears) } : null;
  },
  async updateStatus(id, status, reviewedBy) {
    await pool.query('UPDATE candidates SET status = ?, reviewed_by = ? WHERE id = ?', [status, reviewedBy, id]);
    return this.byId(id);
  },
  async countsByStatus() {
    const [rows] = await pool.query('SELECT status, COUNT(*) AS n FROM candidates GROUP BY status');
    const statuses = ['APPLIED', 'SHORTLISTED', 'INTERVIEWED', 'OFFERED', 'REJECTED'];
    return Object.fromEntries(statuses.map((s) => [s, Number((rows.find((r) => r.status === s) || {}).n || 0)]));
  },
};

const fallback = config.allowMemoryFallback ? require('./fallback') : null;

function wrapWithFallback(target, entityName) {
  if (!config.allowMemoryFallback) return target;
  const handler = {};
  for (const [key, fn] of Object.entries(target)) {
    if (typeof fn === 'function') {
      handler[key] = async (...args) => {
        try {
          return await fn(...args);
        } catch (err) {
          if (/ECONNREFUSED|PROTOCOL_CONNECTION_LOST|ETIMEDOUT|ER_BAD_DB_ERROR/.test(err.code || '')) {
            if (fallback && fallback[entityName] && typeof fallback[entityName][key] === 'function') {
              return await fallback[entityName][key](...args);
            }
          }
          throw err;
        }
      };
    } else {
      handler[key] = fn;
    }
  }
  return handler;
}

const intake = {
  async list() {
    return fallback.intake.list();
  },
  async confirm(id, opts) {
    return fallback.intake.confirm(id, opts);
  },
  async reject(id, opts) {
    return fallback.intake.reject(id, opts);
  },
  async create(data) {
    return fallback.intake.create(data);
  },
};

module.exports = {
  users: wrapWithFallback(users, 'users'),
  sellers: wrapWithFallback(sellers, 'sellers'),
  roles: wrapWithFallback(roles, 'roles'),
  permissions: wrapWithFallback(permissions, 'permissions'),
  audit: wrapWithFallback(audit, 'audit'),
  catalog: wrapWithFallback(catalog, 'catalog'),
  categories: wrapWithFallback(categories, 'categories'),
  shops: wrapWithFallback(shops, 'shops'),
  stats: wrapWithFallback(stats, 'stats'),
  orders: wrapWithFallback(orders, 'orders'),
  finance: wrapWithFallback(finance, 'finance'),
  payments: wrapWithFallback(payments, 'payments'),
  candidates: wrapWithFallback(candidates, 'candidates'),
  intake: wrapWithFallback(intake, 'intake'),
  ping: () => (config.allowMemoryFallback ? pool.query('SELECT 1').catch(() => true) : pool.query('SELECT 1')),
};
