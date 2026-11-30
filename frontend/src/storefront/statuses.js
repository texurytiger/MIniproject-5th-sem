/**
 * Canonical status maps for the frontend, matching server/engines/e2-common/statuses.js and db/schema.sql 1:1.
 */

export const ORDER_STATUS = Object.freeze({
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PAID: 'PAID',
  PACKED: 'PACKED',
  SHIPPED: 'SHIPPED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
});

export const ORDER_STATUS_META = Object.freeze({
  [ORDER_STATUS.PENDING_PAYMENT]: { label: 'Pending payment', opsLabel: 'Awaiting Payment', cls: 'warn' },
  [ORDER_STATUS.PAID]: { label: 'Paid', opsLabel: 'Ready to Pick', cls: 'allow' },
  [ORDER_STATUS.PACKED]: { label: 'Packed', opsLabel: 'Packed · Ready to Ship', cls: 'packed' },
  [ORDER_STATUS.SHIPPED]: { label: 'Shipped', opsLabel: 'Dispatched', cls: 'allow' },
  [ORDER_STATUS.OUT_FOR_DELIVERY]: { label: 'Out for delivery', opsLabel: 'Out for delivery (our driver)', cls: 'allow' },
  [ORDER_STATUS.DELIVERED]: { label: 'Delivered', opsLabel: 'Delivered', cls: 'allow' },
  [ORDER_STATUS.CANCELLED]: { label: 'Cancelled', opsLabel: 'Cancelled / Failed', cls: 'deny' },
});

export const PAYMENT_STATUS = Object.freeze({
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
});

export const PAYMENT_STATUS_META = Object.freeze({
  [PAYMENT_STATUS.PENDING]: { label: 'Pending', cls: 'warn' },
  [PAYMENT_STATUS.SUCCESS]: { label: 'Success', cls: 'allow' },
  [PAYMENT_STATUS.FAILED]: { label: 'Failed', cls: 'deny' },
});

export const PAYMENT_METHOD = Object.freeze({
  UPI: 'UPI',
  CARD: 'CARD',
  NETBANKING: 'NETBANKING',
});

export const PAYMENT_METHOD_LABEL = Object.freeze({
  [PAYMENT_METHOD.UPI]: 'UPI',
  [PAYMENT_METHOD.CARD]: 'Card',
  [PAYMENT_METHOD.NETBANKING]: 'NetBanking',
});

export const CANDIDATE_STATUS = Object.freeze({
  APPLIED: 'APPLIED',
  SHORTLISTED: 'SHORTLISTED',
  INTERVIEWED: 'INTERVIEWED',
  OFFERED: 'OFFERED',
  REJECTED: 'REJECTED',
});

export const CANDIDATE_STATUS_META = Object.freeze({
  [CANDIDATE_STATUS.APPLIED]: { label: 'Applied', cls: 'warn' },
  [CANDIDATE_STATUS.SHORTLISTED]: { label: 'Shortlisted', cls: 'packed' },
  [CANDIDATE_STATUS.INTERVIEWED]: { label: 'Interviewed', cls: 'role' },
  [CANDIDATE_STATUS.OFFERED]: { label: 'Offered', cls: 'allow' },
  [CANDIDATE_STATUS.REJECTED]: { label: 'Rejected', cls: 'deny' },
});
