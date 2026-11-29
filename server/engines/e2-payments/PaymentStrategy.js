const crypto = require('crypto');
const { HttpError, validator } = require('../../core/http');
const { PAYMENT_METHOD, PAYMENT_STATUS } = require('../e2-common/statuses');

/**
 * Abstract Strategy interface for mock payment processing (E2 OOPS).
 * Subclasses implement method, validate(details), and process(amount, details).
 */
class PaymentStrategy {
  constructor() {
    if (new.target === PaymentStrategy) {
      throw new Error('PaymentStrategy is an abstract class and cannot be instantiated directly.');
    }
  }

  /** @returns {string} Canonical payment method name */
  get method() {
    throw new Error('Subclasses must implement get method().');
  }

  /** Validate payment method details; throws HttpError(400, 'VALIDATION') on bad input. */
  validate(_details) {
    throw new Error('Subclasses must implement validate(details).');
  }

  /** Execute deterministic mock payment; returns { status, providerRef, failureReason }. */
  process(_amount, _details) {
    throw new Error('Subclasses must implement process(amount, details).');
  }
}

class UpiPaymentStrategy extends PaymentStrategy {
  get method() {
    return PAYMENT_METHOD.UPI;
  }

  validate(details = {}) {
    const upiId = String(details.upiId || '').trim();
    validator()
      .check(/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/.test(upiId), 'upiId', 'enter a valid UPI ID (e.g. name@upi)')
      .throwIfAny();
    return { ...details, upiId };
  }

  process(amount, details = {}) {
    const clean = this.validate(details);
    const id = clean.upiId.toLowerCase();
    const shouldFail = clean.simulateFailure === true || id.startsWith('fail@') || id.includes('decline');
    if (shouldFail) {
      return {
        status: PAYMENT_STATUS.FAILED,
        providerRef: null,
        failureReason: `UPI collect request for ₹${Number(amount).toFixed(2)} declined or timed out.`,
      };
    }
    return {
      status: PAYMENT_STATUS.SUCCESS,
      providerRef: `UPI-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      failureReason: null,
    };
  }
}

class CardPaymentStrategy extends PaymentStrategy {
  get method() {
    return PAYMENT_METHOD.CARD;
  }

  validate(details = {}) {
    const rawNum = String(details.cardNumber || '').replace(/[\s-]+/g, '');
    const expiry = String(details.expiry || '').trim();
    const cvv = String(details.cvv || '').trim();
    validator()
      .check(/^\d{13,19}$/.test(rawNum), 'cardNumber', 'must be 13 to 19 digits')
      .check(/^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/.test(expiry), 'expiry', 'use MM/YY format')
      .check(/^\d{3,4}$/.test(cvv), 'cvv', 'must be 3 or 4 digits')
      .throwIfAny();
    return { ...details, cardNumber: rawNum, expiry, cvv };
  }

  process(amount, details = {}) {
    const clean = this.validate(details);
    const shouldFail = clean.simulateFailure === true || clean.cardNumber.endsWith('0002') || clean.cardNumber.endsWith('9999');
    if (shouldFail) {
      return {
        status: PAYMENT_STATUS.FAILED,
        providerRef: null,
        failureReason: `Card authorization for ₹${Number(amount).toFixed(2)} declined by issuing bank.`,
      };
    }
    return {
      status: PAYMENT_STATUS.SUCCESS,
      providerRef: `CARD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      failureReason: null,
    };
  }
}

class NetBankingPaymentStrategy extends PaymentStrategy {
  get method() {
    return PAYMENT_METHOD.NETBANKING;
  }

  validate(details = {}) {
    const bankCode = String(details.bankCode || '').trim().toUpperCase();
    validator()
      .check(/^[A-Z0-9_]{2,30}$/.test(bankCode), 'bankCode', 'select or enter a valid bank code (e.g. HDFC, SBI, ICICI)')
      .throwIfAny();
    return { ...details, bankCode };
  }

  process(amount, details = {}) {
    const clean = this.validate(details);
    const shouldFail = clean.simulateFailure === true || clean.bankCode === 'FAIL_BANK' || clean.bankCode === 'TEST_FAIL';
    if (shouldFail) {
      return {
        status: PAYMENT_STATUS.FAILED,
        providerRef: null,
        failureReason: `NetBanking gateway session (${clean.bankCode}) failed for ₹${Number(amount).toFixed(2)}.`,
      };
    }
    return {
      status: PAYMENT_STATUS.SUCCESS,
      providerRef: `NB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      failureReason: null,
    };
  }
}

module.exports = {
  PaymentStrategy,
  UpiPaymentStrategy,
  CardPaymentStrategy,
  NetBankingPaymentStrategy,
};
