const { HttpError, validator, toInt } = require('../../core/http');
const { PRODUCT_STATUS } = require('../e2-common/statuses');

/**
 * Domain entity encapsulating Product validation and status invariants (E2 OOPS).
 */
class ProductEntity {
  constructor(row) {
    Object.assign(this, row);
  }

  /** Compute canonical product status from stock and current status. */
  static computeStatus(stock, currentStatus = PRODUCT_STATUS.APPROVED) {
    if (currentStatus === PRODUCT_STATUS.PENDING) return PRODUCT_STATUS.PENDING;
    return Number(stock) === 0 ? PRODUCT_STATUS.SOLD_OUT : PRODUCT_STATUS.APPROVED;
  }

  isOwnedBy(userId) {
    return this.sellerId === userId;
  }

  /** Validate new product creation payload against known category IDs. */
  static validateCreate(body = {}, knownCategoryIds = new Set()) {
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const price = Number(body.price);
    const mrp = body.mrp !== undefined && body.mrp !== '' ? Number(body.mrp) : price;
    const stock = body.stock !== undefined && body.stock !== '' ? toInt(body.stock) : 0;
    const image = String(body.image || 'product').trim().slice(0, 40) || 'product';
    const imageUrl = body.imageUrl ? String(body.imageUrl).trim() : null;
    const categoryIds = Array.isArray(body.categoryIds) ? [...new Set(body.categoryIds.map(toInt))] : [];

    validator()
      .check(name.length >= 2 && name.length <= 120, 'name', 'must be 2 to 120 characters')
      .check(description.length <= 400, 'description', 'must be 400 characters or fewer')
      .check(Number.isFinite(price) && price >= 0 && price <= 10000000, 'price', 'must be 0 or more')
      .check(Number.isFinite(mrp) && mrp >= price, 'mrp', 'must be at least the selling price')
      .check(Number.isInteger(stock) && stock >= 0 && stock <= 100000, 'stock', 'must be a whole number, 0 or more')
      .check(categoryIds.length >= 1 && categoryIds.length <= 8, 'categoryIds', 'pick between 1 and 8 categories')
      .check(categoryIds.every((i) => knownCategoryIds.has(i)), 'categoryIds', 'contains an unknown category')
      .throwIfAny();

    return { name, description, price, mrp, stock, image, imageUrl, categoryIds };
  }

  /** Validate partial product update (name, description, price, stock). */
  static validatePatch(body = {}) {
    const hasName = body.name !== undefined;
    const hasDesc = body.description !== undefined;
    const hasPrice = body.price !== undefined;
    const hasStock = body.stock !== undefined;

    if (!hasName && !hasDesc && !hasPrice && !hasStock) {
      throw new HttpError(400, 'VALIDATION', 'Provide at least one field to update.', {
        body: 'include name, description, price, or stock',
      });
    }

    const name = hasName ? String(body.name ?? '').trim() : null;
    const description = hasDesc ? String(body.description ?? '').trim() : null;
    const price = hasPrice ? (body.price === null || body.price === '' ? NaN : Number(body.price)) : null;
    const stock = hasStock ? (body.stock === null || body.stock === '' ? NaN : toInt(body.stock)) : null;

    validator()
      .check(!hasName || (name.length >= 2 && name.length <= 120), 'name', 'must be 2 to 120 characters')
      .check(!hasDesc || description.length <= 400, 'description', 'must be 400 characters or fewer')
      .check(!hasPrice || (Number.isFinite(price) && price >= 0 && price <= 10000000), 'price', 'must be 0 or more')
      .check(!hasStock || (Number.isInteger(stock) && stock >= 0 && stock <= 100000), 'stock', 'must be a whole number, 0 or more')
      .throwIfAny();

    return { name, description, price, stock };
  }
}

module.exports = { ProductEntity };
