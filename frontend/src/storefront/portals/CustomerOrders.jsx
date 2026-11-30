import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { BRAND } from '../../config';

const STATUS_META = {
  PAID: { label: 'Paid · Preparing your order', bg: '#FFF7EB', border: '#F3DCAC', text: '#B4561F' },
  PACKED: { label: 'Packed', bg: '#F6F0FC', border: '#D8C3EE', text: '#592F8A' },
  SHIPPED: { label: 'On the way · With courier', bg: '#EBF4FE', border: '#BAD9FB', text: '#185FA5' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery today', bg: '#EBF4FE', border: '#BAD9FB', text: '#185FA5' },
  DELIVERED: { label: 'Delivered', bg: '#EBF7EE', border: '#BFE3CE', text: '#1B6E3E' },
  CANCELLED: { label: 'Cancelled', bg: '#FCEBEA', border: '#F6C1BD', text: '#A62822' },
  PENDING_PAYMENT: { label: 'Awaiting Payment', bg: '#FFF7EB', border: '#F3DCAC', text: '#B4561F' },
};

function fmtINR(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}

function fmtDate(d) {
  if (!d) return '—';
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return String(d);
  }
}

/* =========================================================================
   Timeline & Tracking Modal
   ========================================================================= */
function TimelineModal({ order, onClose }) {
  const isCancelled = order.status === 'CANCELLED';
  const steps = [
    { key: 'PLACED', label: 'Order Placed', note: 'Order details recorded in system' },
    { key: 'PAID', label: 'Payment Confirmed', note: 'Mock payment verified' },
    { key: 'PACKED', label: 'Packed in Warehouse', note: 'Boxed and barcoded at fulfillment bay' },
    { key: 'SHIPPED', label: order.status === 'SHIPPED' ? 'With courier' : 'Out for delivery', note: 'On its way to you' },
    { key: 'DELIVERED', label: 'Delivered', note: 'Handed over to customer' },
  ];

  // Determine active step index. Our own driver (OUT_FOR_DELIVERY) and an outside courier (SHIPPED) are the same step.
  const statusOrder = ['PENDING_PAYMENT', 'PAID', 'PACKED', 'SHIPPED', 'DELIVERED'];
  let currentIdx = statusOrder.indexOf(order.status === 'OUT_FOR_DELIVERY' ? 'SHIPPED' : order.status);
  // The real latest event (no invented courier or tracking number).
  const latest = (order.timeline || [])[order.timeline ? order.timeline.length - 1 : 0];
  if (currentIdx === -1) currentIdx = 1;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 640, width: '100%', padding: '24px 28px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #EFEAE2', paddingBottom: 14, marginBottom: 18 }}>
          <div>
            <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, fontFamily: 'var(--serif)' }}>Order Timeline &amp; Tracking</h2>
            <div style={{ fontSize: 12, color: '#777', marginTop: 2 }}>
              #ORD-{String(order.id).padStart(5, '0')} · {fmtINR(order.total)}
            </div>
          </div>
          <button className="btn small outline" onClick={onClose} style={{ cursor: 'pointer' }}>Close</button>
        </div>

        {/* Progress Bar / Stepper */}
        {isCancelled ? (
          <div style={{ background: '#FCEBEA', border: '1px solid #F6C1BD', color: '#A62822', borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="alert" />
            <div>
              <b>This order was cancelled</b>
              <div style={{ fontSize: 12, color: '#6A1A16', marginTop: 2 }}>
                {order.cancelReason || 'Fulfillment was cancelled or rejected by customer/operations.'}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ marginBottom: 24, padding: '12px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 14, left: 24, right: 24, height: 2, background: '#E0D8CE', zIndex: 0 }} />
              {steps.map((st, i) => {
                const reached = i <= currentIdx;
                const isCurrent = i === currentIdx;
                return (
                  <div key={st.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', zIndex: 1, width: 80, textAlign: 'center' }}>
                    <div style={{ width: 28, height: 28, borderRadius: '50%', background: reached ? '#2F6B3F' : '#E0D8CE', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, border: isCurrent ? '3px solid #BFE3CE' : 'none' }}>
                      {reached ? '✓' : i + 1}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: reached ? 700 : 500, color: reached ? '#1D1916' : '#888', marginTop: 6, lineHeight: 1.2 }}>
                      {st.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Shipping address & Courier details */}
        <div style={{ background: '#FAF7F3', border: '1px solid #EAE2D8', borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ color: '#777', textTransform: 'uppercase', fontSize: 10, fontWeight: 700, letterSpacing: '0.04em' }}>Delivering To</div>
              <div style={{ fontWeight: 600, color: '#1D1916', marginTop: 2 }}>{order.shippingName}</div>
              <div style={{ color: '#555', marginTop: 2 }}>{order.shippingAddress}</div>
              <div style={{ color: '#555' }}>PIN: {order.shippingPincode} · Ph: {order.shippingPhone}</div>
            </div>
            <div>
              <div style={{ color: '#777', textTransform: 'uppercase', fontSize: 10, fontWeight: 700, letterSpacing: '0.04em' }}>Delivery &amp; Status</div>
              <div style={{ fontWeight: 600, color: '#1D1916', marginTop: 2 }}>
                {{
                  OUT_FOR_DELIVERY: `${BRAND.name} delivery · Out for delivery today`,
                  SHIPPED: 'Outside courier · On the way',
                  DELIVERED: 'Delivered',
                  CANCELLED: 'Cancelled',
                }[order.status] || 'Being prepared at our warehouse'}
              </div>
              {latest && latest.note && (
                <div style={{ color: '#1B6E3E', fontWeight: 600, marginTop: 2 }}>{latest.note}</div>
              )}
            </div>
          </div>
        </div>

        {/* Detailed Timeline Events */}
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12, color: '#1D1916' }}>Chronological Event Log:</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(order.timeline || []).map((ev, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', paddingBottom: 10, borderBottom: idx < order.timeline.length - 1 ? '1px dashed #EAE2D8' : 'none' }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#B4561F', marginTop: 5, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b style={{ fontSize: 12, color: '#1D1916' }}>{ev.toStatus || ev.status || 'STATUS_UPDATE'}</b>
                  <span style={{ fontSize: 11, color: '#888' }}>{fmtDate(ev.createdAt)}</span>
                </div>
                <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>{ev.note}</div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 20, textAlign: 'right', borderTop: '1px solid #EFEAE2', paddingTop: 14 }}>
          <button className="btn small primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   Cancel Order Modal
   ========================================================================= */
function CancelModal({ order, onClose, onSuccess }) {
  const [reason, setReason] = useState('Found a better price elsewhere');
  const [custom, setCustom] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErr('');
    try {
      const finalReason = reason === 'Other' ? (custom.trim() || 'Customer requested cancellation') : reason;
      await api(`/customer/orders/${order.id}/cancel`, { method: 'POST', body: { reason: finalReason } });
      onSuccess(order.id, finalReason);
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not cancel order');
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 520, width: '100%', padding: '24px 28px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #EFEAE2', paddingBottom: 12, marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, color: '#A62822' }}>Cancel Order #ORD-{String(order.id).padStart(5, '0')}</h2>
          <button className="btn small outline" onClick={onClose}>Close</button>
        </div>

        <p style={{ fontSize: 13, color: '#555', lineHeight: 1.5, marginBottom: 16 }}>
          Are you sure you want to cancel this order? Since this order has not been packed yet, your reservation will be released immediately and full refund initiated.
        </p>

        {err && <div className="alert error" style={{ marginBottom: 14 }}><Icon name="alert" />{err}</div>}

        <form onSubmit={submit}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#1D1916' }}>Please select a reason:</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {[
              'Found a better price elsewhere',
              'Ordered by mistake / duplicate order',
              'Delivery address needs to be changed',
              'Estimated delivery takes too long',
              'Other',
            ].map((r) => (
              <label key={r} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
                <input type="radio" name="cancelReason" checked={reason === r} onChange={() => setReason(r)} />
                {r}
              </label>
            ))}
          </div>

          {reason === 'Other' && (
            <textarea
              placeholder="Describe your reason..."
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13, marginBottom: 16, height: 70 }}
            />
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid #EFEAE2', paddingTop: 14 }}>
            <button type="button" className="btn small outline" onClick={onClose} disabled={submitting}>Never mind</button>
            <button type="submit" className="btn small" style={{ background: '#A62822', color: '#fff', border: 'none' }} disabled={submitting}>
              {submitting ? 'Cancelling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   Request Refund Modal
   ========================================================================= */
function RefundModal({ order, onClose, onSuccess }) {
  const [reason, setReason] = useState('Item damaged during transit');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (details.trim().length < 5) {
      setErr('Please provide at least a few words describing the issue (min 5 chars).');
      return;
    }
    setSubmitting(true);
    setErr('');
    try {
      const fullText = `${reason}: ${details.trim()}`;
      await api(`/customer/orders/${order.id}/refund`, { method: 'POST', body: { reason: fullText } });
      onSuccess(order.id, fullText);
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not submit refund request');
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 520, width: '100%', padding: '24px 28px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #EFEAE2', paddingBottom: 12, marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, color: '#1B6E3E' }}>Request Return / Refund</h2>
          <button className="btn small outline" onClick={onClose}>Close</button>
        </div>

        <div style={{ background: '#FAF7F3', border: '1px solid #EAE2D8', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 12 }}>
          <b>Order #ORD-{String(order.id).padStart(5, '0')}</b> · Total {fmtINR(order.total)}
          <div style={{ color: '#666', marginTop: 2 }}>Item delivered. Return requests are reviewed by Finance and picked up by our courier within 48 hours.</div>
        </div>

        {err && <div className="alert error" style={{ marginBottom: 14 }}><Icon name="alert" />{err}</div>}

        <form onSubmit={submit}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#1D1916' }}>Reason for return:</div>
          <select value={reason} onChange={(e) => setReason(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', marginBottom: 14, fontSize: 13 }}>
            <option value="Item damaged during transit">Item arrived damaged or cracked</option>
            <option value="Defective or not functioning">Product is defective / not functioning</option>
            <option value="Wrong item received">Wrong item or size delivered</option>
            <option value="Quality not as expected">Material/Quality not as described</option>
            <option value="Changed mind">Don't need it anymore</option>
          </select>

          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: '#1D1916' }}>Describe issue in detail:</div>
          <textarea
            placeholder="Please mention specific defects or unboxing details..."
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13, marginBottom: 16, height: 75 }}
            required
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid #EFEAE2', paddingTop: 14 }}>
            <button type="button" className="btn small outline" onClick={onClose} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn small primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Refund Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   Printable Invoice Modal (Task 9: Invoices)
   ========================================================================= */
function InvoiceModal({ order, onClose }) {
  const invNo = `INV-2026-${String(order.id).padStart(5, '0')}`;
  const subtotal = Number(order.subtotal || order.total || 0);
  const tax = Math.round(subtotal * 0.18);
  const grandTotal = Number(order.total || (subtotal + Number(order.shippingFee || 0)));

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 680, width: '100%', padding: '28px 32px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #1D1916', paddingBottom: 16, marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 24, margin: 0, fontWeight: 800, fontFamily: 'var(--serif)', letterSpacing: '-0.02em' }}>TAX INVOICE</h1>
            <div style={{ fontSize: 12, color: '#777', marginTop: 4 }}>ShopRBAC Team 3 Retail Ltd. · GSTIN: 29AABCU9603R1Z7</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 13, fontWeight: 700, fontFamily: 'monospace' }}>{invNo}</div>
            <div style={{ fontSize: 11, color: '#666', marginTop: 2 }}>Date: {fmtDate(order.createdAt)}</div>
          </div>
        </div>

        {/* Addresses */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 22, fontSize: 12, lineHeight: 1.5 }}>
          <div style={{ background: '#FAF8F5', padding: '12px 16px', borderRadius: 8, border: '1px solid #EFEAE2' }}>
            <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: 10, color: '#777', letterSpacing: '0.04em' }}>Sold &amp; Dispatched By</div>
            <div style={{ fontWeight: 600, color: '#1D1916', marginTop: 3 }}>Team 3 Warehouse Center (Hub BLR-01)</div>
            <div style={{ color: '#555' }}>Indiranagar Central Fulfillment Depot, Bengaluru 560038</div>
          </div>
          <div style={{ background: '#FAF8F5', padding: '12px 16px', borderRadius: 8, border: '1px solid #EFEAE2' }}>
            <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: 10, color: '#777', letterSpacing: '0.04em' }}>Billed &amp; Shipped To</div>
            <div style={{ fontWeight: 600, color: '#1D1916', marginTop: 3 }}>{order.shippingName}</div>
            <div style={{ color: '#555' }}>{order.shippingAddress}</div>
            <div style={{ color: '#555' }}>PIN: {order.shippingPincode} · Tel: {order.shippingPhone}</div>
          </div>
        </div>

        {/* Itemized Table */}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 20 }}>
          <thead>
            <tr style={{ background: '#1D1916', color: '#fff', textAlign: 'left' }}>
              <th style={{ padding: '8px 12px', fontWeight: 600 }}>Item Description</th>
              <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'center' }}>SKU</th>
              <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'right' }}>Price</th>
              <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'center' }}>Qty</th>
              <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {(order.items || []).map((it, idx) => (
              <tr key={idx} style={{ borderBottom: '1px solid #EFEAE2' }}>
                <td style={{ padding: '10px 12px', fontWeight: 600 }}>{it.name}</td>
                <td style={{ padding: '10px 12px', textAlign: 'center', fontFamily: 'monospace', color: '#666' }}>T3-{String(it.productId).padStart(4, '0')}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtINR(it.unitPrice)}</td>
                <td style={{ padding: '10px 12px', textAlign: 'center' }}>{it.quantity}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600 }}>{fmtINR(it.lineTotal || it.unitPrice * it.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Summary Calculation */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 24 }}>
          <div style={{ width: 260, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', color: '#666' }}>
              <span>Subtotal:</span>
              <span>{fmtINR(subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', color: '#666' }}>
              <span>Shipping Fee:</span>
              <span>{order.shippingFee ? fmtINR(order.shippingFee) : 'FREE'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', color: '#666' }}>
              <span>Taxes (18% Included):</span>
              <span>{fmtINR(tax)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '2px solid #1D1916', fontWeight: 700, fontSize: 15, marginTop: 4 }}>
              <span>Grand Total:</span>
              <span>{fmtINR(grandTotal)}</span>
            </div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid #EFEAE2', paddingTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 11, color: '#888' }}>
            Payment Status: <b>{order.status === 'CANCELLED' ? 'REFUNDED' : 'SETTLED (ONLINE)'}</b> · Authorized Computer-Generated Slip
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn small outline" onClick={onClose}>Close</button>
            <button className="btn small primary" onClick={() => window.print()}>Print Invoice</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   Main Customer Orders Component
   ========================================================================= */
export default function CustomerOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [timelineOrder, setTimelineOrder] = useState(null);
  const [cancelOrder, setCancelOrder] = useState(null);
  const [refundOrder, setRefundOrder] = useState(null);
  const [invoiceOrder, setInvoiceOrder] = useState(null);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await api('/customer/orders');
      setOrders(res.orders || []);
    } catch {
      // Fallback in case of server error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleCancelSuccess = (id, reason) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === id
          ? {
              ...o,
              status: 'CANCELLED',
              cancelReason: reason,
              timeline: [
                ...(o.timeline || []),
                { toStatus: 'CANCELLED', note: `Customer cancellation: ${reason}`, createdAt: new Date().toISOString() },
              ],
            }
          : o
      )
    );
  };

  const handleRefundSuccess = (id, reason) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === id
          ? {
              ...o,
              refundRequested: true,
              refundReason: reason,
              timeline: [
                ...(o.timeline || []),
                { toStatus: 'REFUND_REQUESTED', note: `Refund requested: ${reason}`, createdAt: new Date().toISOString() },
              ],
            }
          : o
      )
    );
  };

  const filteredOrders = orders.filter((o) => {
    if (filter === 'ACTIVE') return o.status === 'PAID' || o.status === 'PACKED';
    if (filter === 'SHIPPED') return o.status === 'SHIPPED' || o.status === 'OUT_FOR_DELIVERY';
    if (filter === 'DELIVERED') return o.status === 'DELIVERED';
    if (filter === 'CANCELLED') return o.status === 'CANCELLED';
    return true;
  });

  if (loading) {
    return <div style={{ padding: '24px 0', color: '#888', fontStyle: 'italic' }}>Loading your orders...</div>;
  }

  if (orders.length === 0) {
    return (
      <div className="orders-empty">
        <Icon name="box" />
        <div>
          <b>You haven't placed any orders yet.</b>
          <span>When you shop, your order tracking, live warehouse timelines, cancellations and invoices appear here.</span>
        </div>
        <Link to="/" className="btn small">Continue shopping</Link>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid #EAE2D8', paddingBottom: 10, flexWrap: 'wrap' }}>
        {[
          { key: 'ALL', label: `All Orders (${orders.length})` },
          { key: 'ACTIVE', label: `In Progress (${orders.filter((o) => o.status === 'PAID' || o.status === 'PACKED').length})` },
          { key: 'SHIPPED', label: `On the Way (${orders.filter((o) => o.status === 'SHIPPED' || o.status === 'OUT_FOR_DELIVERY').length})` },
          { key: 'DELIVERED', label: `Delivered (${orders.filter((o) => o.status === 'DELIVERED').length})` },
          { key: 'CANCELLED', label: `Cancelled (${orders.filter((o) => o.status === 'CANCELLED').length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            style={{
              padding: '6px 14px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 600,
              border: filter === tab.key ? '1px solid #1D1916' : '1px solid #E4DDD3',
              background: filter === tab.key ? '#1D1916' : '#FAF8F5',
              color: filter === tab.key ? '#fff' : '#6E675D',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Order Cards List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {filteredOrders.map((order) => {
          const meta = STATUS_META[order.status] || STATUS_META.PAID;
          const canCancel = order.status === 'PAID' || order.status === 'PENDING_PAYMENT';
          const canRefund = order.status === 'DELIVERED' && !order.refundRequested;

          return (
            <div
              key={order.id}
              style={{
                background: '#FEFCF8',
                border: '1px solid #E4DDD3',
                borderRadius: 10,
                overflow: 'hidden',
                boxShadow: '0 2px 6px rgba(18,16,14,0.02)',
              }}
            >
              {/* Card Header */}
              <div
                style={{
                  background: '#F9F5F0',
                  borderBottom: '1px solid #EAE2D8',
                  padding: '12px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <div>
                    <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700, letterSpacing: '0.04em' }}>Order Number</span>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#1D1916', fontFamily: 'monospace' }}>#ORD-{String(order.id).padStart(5, '0')}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700, letterSpacing: '0.04em' }}>Placed On</span>
                    <div style={{ fontSize: 13, color: '#444' }}>{fmtDate(order.createdAt)}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700, letterSpacing: '0.04em' }}>Total Amount</span>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#1D1916' }}>{fmtINR(order.total)}</div>
                  </div>
                </div>

                {/* Status Badges */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span
                    style={{
                      background: meta.bg,
                      color: meta.text,
                      border: `1px solid ${meta.border}`,
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {meta.label}
                  </span>

                  {order.refundRequested && (
                    <span style={{ background: '#EBF3FA', color: '#1A568C', border: '1px solid #BFD8F0', padding: '4px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                      Refund Requested
                    </span>
                  )}
                </div>
              </div>

              {/* Card Body - Products */}
              <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(order.items || []).map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 14, borderBottom: idx < order.items.length - 1 ? '1px solid #F0EAE1' : 'none', paddingBottom: idx < order.items.length - 1 ? 12 : 0 }}>
                    <div style={{ width: 48, height: 48, borderRadius: 6, background: '#EDE6DE', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {item.image ? (
                        <img src={`/img/products/${item.image}.png`} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
                      ) : (
                        <Icon name="box" />
                      )}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: '#1D1916' }}>{item.name}</div>
                      <div style={{ fontSize: 11, color: '#777', marginTop: 2 }}>
                        Qty: <b>{item.quantity}</b> · Price: {fmtINR(item.unitPrice)}
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#1D1916' }}>
                      {fmtINR(item.lineTotal || item.unitPrice * item.quantity)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Card Footer - Actions */}
              <div
                style={{
                  background: '#FCFAF7',
                  borderTop: '1px solid #EAE2D8',
                  padding: '12px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, color: '#666' }}>
                  Shipping to <b>{order.shippingName}</b> ({order.shippingPincode})
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {/* Timeline Button */}
                  <button
                    className="btn small outline"
                    onClick={() => setTimelineOrder(order)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                  >
                    <Icon name="arrow" /> Timeline &amp; Tracking
                  </button>

                  {/* Invoice Button */}
                  <button
                    className="btn small outline"
                    onClick={() => setInvoiceOrder(order)}
                    style={{ cursor: 'pointer' }}
                  >
                    View Invoice
                  </button>

                  {/* Cancel Button */}
                  {canCancel && (
                    <button
                      className="btn small"
                      onClick={() => setCancelOrder(order)}
                      style={{ background: '#FCEBEA', border: '1px solid #F6C1BD', color: '#A62822', cursor: 'pointer' }}
                    >
                      Cancel Order
                    </button>
                  )}

                  {/* Refund Button */}
                  {canRefund && (
                    <button
                      className="btn small"
                      onClick={() => setRefundOrder(order)}
                      style={{ background: '#E8F5EE', border: '1px solid #BFE3CE', color: '#1B6E3E', cursor: 'pointer' }}
                    >
                      Return / Refund
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modals */}
      {timelineOrder && <TimelineModal order={timelineOrder} onClose={() => setTimelineOrder(null)} />}
      {cancelOrder && <CancelModal order={cancelOrder} onClose={() => setCancelOrder(null)} onSuccess={handleCancelSuccess} />}
      {refundOrder && <RefundModal order={refundOrder} onClose={() => setRefundOrder(null)} onSuccess={handleRefundSuccess} />}
      {invoiceOrder && <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />}
    </div>
  );
}
