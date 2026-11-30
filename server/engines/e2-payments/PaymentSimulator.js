const crypto = require('crypto');
const defaultData = require('../e3-data');
const { HttpError, validator, toInt } = require('../../core/http');
const { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } = require('../e2-common/statuses');
const { UpiPaymentStrategy, CardPaymentStrategy, NetBankingPaymentStrategy } = require('./PaymentStrategy');
const { ShippingCalculator } = require('./ShippingCalculator');
const config = require('../../config');

/**
 * Strategy context & domain service for internal mock payment simulation (E2 OOPS).
 */
class PaymentSimulator {
  constructor({ store = defaultData, strategies = null } = {}) {
    this.store = store;
    this.strategies = strategies || {
      [PAYMENT_METHOD.UPI]: new UpiPaymentStrategy(),
      [PAYMENT_METHOD.CARD]: new CardPaymentStrategy(),
      [PAYMENT_METHOD.NETBANKING]: new NetBankingPaymentStrategy(),
    };
  }

  /** Select concrete PaymentStrategy by canonical method key. */
  selectStrategy(method) {
    const key = String(method || '').trim().toUpperCase();
    const strategy = this.strategies[key];
    if (!strategy) {
      throw new HttpError(400, 'VALIDATION', 'Please fix the highlighted fields.', {
        method: `must be one of: ${Object.keys(this.strategies).join(', ')}`,
      });
    }
    return strategy;
  }

  /**
   * Execute a simulated payment for a PENDING_PAYMENT order.
   * Enforces ownership, idempotency, order state transitions, and persists via E3.
   */
  async simulatePayment({ orderId, actorId, method, details = {}, idempotencyKey = null }) {
    const id = toInt(orderId);
    validator()
      .check(Number.isInteger(id) && id > 0, 'orderId', 'must be a positive order id')
      .throwIfAny();

    const strategy = this.selectStrategy(method);
    strategy.validate(details);

    const order = await this.store.orders.byId(id);
    if (!order) {
      throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    }
    if (order.customerId !== actorId) {
      throw new HttpError(403, 'NOT_OWNER', 'You can only pay for your own orders.');
    }

    const key = idempotencyKey ? String(idempotencyKey).trim().slice(0, 36) : crypto.randomUUID();
    if (idempotencyKey) {
      const existing = await this.store.payments.byIdempotencyKey(key);
      if (existing) {
        if (existing.orderId !== order.id) {
          throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key belongs to another order.');
        }
        return { transaction: existing, order, idempotent: true };
      }
    }

    if (order.status !== ORDER_STATUS.PENDING_PAYMENT) {
      throw new HttpError(
        409,
        'INVALID_ORDER_STATE',
        `Order #${order.id} is ${order.status}; only ${ORDER_STATUS.PENDING_PAYMENT} orders can be paid.`
      );
    }

    if (!(Number(order.total) > 0)) {
      throw new HttpError(400, 'VALIDATION', 'Order total must be greater than 0 to process payment.');
    }

    const outcome = strategy.process(order.total, details);
    const note = outcome.status === PAYMENT_STATUS.SUCCESS
      ? `Mock payment confirmed via ${strategy.method} (${outcome.providerRef})`
      : `Mock payment failed via ${strategy.method}: ${outcome.failureReason}`;

    let result;
    try {
      result = await this.store.payments.recordPayment({
        orderId: order.id,
        amount: order.total,
        method: strategy.method,
        finalStatus: outcome.status,
        idempotencyKey: key,
        providerRef: outcome.providerRef,
        failureReason: outcome.failureReason,
        note,
        actorId,
      });
    } catch (err) {
      // Re-checked under the order row lock in E3: too late (10-minute window passed) or already handled.
      if (err.code === 'ORDER_EXPIRED') {
        if (this.store.orders.expireUnpaid) await this.store.orders.expireUnpaid();
        throw new HttpError(409, 'ORDER_EXPIRED', err.message);
      }
      if (err.code === 'ORDER_NOT_PAYABLE') throw new HttpError(409, 'INVALID_ORDER_STATE', err.message);
      throw err;
    }

    return { ...result, idempotent: false };
  }

  /** Validates the cart lines sent by the browser (prices are never taken from it). */
  static readItems(body) {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems.map((it) => ({ productId: toInt(it && it.productId), quantity: toInt(it && it.quantity) }));
    validator()
      .check(items.length >= 1 && items.length <= 20, 'items', 'include between 1 and 20 items')
      .check(items.every((it) => Number.isInteger(it.productId) && it.productId > 0 && Number.isInteger(it.quantity) && it.quantity > 0 && it.quantity <= 50), 'items', 'each item needs a valid productId and quantity (1-50)')
      .throwIfAny();
    return items;
  }

  /** The delivery address: a saved one (addressId, own only) or typed fields. Returns the copy stored on the order. */
  async readAddress(customerId, body) {
    if (body.addressId !== undefined && body.addressId !== null && body.addressId !== '') {
      const a = this.store.addresses ? await this.store.addresses.byIdForUser(toInt(body.addressId), customerId) : null;
      if (!a) throw new HttpError(404, 'NOT_FOUND', 'Address not found.');
      return {
        shippingName: a.name, shippingPhone: a.phone, shippingPincode: a.pincode,
        shippingAddress: [a.line1, a.line2, a.city, a.state].filter(Boolean).join(', '),
      };
    }
    const shippingName = String(body.shippingName || '').trim();
    const shippingAddress = String(body.shippingAddress || '').trim();
    const shippingPincode = String(body.shippingPincode || '').trim();
    const shippingPhone = String(body.shippingPhone || '').trim();
    validator()
      .check(shippingName.length >= 2 && shippingName.length <= 80, 'shippingName', 'must be 2 to 80 characters')
      .check(shippingAddress.length >= 5 && shippingAddress.length <= 400, 'shippingAddress', 'must be 5 to 400 characters')
      .check(/^\d{6}$/.test(shippingPincode), 'shippingPincode', 'must be a 6-digit pincode')
      .check(/^\d{10,15}$/.test(shippingPhone), 'shippingPhone', 'must be 10 to 15 digits')
      .throwIfAny();
    return { shippingName, shippingAddress, shippingPincode, shippingPhone };
  }

  /**
   * Create a PENDING_PAYMENT order. The shipping fee is computed here (ShippingCalculator), never read from the body.
   * idempotencyKey (body or Idempotency-Key header): the same checkout click sent twice returns the first order.
   * The order must be paid within config.checkout.orderExpiryMinutes, or it is cancelled and its stock released.
   */
  async createOrder(customerId, body = {}, idempotencyKeyHeader = null) {
    const items = PaymentSimulator.readItems(body);
    const address = await this.readAddress(customerId, body);
    const idem = String(body.idempotencyKey || idempotencyKeyHeader || '').trim();
    validator().check(!idem || /^[A-Za-z0-9-]{8,36}$/.test(idem), 'idempotencyKey', 'must be 8 to 36 letters, digits or dashes').throwIfAny();
    const shipping = new ShippingCalculator({ store: this.store });
    const place = await shipping.locate(address.shippingPincode);

    try {
      return await this.store.orders.create({
        customerId,
        items,
        ...address,
        feeFor: (subtotal) => shipping.feeFor(subtotal, place),
        idempotencyKey: idem || null,
        expiryMinutes: config.checkout.orderExpiryMinutes,
      });
    } catch (err) {
      if (err.code === 'PRODUCT_NOT_FOUND') throw new HttpError(404, 'NOT_FOUND', err.message);
      if (err.code === 'OUT_OF_STOCK') throw new HttpError(409, 'OUT_OF_STOCK', err.message, err.details);
      if (err.code === 'NOT_AVAILABLE') throw new HttpError(409, 'NOT_AVAILABLE', err.message, err.details);
      throw err;
    }
  }

  /** Checkout preview: current prices, stock problems per line, shipping fee for the destination, total. */
  async quote(customerId, body = {}) {
    const items = PaymentSimulator.readItems(body);
    const address = await this.readAddress(customerId, body);
    const lines = [];
    for (const it of items) {
      const p = await this.store.catalog.byId(it.productId);
      const visible = p && p.status !== 'PENDING' && (!p.shopStatus || p.shopStatus === 'APPROVED');
      lines.push({
        productId: it.productId, quantity: it.quantity, name: p ? p.name : null, price: p ? Number(p.price) : null,
        image: p ? p.image : null, imageUrl: p ? p.imageUrl : null,
        problem: !p || !visible ? 'no longer available' : p.status === 'SOLD_OUT' || p.stock < it.quantity ? `only ${p.stock} left` : null,
      });
    }
    const subtotal = lines.filter((l) => !l.problem).reduce((s, l) => s + l.price * l.quantity, 0);
    const shipping = await new ShippingCalculator({ store: this.store }).quote(address.shippingPincode, subtotal);
    return { lines, ...shipping, canOrder: lines.every((l) => !l.problem), expiryMinutes: config.checkout.orderExpiryMinutes };
  }

  listCustomerPayments(customerId) {
    return this.store.payments.byCustomer(customerId);
  }

  listCustomerOrders(customerId) {
    return this.store.orders.byCustomer(customerId);
  }

  listAllPayments() {
    return this.store.payments.allForOps();
  }
}

module.exports = { PaymentSimulator, PaymentService: PaymentSimulator };
