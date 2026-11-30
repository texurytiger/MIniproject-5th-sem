/**
 * Canonical domain status enums shared 1:1 across DB schemas, E2 domain logic, API responses, and frontend UI.
 * Alignment with Design Pages O-4: one canonical set of status names (never mix PAID vs CONFIRMED, always include PENDING).
 */

const ORDER_STATUS = Object.freeze({
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PAID: 'PAID',
  PACKED: 'PACKED',
  SHIPPED: 'SHIPPED',                     // handed to an outside courier (pincodes we do not deliver to)
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',   // with one of our own drivers today
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
});

const PAYMENT_STATUS = Object.freeze({
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
});

const PAYMENT_METHOD = Object.freeze({
  UPI: 'UPI',
  CARD: 'CARD',
  NETBANKING: 'NETBANKING',
});

const CANDIDATE_STATUS = Object.freeze({
  APPLIED: 'APPLIED',
  SHORTLISTED: 'SHORTLISTED',
  INTERVIEWED: 'INTERVIEWED',
  OFFERED: 'OFFERED',
  REJECTED: 'REJECTED',
});

const PRODUCT_STATUS = Object.freeze({
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  SOLD_OUT: 'SOLD_OUT',
});

const SHOP_STATUS = Object.freeze({
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
});

const ORDER_TRANSITIONS = Object.freeze({
  [ORDER_STATUS.PENDING_PAYMENT]: [ORDER_STATUS.PAID, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PAID]: [ORDER_STATUS.PACKED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PACKED]: [ORDER_STATUS.SHIPPED, ORDER_STATUS.OUT_FOR_DELIVERY, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.SHIPPED]: [ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED],
  // A failed doorstep attempt brings the parcel back to the warehouse (PACKED) for another run.
  [ORDER_STATUS.OUT_FOR_DELIVERY]: [ORDER_STATUS.DELIVERED, ORDER_STATUS.PACKED],
  [ORDER_STATUS.DELIVERED]: [],
  [ORDER_STATUS.CANCELLED]: [],
});

module.exports = {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
  CANDIDATE_STATUS,
  PRODUCT_STATUS,
  SHOP_STATUS,
  ORDER_TRANSITIONS,
};
