import { useEffect, useMemo, useState } from 'react';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { rupees } from '../cart';
import { Kpi } from './charts';
import {
  ORDER_STATUS,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS,
  PAYMENT_STATUS_META,
} from '../statuses';

function StatusBadge({ meta, status }) {
  const m = meta[status] || { label: status, cls: 'warn' };
  const extraStyle = status === ORDER_STATUS.PACKED
    ? { background: '#EDE9FE', color: '#5B21B6', border: '1px solid #DDD6FE' }
    : undefined;
  return (
    <span className={`badge dot ${m.cls === 'packed' ? '' : m.cls}`} style={extraStyle}>
      {m.label}
    </span>
  );
}

export function SellerOrders() {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const load = () => {
    setError('');
    api('/seller/orders')
      .then((d) => setOrders(d.orders || []))
      .catch((e) => { setError(e.message); setOrders([]); });
  };

  useEffect(() => { load(); }, []);

  const stats = useMemo(() => {
    const list = orders || [];
    const active = list.filter((o) => [ORDER_STATUS.PAID, ORDER_STATUS.PACKED].includes(o.status)).length;
    const shipped = list.filter((o) => [ORDER_STATUS.SHIPPED, ORDER_STATUS.DELIVERED].includes(o.status)).length;
    const revenue = list
      .filter((o) => o.status !== ORDER_STATUS.CANCELLED && o.status !== ORDER_STATUS.PENDING_PAYMENT)
      .reduce((s, o) => s + Number(o.total || 0), 0);
    return { total: list.length, active, shipped, revenue };
  }, [orders]);

  const shown = useMemo(() => {
    return (orders || []).filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const idHit = `ord-${o.orderId}`.includes(q) || String(o.orderId).includes(q);
        const custHit = (o.customerName || '').toLowerCase().includes(q);
        const itemHit = (o.items || []).some((it) => it.name.toLowerCase().includes(q));
        if (!idHit && !custHit && !itemHit) return false;
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  return (
    <>
      <div className="ws-head">
        <div>
          <h1>Orders</h1>
          <p>Customer orders containing your products · scoped strictly to your shop items</p>
        </div>
        <button className="btn small" onClick={load}><Icon name="refresh" />Refresh</button>
      </div>

      {error && <div className="alert error"><Icon name="alert" />{error}</div>}

      <div className="kpis">
        <Kpi icon="box" label="Total orders" value={stats.total} note="containing your products" />
        <Kpi icon="clock" label="In fulfillment" value={stats.active} note="Paid or packed" />
        <Kpi icon="truck" label="Shipped / Delivered" value={stats.shipped} note="Dispatched to buyers" tone="ok" />
        <Kpi icon="wallet" label="Your order revenue" value={rupees(stats.revenue)} note="Excluding cancelled & unpaid" small />
      </div>

      <section className="ws-card">
        <div className="chart-head" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div className="seg" style={{ flexWrap: 'wrap' }}>
            {['ALL', ...Object.values(ORDER_STATUS)].map((st) => (
              <button key={st} className={statusFilter === st ? 'on' : ''} onClick={() => setStatusFilter(st)}>
                {st === 'ALL' ? 'All' : ORDER_STATUS_META[st].label}
              </button>
            ))}
          </div>
          <div className="pt-search">
            <Icon name="search" />
            <input placeholder="Search order #, buyer, product…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        <table className="table inv">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Your Product(s)</th>
              <th>Qty</th>
              <th>Your Subtotal</th>
              <th>Status</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {orders === null && <tr><td colSpan="7" className="empty">Loading your orders…</td></tr>}
            {orders !== null && shown.length === 0 && (
              <tr><td colSpan="7" className="empty">No orders match this view.</td></tr>
            )}
            {shown.map((o) => (
              <tr key={o.orderId}>
                <td className="mono"><b>#ORD-{String(o.orderId).padStart(5, '0')}</b></td>
                <td>{o.customerName}</td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {o.items.map((it) => (
                      <span key={it.productId} className="small">
                        <b>{it.name}</b> × {it.quantity} ({rupees(it.lineTotal)})
                      </span>
                    ))}
                  </div>
                </td>
                <td><b>{o.itemCount}</b></td>
                <td><b>{rupees(o.total)}</b></td>
                <td><StatusBadge meta={ORDER_STATUS_META} status={o.status} /></td>
                <td className="small muted nowrap">{new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

export function SellerPayments() {
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const load = () => {
    setError('');
    api('/seller/payments')
      .then((d) => setPayments(d.payments || []))
      .catch((e) => { setError(e.message); setPayments([]); });
  };

  useEffect(() => { load(); }, []);

  const summary = useMemo(() => {
    const list = payments || [];
    const settled = list.filter((p) => p.status === PAYMENT_STATUS.SUCCESS).reduce((s, p) => s + Number(p.amount || 0), 0);
    const pending = list.filter((p) => p.status === PAYMENT_STATUS.PENDING).reduce((s, p) => s + Number(p.amount || 0), 0);
    const failed = list.filter((p) => p.status === PAYMENT_STATUS.FAILED).length;
    return { settled, pending, failed, count: list.length };
  }, [payments]);

  const shown = useMemo(() => {
    return (payments || []).filter((p) => statusFilter === 'ALL' || p.status === statusFilter);
  }, [payments, statusFilter]);

  return (
    <>
      <div className="ws-head">
        <div>
          <h1>Payments</h1>
          <p>Settlement ledger for your product line items across UPI, Card, and NetBanking</p>
        </div>
        <button className="btn small" onClick={load}><Icon name="refresh" />Refresh</button>
      </div>

      {error && <div className="alert error"><Icon name="alert" />{error}</div>}

      <div className="kpis">
        <Kpi icon="wallet" label="Settled earnings" value={rupees(summary.settled)} note="Completed payments" tone="ok" small />
        <Kpi icon="clock" label="Pending" value={rupees(summary.pending)} note="Awaiting confirmation" small />
        <Kpi icon="alert" label="Failed attempts" value={summary.failed} note="Declined or timed out" tone={summary.failed ? 'warn' : ''} />
        <Kpi icon="scroll" label="Transactions" value={summary.count} note="Total ledger entries" />
      </div>

      <section className="ws-card">
        <div className="chart-head" style={{ marginBottom: 14 }}>
          <div className="seg">
            {['ALL', ...Object.values(PAYMENT_STATUS)].map((st) => (
              <button key={st} className={statusFilter === st ? 'on' : ''} onClick={() => setStatusFilter(st)}>
                {st === 'ALL' ? 'All' : PAYMENT_STATUS_META[st].label}
              </button>
            ))}
          </div>
        </div>

        <table className="table inv">
          <thead>
            <tr>
              <th>Payment ID</th>
              <th>Order ID</th>
              <th>Method</th>
              <th>Status</th>
              <th>Order Status</th>
              <th>Refund</th>
              <th>Reference / Note</th>
              <th>Your Amount</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {payments === null && <tr><td colSpan="9" className="empty">Loading payments…</td></tr>}
            {payments !== null && shown.length === 0 && (
              <tr><td colSpan="9" className="empty">No payment transactions match this filter.</td></tr>
            )}
            {shown.map((tx) => (
              <tr key={tx.paymentId}>
                <td className="mono"><b>#TXN-{String(tx.paymentId).padStart(5, '0')}</b></td>
                <td className="mono">#ORD-{String(tx.orderId).padStart(5, '0')}</td>
                <td><span className="badge role">{PAYMENT_METHOD_LABEL[tx.method] || tx.method}</span></td>
                <td><StatusBadge meta={PAYMENT_STATUS_META} status={tx.status} /></td>
                <td>{tx.orderStatus ? <StatusBadge meta={ORDER_STATUS_META} status={tx.orderStatus} /> : '—'}</td>
                <td>{tx.refundStatus ? <span className="badge">{tx.refundStatus}</span> : '—'}</td>
                <td className="small muted">{tx.providerRef || tx.failureReason || '—'}</td>
                <td><b>{rupees(tx.amount)}</b></td>
                <td className="small muted nowrap">{new Date(tx.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
