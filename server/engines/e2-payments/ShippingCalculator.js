const defaultData = require('../e3-data');
const config = require('../../config');
const { haversineKm } = require('../e1-routing/route');

/**
 * E2 · shipping fee (decided 30 Nov): computed on the SERVER only, never taken from the browser.
 *   Inside our delivery zones (own drivers):  base + perKm × straight-line km from the warehouse
 *   Outside them (courier):                   flat outstation fee
 *   Subtotal at or above freeAbove:           free
 * All numbers come from .env (config.checkout), so the business can change them without code changes.
 */
class ShippingCalculator {
  constructor({ store = defaultData, settings = config.checkout, warehouse = config.warehouse } = {}) {
    this.store = store;
    this.settings = settings;
    this.warehouse = warehouse;
  }

  /** Where a pincode is delivered from: { kind: 'LOCAL', km, area } or { kind: 'COURIER' }. */
  async locate(pincode) {
    const zone = await this.store.delivery.zone(pincode);
    if (!zone) return { kind: 'COURIER', km: null, area: null };
    return { kind: 'LOCAL', km: Math.round(haversineKm(this.warehouse, zone) * 10) / 10, area: zone.area };
  }

  /** Fee for a subtotal at a located destination (pure: easy to unit-test and to call inside the order transaction). */
  feeFor(subtotal, place) {
    const s = this.settings;
    if (subtotal >= s.freeShippingAbove) return 0;
    if (place.kind === 'LOCAL') return Math.round(s.shippingBase + s.shippingPerKm * place.km);
    return s.shippingOutstation;
  }

  /** A full quote for the checkout page. */
  async quote(pincode, subtotal) {
    const place = await this.locate(pincode);
    const fee = this.feeFor(subtotal, place);
    return { ...place, fee, subtotal, total: subtotal + fee, freeAbove: this.settings.freeShippingAbove };
  }
}

module.exports = { ShippingCalculator };
