import { rupees } from './cart';

export const FREE_SHIPPING_MIN = 5000;

export function FreeShippingMeter({ total }) {
  const safeTotal = Math.max(0, Number(total || 0));
  const remaining = Math.max(0, FREE_SHIPPING_MIN - safeTotal);
  const pct = Math.min(100, Math.round((safeTotal / FREE_SHIPPING_MIN) * 100));
  const unlocked = remaining === 0;

  return (
    <div className={`ship-meter ${unlocked ? 'unlocked' : ''}`} role="status">
      <div className="ship-meter-text">
        {unlocked ? (
          <strong>Free shipping unlocked on this order.</strong>
        ) : (
          <span>
            Add <strong>{rupees(remaining)}</strong> more for free delivery (orders above {rupees(FREE_SHIPPING_MIN)}).
          </span>
        )}
        <span className="ship-meter-pct">{pct}%</span>
      </div>
      <div className="ship-meter-track" aria-hidden>
        <div className="ship-meter-bar" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function CartSavingsCard({ items, total }) {
  const list = items || [];
  const itemCount = list.reduce((sum, i) => sum + Number(i.qty || 1), 0);
  const mrpTotal = list.reduce((sum, i) => {
    const unitMrp = Number(i.mrp || i.price || 0);
    return sum + unitMrp * Number(i.qty || 1);
  }, 0);
  const savings = Math.max(0, mrpTotal - Number(total || 0));
  const discountPct = mrpTotal > 0 && savings > 0 ? Math.round((savings / mrpTotal) * 100) : 0;

  return (
    <div className="cart-savings">
      <div className="cs-row">
        <span>Items ({itemCount})</span>
        <span>{rupees(mrpTotal)}</span>
      </div>
      {savings > 0 && (
        <div className="cs-row saving">
          <span>Discount ({discountPct}% off)</span>
          <span>-{rupees(savings)}</span>
        </div>
      )}
      <div className="cs-row total">
        <span>Order total</span>
        <span>{rupees(total)}</span>
      </div>
      {savings > 0 && (
        <p className="cs-note">You save {rupees(savings)} on this order compared to MRP.</p>
      )}
    </div>
  );
}

