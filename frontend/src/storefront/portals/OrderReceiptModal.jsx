import { useEffect } from 'react';
import Icon from '../../app/Icons';
import { BRAND } from '../../config';

const STEPS = [
  { key: 'PENDING_PAYMENT', label: 'Ordered' },
  { key: 'PAID', label: 'Paid' },
  { key: 'PACKED', label: 'Packed' },
  { key: 'SHIPPED', label: 'Dispatched' },
  { key: 'DELIVERED', label: 'Delivered' },
];

function stepIndex(status) {
  if (status === 'OUT_FOR_DELIVERY') return 3;
  const idx = STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 1;
}

function fmtINR(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}

function fmtDate(d) {
  if (!d) return 'N/A';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function OrderReceiptModal({ order, onClose }) {
  useEffect(() => {
    if (!order) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, onClose]);

  if (!order) return null;

  const cancelled = order.status === 'CANCELLED';
  const activeStep = stepIndex(order.status);
  const itemsTotal = (order.items || []).reduce((acc, item) => acc + Number(item.lineTotal || item.unitPrice * item.quantity || 0), 0);
  const shippingFee = Math.max(0, Number(order.total || 0) - itemsTotal);

  return (
    <div
      className="receipt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Order receipt #ORD-${String(order.id).padStart(5, '0')}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="receipt-dialog">
        <div className="receipt-actions no-print">
          <strong>Order Receipt</strong>
          <div className="receipt-btn-group">
            <button type="button" className="btn small primary" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button type="button" className="btn small" onClick={onClose}>
              <Icon name="x" />Close
            </button>
          </div>
        </div>

        <div className="receipt-sheet">
          <div className="receipt-brand">
            <div>
              <h2>{BRAND.name}</h2>
              <span>{BRAND.tagline}</span>
            </div>
            <div className="receipt-id">
              <b>#ORD-{String(order.id).padStart(5, '0')}</b>
              <span>Placed on {fmtDate(order.createdAt)}</span>
            </div>
          </div>

          {!cancelled ? (
            <div className="receipt-progress" aria-label="Order progress">
              {STEPS.map((st, idx) => (
                <div key={st.key} className={`receipt-step ${idx <= activeStep ? 'done' : ''}`}>
                  <span className="receipt-dot">{idx <= activeStep ? <Icon name="check" /> : idx + 1}</span>
                  <span className="receipt-step-label">{st.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="receipt-cancelled">
              Order Cancelled {order.cancelReason ? `— ${order.cancelReason}` : ''}
            </div>
          )}

          <div className="receipt-meta-grid">
            <div>
              <h4>Shipping Address</h4>
              <p><b>{order.shippingName}</b></p>
              <p>{order.shippingAddress}</p>
              <p>PIN: {order.shippingPincode} · Phone: {order.shippingPhone}</p>
            </div>
            <div>
              <h4>Order Summary</h4>
              <p>Status: <b>{order.status}</b></p>
              <p>Items: <b>{(order.items || []).length}</b></p>
              <p>Support: <b>{BRAND.supportEmail}</b></p>
            </div>
          </div>

          <table className="receipt-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Unit Price</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(order.items || []).map((item, idx) => (
                <tr key={idx}>
                  <td>{item.name}</td>
                  <td>{item.quantity}</td>
                  <td>{fmtINR(item.unitPrice)}</td>
                  <td>{fmtINR(item.lineTotal || item.unitPrice * item.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="receipt-totals">
            <div><span>Items Subtotal</span><span>{fmtINR(itemsTotal)}</span></div>
            <div><span>Shipping Fee</span><span>{shippingFee > 0 ? fmtINR(shippingFee) : 'Free'}</span></div>
            <div className="grand"><span>Total Paid</span><span>{fmtINR(order.total)}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

