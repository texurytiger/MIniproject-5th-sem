/**
 * In-memory fallback dataset for when MySQL / XAMPP is offline.
 * Mirrors seed.sql exactly, allowing full live demo and testing without DB connection errors.
 */
const { HttpError } = require('../../core/http');

const ROLES = [
  { id: 1, name: 'ADMIN', description: 'Runs the platform: users, roles, audit', parentRoleId: null, staffLogin: false },
  { id: 2, name: 'CUSTOMER', description: 'Shops, places orders, tracks deliveries', parentRoleId: null, staffLogin: false },
  { id: 3, name: 'EMPLOYEE', description: 'Base role for internal staff (abstract parent)', parentRoleId: null, staffLogin: false },
  { id: 4, name: 'FINANCE', description: 'Payments, refunds and financial reports', parentRoleId: 3, staffLogin: true },
  { id: 5, name: 'WAREHOUSE_STAFF', description: 'Packs and ships orders, keeps stock accurate', parentRoleId: 3, staffLogin: true },
  { id: 6, name: 'SELLER', description: 'Lists products and manages own inventory', parentRoleId: null, staffLogin: false },
  { id: 7, name: 'CEO', description: 'Future scope: oversight (no permissions yet)', parentRoleId: null, staffLogin: true },
  { id: 8, name: 'HR', description: 'Human resources: reviews job applicants and hiring pipeline', parentRoleId: 3, staffLogin: true },
];

const GRANTS = [
  // Admin
  { roleId: 1, perm: 'user:read' }, { roleId: 1, perm: 'user:assign_role' }, { roleId: 1, perm: 'user:deactivate' },
  { roleId: 1, perm: 'role:manage' }, { roleId: 1, perm: 'audit:read' }, { roleId: 1, perm: 'product:read' },
  { roleId: 1, perm: 'product:create' }, { roleId: 1, perm: 'product:update' }, { roleId: 1, perm: 'product:delete' },
  { roleId: 1, perm: 'product:approve' }, { roleId: 1, perm: 'stock:read' }, { roleId: 1, perm: 'stock:update' },
  { roleId: 1, perm: 'order:read' }, { roleId: 1, perm: 'order:update_status' }, { roleId: 1, perm: 'payment:read' },
  { roleId: 1, perm: 'refund:approve' }, { roleId: 1, perm: 'report:read' }, { roleId: 1, perm: 'category:manage' },
  { roleId: 1, perm: 'candidate:read' }, { roleId: 1, perm: 'candidate:update' },
  // HR
  { roleId: 8, perm: 'candidate:read' }, { roleId: 8, perm: 'candidate:update' },
  // Customer
  { roleId: 2, perm: 'product:read' }, { roleId: 2, perm: 'order:create' }, { roleId: 2, perm: 'order:read_own' },
  { roleId: 2, perm: 'order:cancel_own' }, { roleId: 2, perm: 'payment:create' }, { roleId: 2, perm: 'payment:read_own' },
  { roleId: 2, perm: 'refund:request_own' }, { roleId: 2, perm: 'user:read_own' }, { roleId: 2, perm: 'user:update_own' },
  // Employee
  { roleId: 3, perm: 'product:read' }, { roleId: 3, perm: 'user:read_own' }, { roleId: 3, perm: 'user:update_own' },
  // Finance
  { roleId: 4, perm: 'order:read' }, { roleId: 4, perm: 'payment:read' }, { roleId: 4, perm: 'refund:approve' }, { roleId: 4, perm: 'report:read' },
  // Warehouse Staff
  { roleId: 5, perm: 'order:read' }, { roleId: 5, perm: 'order:update_status' }, { roleId: 5, perm: 'stock:read' }, { roleId: 5, perm: 'stock:update' },
  // Seller
  { roleId: 6, perm: 'product:read' }, { roleId: 6, perm: 'product:create' }, { roleId: 6, perm: 'product:update_own' },
  { roleId: 6, perm: 'product:delete_own' }, { roleId: 6, perm: 'stock:read' }, { roleId: 6, perm: 'shop:update_own' },
  { roleId: 6, perm: 'user:read_own' }, { roleId: 6, perm: 'user:update_own' },
];

const HASH = '$2b$10$KIMPw0dfl5svl90Qyva9aesnZeCvQ6lUrRl14FDBu2JTvWRMJ24ly'; // Password@123

const USERS = [
  { id: 1, name: 'Riya Admin', email: 'admin@team3.test', passwordHash: HASH, roleId: 1, role: 'ADMIN', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 2, name: 'Arjun Mehta', email: 'customer@team3.test', passwordHash: HASH, roleId: 2, role: 'CUSTOMER', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 3, name: 'Kavya Crafts', email: 'seller1@team3.test', passwordHash: HASH, roleId: 6, role: 'SELLER', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 4, name: 'Nilgiri Goods', email: 'seller2@team3.test', passwordHash: HASH, roleId: 6, role: 'SELLER', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 5, name: 'Priya Finance', email: 'finance@team3.test', passwordHash: HASH, roleId: 4, role: 'FINANCE', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 6, name: 'Rahul Warehouse', email: 'warehouse@team3.test', passwordHash: HASH, roleId: 5, role: 'WAREHOUSE_STAFF', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 7, name: 'Vikram CEO', email: 'ceo@team3.test', passwordHash: HASH, roleId: 7, role: 'CEO', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
  { id: 9, name: 'Meera HR', email: 'hr@team3.test', passwordHash: HASH, roleId: 8, role: 'HR', isActive: true, tokenVersion: 0, failedLogins: 0, lockedUntil: null },
];

const CATEGORIES = [
  { id: 1, slug: 'electronics', name: 'Electronics', parentId: null },
  { id: 2, slug: 'audio', name: 'Audio', parentId: 1 },
  { id: 3, slug: 'mobile', name: 'Mobile accessories', parentId: 1 },
  { id: 4, slug: 'home', name: 'Home & Living', parentId: null },
  { id: 5, slug: 'furniture', name: 'Furniture', parentId: 4 },
  { id: 6, slug: 'decor', name: 'Decor', parentId: 4 },
  { id: 7, slug: 'beauty', name: 'Beauty', parentId: null },
  { id: 8, slug: 'skincare', name: 'Skincare', parentId: 7 },
  { id: 9, slug: 'makeup', name: 'Makeup', parentId: 7 },
];

const PRODUCTS = [
  { id: 1, sellerId: 3, sellerName: 'Kavya Crafts', name: 'Jacquard Case', description: 'Soft-touch silicone phone case in warm tan, raised edges for the camera.', price: 4000, mrp: 4999, rating: 4.5, reviews: 1240, stock: 60, image: 'jacquard-case', imageUrl: '/img/products/jacquard-case.png', featured: 1, status: 'APPROVED', listingStatus: 'APPROVED', verifiedStockQty: 60, categories: ['electronics', 'mobile'] },
  { id: 2, sellerId: 3, sellerName: 'Kavya Crafts', name: 'ANC Zony XM5', description: 'Over-ear wireless headphones with adaptive noise cancelling and 30 h battery.', price: 55000, mrp: 64990, rating: 4.7, reviews: 3301, stock: 14, image: 'anc-zony-xm5', imageUrl: '/img/products/anc-zony-xm5.png', featured: 1, status: 'APPROVED', listingStatus: 'APPROVED', verifiedStockQty: 14, categories: ['electronics', 'audio'] },
  { id: 3, sellerId: 4, sellerName: 'Nilgiri Goods', name: 'True Wireless Bud', description: 'Compact earbuds with charging case, 24 h total playback.', price: 7000, mrp: 9999, rating: 4.3, reviews: 2876, stock: 40, image: 'true-wireless-bud', imageUrl: '/img/products/true-wireless-bud.png', featured: 1, status: 'APPROVED', listingStatus: 'APPROVED', verifiedStockQty: 40, categories: ['electronics', 'audio', 'mobile'] },
  { id: 4, sellerId: 4, sellerName: 'Nilgiri Goods', name: 'Woofer', description: 'Bookshelf speaker in matte black, deep bass from a 6.5 inch driver.', price: 79999, mrp: 89999, rating: 4.4, reviews: 640, stock: 9, image: 'woofer', imageUrl: '/img/products/woofer.png', featured: 0, status: 'APPROVED', listingStatus: 'APPROVED', verifiedStockQty: 9, categories: ['electronics', 'audio'] },
  { id: 5, sellerId: 3, sellerName: 'Kavya Crafts', name: 'Cleopatric Chair', description: 'Rust-brown lounge chair with tapered walnut legs.', price: 45000, mrp: 52000, rating: 4.6, reviews: 412, stock: 6, image: 'cleopatric-chair', imageUrl: '/img/products/cleopatric-chair.png', featured: 0, status: 'APPROVED', listingStatus: 'APPROVED', verifiedStockQty: 6, categories: ['home', 'furniture'] },
  { id: 6, sellerId: 4, sellerName: 'Nilgiri Goods', name: 'Borivili Chase', description: 'Tufted boucle armchair with a curved shell and wooden legs.', price: 55000, mrp: 55000, rating: 4.5, reviews: 288, stock: 4, image: 'borivili-chase', imageUrl: '/img/products/borivili-chase.png', featured: 1, status: 'APPROVED', listingStatus: 'APPROVED', verifiedStockQty: 4, categories: ['home', 'furniture'] },
];

const INITIAL_ORDERS = [
  {
    id: 1, customerId: 2, customerName: 'Arjun Mehta', customerEmail: 'customer@team3.test', status: 'PAID',
    subtotal: 59000, shippingFee: 0, total: 59000, shippingName: 'Arjun Mehta',
    shippingAddress: 'Flat 402, Royal Palms, 12th Main, Indiranagar, Bengaluru', shippingPincode: '560038', shippingPhone: '9876543210',
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString(), updatedAt: new Date().toISOString(),
    items: [
      { productId: 1, name: 'Jacquard Case', unitPrice: 4000, quantity: 1, lineTotal: 4000, image: 'jacquard-case', stock: 60 },
      { productId: 2, name: 'ANC Zony XM5', unitPrice: 55000, quantity: 1, lineTotal: 55000, image: 'anc-zony-xm5', stock: 14 },
    ]
  },
  {
    id: 2, customerId: 2, customerName: 'Arjun Mehta', customerEmail: 'customer@team3.test', status: 'PAID',
    subtotal: 14000, shippingFee: 150, total: 14150, shippingName: 'Arjun Mehta',
    shippingAddress: 'Villa 12, Palm Meadows, Whitefield, Bengaluru', shippingPincode: '560066', shippingPhone: '9876543210',
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(), updatedAt: new Date().toISOString(),
    items: [
      { productId: 3, name: 'True Wireless Bud', unitPrice: 7000, quantity: 2, lineTotal: 14000, image: 'true-wireless-bud', stock: 40 },
    ]
  },
  {
    id: 3, customerId: 2, customerName: 'Pooja Sharma', customerEmail: 'pooja@team3.test', status: 'PACKED',
    subtotal: 4000, shippingFee: 100, total: 4100, shippingName: 'Pooja Sharma',
    shippingAddress: 'Plot 88, Road No. 36, Jubilee Hills, Hyderabad', shippingPincode: '500033', shippingPhone: '9812345678',
    createdAt: new Date(Date.now() - 3600000 * 6).toISOString(), updatedAt: new Date().toISOString(),
    items: [
      { productId: 1, name: 'Jacquard Case', unitPrice: 4000, quantity: 1, lineTotal: 4000, image: 'jacquard-case', stock: 60 },
    ]
  },
  {
    id: 4, customerId: 2, customerName: 'Arjun Mehta', customerEmail: 'customer@team3.test', status: 'SHIPPED',
    subtotal: 55000, shippingFee: 0, total: 55000, shippingName: 'Arjun Mehta',
    shippingAddress: 'Sector 14, DLF Phase 2, Gurugram, Haryana', shippingPincode: '122002', shippingPhone: '9876543210',
    createdAt: new Date(Date.now() - 3600000 * 20).toISOString(), updatedAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    items: [
      { productId: 2, name: 'ANC Zony XM5', unitPrice: 55000, quantity: 1, lineTotal: 55000, image: 'anc-zony-xm5', stock: 14 },
    ]
  },
  {
    id: 5, customerId: 2, customerName: 'Arjun Mehta', customerEmail: 'customer@team3.test', status: 'DELIVERED',
    subtotal: 110000, shippingFee: 0, total: 110000, shippingName: 'Arjun Mehta',
    shippingAddress: 'Flat 402, Royal Palms, 12th Main, Indiranagar, Bengaluru', shippingPincode: '560038', shippingPhone: '9876543210',
    createdAt: new Date(Date.now() - 3600000 * 72).toISOString(), updatedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
    items: [
      { productId: 6, name: 'Borivili Chase', unitPrice: 55000, quantity: 2, lineTotal: 110000, image: 'borivili-chase', stock: 4 },
    ]
  }
];

let ORDERS = JSON.parse(JSON.stringify(INITIAL_ORDERS));

const INITIAL_INTAKE = [
  {
    id: 'INB-2026-001',
    sellerId: 3,
    sellerName: 'Kavya Crafts',
    productId: 1,
    productName: 'Jacquard Case',
    expectedQty: 40,
    batchNumber: 'LOT-KC-9921',
    carrier: 'Delhivery Supply Chain',
    trackingNumber: 'DEL-9921441',
    status: 'PENDING_INSPECTION',
    bayLocation: 'Bay B-04',
    dispatchDate: new Date(Date.now() - 3600000 * 24).toISOString(),
    notes: 'Inbound truck arrived at dock bay 3. Awaiting physical count.'
  },
  {
    id: 'INB-2026-002',
    sellerId: 4,
    sellerName: 'Nilgiri Goods',
    productId: 3,
    productName: 'True Wireless Bud',
    expectedQty: 25,
    batchNumber: 'LOT-NG-4081',
    carrier: 'BlueDart Freight',
    trackingNumber: 'BD-8812399',
    status: 'PENDING_INSPECTION',
    bayLocation: 'Bay A-12',
    dispatchDate: new Date(Date.now() - 3600000 * 18).toISOString(),
    notes: '2 cartons received with Tamper-Evident tape intact.'
  },
  {
    id: 'INB-2026-003',
    sellerId: 3,
    sellerName: 'Kavya Crafts',
    productId: 2,
    productName: 'ANC Zony XM5',
    expectedQty: 10,
    batchNumber: 'LOT-KC-7729',
    carrier: 'Ecom Express',
    trackingNumber: 'EE-1299381',
    status: 'PENDING_INSPECTION',
    bayLocation: 'Bay C-02',
    dispatchDate: new Date(Date.now() - 3600000 * 6).toISOString(),
    notes: 'High-value audio gear shipment. Requires serial scan.'
  },
  {
    id: 'INB-2026-000',
    sellerId: 4,
    sellerName: 'Nilgiri Goods',
    productId: 4,
    productName: 'Woofer',
    expectedQty: 5,
    batchNumber: 'LOT-NG-1102',
    carrier: 'DTDC Cargo',
    trackingNumber: 'DT-5510293',
    status: 'RECEIVED',
    receivedQty: 5,
    bayLocation: 'Bay D-08',
    receivedAt: new Date(Date.now() - 3600000 * 36).toISOString(),
    receivedBy: 'Warehouse Staff',
    notes: 'Verified and shelved in Bay D-08.'
  }
];

let INTAKE = JSON.parse(JSON.stringify(INITIAL_INTAKE));

const INITIAL_REVIEWS = [
  { id: 1, productId: 1, userId: 2, authorName: 'Arjun Mehta', rating: 5, title: 'Snug fit and great camera lip', comment: 'The matte tan silicone feels grippy without picking up pocket lint.', helpfulCount: 14, createdAt: '2026-10-12T10:15:00.000Z', updatedAt: '2026-10-12T10:15:00.000Z' },
  { id: 2, productId: 1, userId: 5, authorName: 'Priya Finance', rating: 4, title: 'Clean minimal look', comment: 'Really nice texture and color.', helpfulCount: 6, createdAt: '2026-10-18T14:30:00.000Z', updatedAt: '2026-10-18T14:30:00.000Z' },
  { id: 3, productId: 2, userId: 2, authorName: 'Arjun Mehta', rating: 5, title: 'Best ANC I have owned', comment: 'Blocks out office chatter and metro noise effortlessly.', helpfulCount: 28, createdAt: '2026-10-05T11:00:00.000Z', updatedAt: '2026-10-05T11:00:00.000Z' },
];
let REVIEWS = JSON.parse(JSON.stringify(INITIAL_REVIEWS));
const REVIEW_VOTES = new Set();

const fallback = {
  roles: {
    async all() { return ROLES; },
    async grants() { return GRANTS; },
  },
  users: {
    async byEmail(email) {
      return USERS.find((u) => u.email.toLowerCase() === String(email).toLowerCase()) || null;
    },
    async byEmailWithHash(email) {
      return USERS.find((u) => u.email.toLowerCase() === String(email).toLowerCase()) || null;
    },
    async byId(id) {
      return USERS.find((u) => u.id === Number(id)) || null;
    },
    clearFailures() {},
    recordFailure() {},
    async all() { return USERS; },
    async countByRole() {
      const m = new Map();
      USERS.forEach((u) => m.set(u.roleId, (m.get(u.roleId) || 0) + 1));
      return m;
    },
    recordLoginFailure() {},
    resetLoginFailures() {},
    async usage() { return { products: 0, orders: 0 }; },
    async remove() { return true; },
  },
  sellers: {
    async list() { return []; },
    async countByStatus() { return { PENDING: 0, APPROVED: 2, REJECTED: 0 }; },
    async review() { return true; },
    async reapply() { return true; },
  },
  catalog: {
    async all() { return PRODUCTS; },
    async byId(id) { return PRODUCTS.find((p) => p.id === Number(id)) || null; },
    async categories() { return CATEGORIES; },
    async statusCounts() { return { APPROVED: 5, SOLD_OUT: 1, PENDING: 0 }; },
    async lowStockCount() { return 2; },
    async storefront({ categoryIds, q, limit = 24, sort = 'featured', minPrice, maxPrice, minRating } = {}) {
      let list = PRODUCTS.filter((p) => p.status === 'APPROVED' && (!p.listingStatus || p.listingStatus === 'APPROVED'));
      if (categoryIds && categoryIds.length) {
        if (categoryIds.includes(-1)) return [];
        const allowedSlugs = new Set();
        CATEGORIES.filter((c) => categoryIds.includes(c.id)).forEach((c) => allowedSlugs.add(c.slug));
        list = list.filter((p) => (p.categories || []).some((cat) => allowedSlugs.has(cat)));
      }
      if (q) {
        const lower = q.toLowerCase();
        list = list.filter((p) => p.name.toLowerCase().includes(lower) || (p.description && p.description.toLowerCase().includes(lower)));
      }
      if (minPrice != null) list = list.filter((p) => p.price >= minPrice);
      if (maxPrice != null) list = list.filter((p) => p.price <= maxPrice);
      if (minRating != null) list = list.filter((p) => p.rating >= minRating);

      if (sort === 'price_asc') list.sort((a, b) => a.price - b.price);
      else if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
      else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
      else if (sort === 'newest') list.sort((a, b) => b.id - a.id);
      else list.sort((a, b) => (b.featured || 0) - (a.featured || 0));

      return list.slice(0, limit);
    },
    async priceRange() {
      const prices = PRODUCTS.map((p) => p.price);
      return { min: Math.min(...prices, 0), max: Math.max(...prices, 100000) };
    },
    async updatePriceStock(id, { price, stock }) {
      const p = PRODUCTS.find((x) => x.id === Number(id));
      if (p) {
        if (stock !== null && stock !== undefined) p.stock = stock;
        if (price !== null && price !== undefined) p.price = price;
      }
      return p;
    },
    async pendingWarehouse() {
      return PRODUCTS.filter((p) => p.listingStatus === 'PENDING_WAREHOUSE');
    },
    async approveWarehouseStock({ productId, warehouseUserId, verifiedStockQty }) {
      const p = PRODUCTS.find((x) => x.id === Number(productId));
      if (!p) return null;
      p.stock = verifiedStockQty;
      p.verifiedStockQty = verifiedStockQty;
      p.listingStatus = 'APPROVED';
      if (p.status !== 'PENDING') p.status = 'APPROVED';
      p.reviewedBy = warehouseUserId;
      p.reviewedAt = new Date().toISOString();
      p.rejectionReason = null;
      return p;
    },
    async rejectWarehouseListing({ productId, warehouseUserId, reason }) {
      const p = PRODUCTS.find((x) => x.id === Number(productId));
      if (!p) return null;
      p.listingStatus = 'REJECTED';
      p.reviewedBy = warehouseUserId;
      p.reviewedAt = new Date().toISOString();
      p.rejectionReason = reason;
      return p;
    },
  },
  categories: {
    async all() { return CATEGORIES; },
    async usage() { return { products: 1, children: 0 }; },
  },
  reviews: {
    async listForProduct(productId, { rating = null, sort = 'recent', viewerUserId = null } = {}) {
      const pid = Number(productId);
      const allForProduct = REVIEWS.filter((r) => r.productId === pid);
      const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
      let sum = 0;
      for (const r of allForProduct) {
        breakdown[r.rating] = (breakdown[r.rating] || 0) + 1;
        sum += r.rating;
      }
      const totalCount = allForProduct.length;
      const averageRating = totalCount ? Number((sum / totalCount).toFixed(1)) : 0;

      let list = rating != null ? allForProduct.filter((r) => r.rating === Number(rating)) : [...allForProduct];
      if (sort === 'highest') list.sort((a, b) => b.rating - a.rating || b.id - a.id);
      else if (sort === 'lowest') list.sort((a, b) => a.rating - b.rating || b.id - a.id);
      else if (sort === 'helpful') list.sort((a, b) => b.helpfulCount - a.helpfulCount || b.id - a.id);
      else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b.id - a.id);

      const isVerified = (uid) => ORDERS.some(
        (o) => o.customerId === uid && o.status !== 'CANCELLED' && o.items.some((it) => it.productId === pid)
      );
      return {
        averageRating,
        totalCount,
        breakdown,
        reviews: list.map((r) => ({
          ...r,
          verifiedPurchase: isVerified(r.userId),
          viewerVotedHelpful: viewerUserId ? REVIEW_VOTES.has(`${r.id}:${viewerUserId}`) : false,
        })),
      };
    },
    async byId(reviewId) {
      return REVIEWS.find((r) => r.id === Number(reviewId)) || null;
    },
    async upsert({ productId, userId, rating, title, comment }) {
      const pid = Number(productId);
      const uid = Number(userId);
      const now = new Date().toISOString();
      const user = USERS.find((u) => u.id === uid);
      let existing = REVIEWS.find((r) => r.productId === pid && r.userId === uid);
      if (existing) {
        existing.rating = Number(rating);
        existing.title = title;
        existing.comment = comment;
        existing.updatedAt = now;
      } else {
        existing = {
          id: REVIEWS.reduce((m, r) => Math.max(m, r.id), 0) + 1,
          productId: pid,
          userId: uid,
          authorName: user ? user.name : 'Customer',
          rating: Number(rating),
          title,
          comment,
          helpfulCount: 0,
          createdAt: now,
          updatedAt: now,
        };
        REVIEWS.push(existing);
      }
      const prod = PRODUCTS.find((p) => p.id === pid);
      const prodReviews = REVIEWS.filter((r) => r.productId === pid);
      if (prod && prodReviews.length) {
        prod.reviews = prodReviews.length;
        prod.rating = Number((prodReviews.reduce((s, r) => s + r.rating, 0) / prodReviews.length).toFixed(1));
      }
      const verifiedPurchase = ORDERS.some(
        (o) => o.customerId === uid && o.status !== 'CANCELLED' && o.items.some((it) => it.productId === pid)
      );
      return { ...existing, verifiedPurchase, viewerVotedHelpful: false };
    },
    async markHelpful({ reviewId, userId }) {
      const r = REVIEWS.find((x) => x.id === Number(reviewId));
      if (!r) return { reviewId: Number(reviewId), helpfulCount: 0, alreadyVoted: false };
      const key = `${r.id}:${userId}`;
      const alreadyVoted = REVIEW_VOTES.has(key);
      if (!alreadyVoted) {
        REVIEW_VOTES.add(key);
        r.helpfulCount += 1;
      }
      return { reviewId: r.id, helpfulCount: r.helpfulCount, alreadyVoted };
    },
  },
  shops: {
    async bySeller() { return null; },
    async bySlug() { return null; },
  },
  stats: {
    async decisionsByDay() { return []; },
    async topDenials() { return []; },
  },
  audit: {
    insert() {},
    async page() { return { entries: [], total: 0 }; },
  },
  orders: {
    reset() {
      ORDERS = JSON.parse(JSON.stringify(INITIAL_ORDERS));
      return ORDERS;
    },
    async allForOps() {
      return ORDERS;
    },
    async byId(id) {
      return ORDERS.find((o) => o.id === Number(id)) || null;
    },
    async byCustomerId(customerId) {
      return ORDERS.filter((o) => o.customerId === Number(customerId)).map((o) => {
        const timeline = o.timeline ? [...o.timeline] : [
          { toStatus: 'PENDING_PAYMENT', note: 'Order placed by customer', createdAt: o.createdAt },
          { toStatus: 'PAID', note: 'Payment settled via UPI/Card', createdAt: o.createdAt },
        ];
        if (o.status === 'PACKED' && !timeline.some((t) => t.toStatus === 'PACKED')) {
          timeline.push({ toStatus: 'PACKED', note: 'Packed into Parcel Box by warehouse staff', createdAt: o.updatedAt });
        }
        if ((o.status === 'SHIPPED' || o.status === 'DELIVERED') && !timeline.some((t) => t.toStatus === 'SHIPPED')) {
          if (!timeline.some((t) => t.toStatus === 'PACKED')) {
            timeline.push({ toStatus: 'PACKED', note: 'Packed into Parcel Box by warehouse staff', createdAt: o.updatedAt });
          }
          timeline.push({ toStatus: 'SHIPPED', note: 'Dispatched via BlueDart Express (TRK-T3-99214)', createdAt: o.updatedAt });
        }
        if (o.status === 'DELIVERED' && !timeline.some((t) => t.toStatus === 'DELIVERED')) {
          timeline.push({ toStatus: 'DELIVERED', note: 'Package delivered to recipient (OTP verified & signed)', createdAt: o.updatedAt });
        }
        if (o.status === 'CANCELLED' && !timeline.some((t) => t.toStatus === 'CANCELLED')) {
          timeline.push({ toStatus: 'CANCELLED', note: o.cancelReason || 'Order cancelled', createdAt: o.updatedAt });
        }
        return { ...o, timeline };
      });
    },
    async byIdForCustomer(id, customerId) {
      const list = await fallback.orders.byCustomerId(customerId);
      return list.find((o) => o.id === Number(id)) || null;
    },
    async cancelByCustomer(id, customerId, note = '') {
      const o = ORDERS.find((x) => x.id === Number(id) && x.customerId === Number(customerId));
      if (!o) return null;
      if (o.status !== 'PAID' && o.status !== 'PENDING_PAYMENT') {
        const err = new Error('Cannot cancel order that has already been packed or shipped.');
        err.status = 409;
        err.code = 'CANNOT_CANCEL';
        throw err;
      }
      o.status = 'CANCELLED';
      o.cancelReason = note || 'Cancelled by customer';
      o.updatedAt = new Date().toISOString();
      o.timeline = o.timeline || [
        { toStatus: 'PENDING_PAYMENT', note: 'Order placed by customer', createdAt: o.createdAt },
        { toStatus: 'PAID', note: 'Payment settled', createdAt: o.createdAt },
      ];
      o.timeline.push({ toStatus: 'CANCELLED', note: `Customer cancellation: ${note || 'Cancelled by customer'}`, createdAt: o.updatedAt });
      return { ...o };
    },
    async requestRefund(id, customerId, reason = '') {
      const o = ORDERS.find((x) => x.id === Number(id) && x.customerId === Number(customerId));
      if (!o) return null;
      if (o.status !== 'DELIVERED') {
        const err = new Error('Returns and refunds can only be requested after the order has been delivered.');
        err.status = 409;
        err.code = 'INVALID_REFUND_STATE';
        throw err;
      }
      o.refundRequested = true;
      o.refundReason = reason;
      o.timeline = o.timeline || [];
      o.timeline.push({ toStatus: 'REFUND_REQUESTED', note: `Refund requested: ${reason}`, createdAt: new Date().toISOString() });
      return { ...o };
    },
    async updateStatus(id, newStatus, changedByUserId, note = '') {
      const o = ORDERS.find((x) => x.id === Number(id));
      if (!o) return null;
      o.status = newStatus;
      o.updatedAt = new Date().toISOString();
      return { ...o };
    },
  },
  intake: {
    async list() {
      return INTAKE.map((it) => {
        const prod = PRODUCTS.find((p) => p.id === it.productId);
        return {
          ...it,
          currentStock: prod ? prod.stock : 0,
          productImage: prod ? prod.image : null,
          productStatus: prod ? prod.status : 'APPROVED',
        };
      });
    },
    async confirm(id, { receivedQty, bayLocation, notes, staffName }) {
      const item = INTAKE.find((x) => x.id === id);
      if (!item) return null;
      if (item.status === 'RECEIVED') {
        throw new HttpError(409, 'ALREADY_RECEIVED', 'This shipment has already been confirmed and received into stock.');
      }
      const qty = Math.max(1, Number(receivedQty || item.expectedQty));
      item.status = 'RECEIVED';
      item.receivedQty = qty;
      item.bayLocation = bayLocation || item.bayLocation || 'Bay General';
      item.notes = notes ? `${item.notes} | ${notes}` : item.notes;
      item.receivedAt = new Date().toISOString();
      item.receivedBy = staffName || 'Warehouse Staff';

      const prod = PRODUCTS.find((p) => p.id === item.productId);
      if (prod) {
        prod.stock += qty;
        if (prod.status === 'SOLD_OUT') prod.status = 'APPROVED';
      }
      return { item, updatedProduct: prod };
    },
    async reject(id, { reason, staffName }) {
      const item = INTAKE.find((x) => x.id === id);
      if (!item) return null;
      item.status = 'REJECTED';
      item.notes = `Rejected at loading dock: ${reason || 'Damaged packaging'}`;
      item.receivedAt = new Date().toISOString();
      item.receivedBy = staffName || 'Warehouse Staff';
      return item;
    },
    async create({ sellerName, productId, expectedQty, batchNumber, carrier, notes }) {
      const prod = PRODUCTS.find((p) => p.id === Number(productId));
      const newItem = {
        id: `INB-2026-${String(INTAKE.length + 1).padStart(3, '0')}`,
        sellerId: prod ? prod.sellerId : 3,
        sellerName: sellerName || (prod ? prod.sellerName : 'Independent Seller'),
        productId: Number(productId),
        productName: prod ? prod.name : `Product #${productId}`,
        expectedQty: Number(expectedQty || 10),
        batchNumber: batchNumber || `LOT-${Date.now().toString().slice(-6)}`,
        carrier: carrier || 'Direct Seller Delivery',
        trackingNumber: `DOCK-RECEIPT-${Date.now().toString().slice(-4)}`,
        status: 'PENDING_INSPECTION',
        bayLocation: 'Dock Receiving Bay',
        dispatchDate: new Date().toISOString(),
        notes: notes || 'Walk-in delivery registered at warehouse dock.'
      };
      INTAKE.unshift(newItem);
      return newItem;
    },
  },
};

module.exports = fallback;
