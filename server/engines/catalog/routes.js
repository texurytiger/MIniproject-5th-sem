/**
 * Backward-compatible re-export: catalog, customer order/refund, and finance report routes
 * live in server/engines/e2-catalog/routes.js (using CatalogService + E3 e3-data).
 */
module.exports = require('../e2-catalog/routes');
