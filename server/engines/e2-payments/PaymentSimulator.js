const crypto = require('crypto');
const defaultData = require('../e3-data');
const { HttpError, validator, toInt } = require('../../core/http');
const { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } = require('../e2-common/statuses');
const { UpiPaymentStrategy, CardPaymentStrategy, NetBankingPaymentStrategy } = require('./PaymentStrategy');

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

    const result = await this.store.payments.recordPayment({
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

    return { ...result, idempotent: false };
  }

  /** Create a PENDING_PAYMENT order for a customer so checkout/payment simulation can run end-to-end. */
  async createOrder(customerId, body = {}) {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems.map((it) => ({
      productId: toInt(it && it.productId),
      quantity: toInt(it && it.quantity),
    }));
    const shippingName = String(body.shippingName || '').trim();
    const shippingAddress = String(body.shippingAddress || '').trim();
    const shippingPincode = String(body.shippingPincode || '').trim();
    const shippingPhone = String(body.shippingPhone || '').trim();
    const shippingFee = body.shippingFee !== undefined ? Number(body.shippingFee) : 0;

    validator()
      .check(items.length >= 1 && items.length <= 20, 'items', 'include between 1 and 20 items')
      .check(items.every((it) => Number.isInteger(it.productId) && it.productId > 0 && Number.isInteger(it.quantity) && it.quantity > 0 && it.quantity <= 50), 'items', 'each item needs a valid productId and quantity (1-50)')
      .check(shippingName.length >= 2 && shippingName.length <= 80, 'shippingName', 'must be 2 to 80 characters')
      .check(shippingAddress.length >= 5 && shippingAddress.length <= 400, 'shippingAddress', 'must be 5 to 400 characters')
      .check(/^\d{6}$/.test(shippingPincode), 'shippingPincode', 'must be a 6-digit pincode')
      .check(/^\d{10,15}$/.test(shippingPhone), 'shippingPhone', 'must be 10 to 15 digits')
      .check(Number.isFinite(shippingFee) && shippingFee >= 0 && shippingFee <= 10000, 'shippingFee', 'must be 0 or more')
      .throwIfAny();

    try {
      return await this.store.orders.create({
        customerId,
        items,
        shippingName,
        shippingAddress,
        shippingPincode,
        shippingPhone,
        shippingFee,
      });
    } catch (err) {
      if (err.code === 'PRODUCT_NOT_FOUND') {
        throw new HttpError(404, 'NOT_FOUND', err.message);
      }
      if (err.code === 'OUT_OF_STOCK') {
        throw new HttpError(409, 'OUT_OF_STOCK', err.message, err.details);
      }
      throw err;
    }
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
