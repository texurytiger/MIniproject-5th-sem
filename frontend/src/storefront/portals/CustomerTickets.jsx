import { useCallback, useEffect, useState } from 'react';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { CATEGORY_LABEL, Thread } from './SupportTickets';
import { useFlash } from '../../app/toast';

const errText = (e) => (e.details && typeof e.details === 'object' ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message);
const OUTCOME = { REFUND: 'Refund requested: Finance is reviewing it', EXCHANGE: 'A replacement is on its way', NO_ACTION: 'Closed' };

/** Customer: report a problem with an order, follow the conversation with support, and see the outcome. */
export default function CustomerTickets() {
  const [tickets, setTickets] = useState(null);
  const [orders, setOrders] = useState([]);
  const [open, setOpen] = useState(null);       // full ticket
  const [form, setForm] = useState(null);       // new ticket form state
  const [reply, setReply] = useState('');
  const [msg, setMsg] = useFlash();

  const load = useCallback(() => api('/my/tickets').then((d) => setTickets(d.tickets)).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => {
    load();
    api('/customer/orders').then((d) => setOrders((d.orders || []).filter((o) => o.status !== 'PENDING_PAYMENT'))).catch(() => {});
  }, [load]);

  async function create(e) {
    e.preventDefault(); setMsg(null);
    try {
      const { ticket } = await api('/my/tickets', { method: 'POST', body: { ...form, orderId: Number(form.orderId) } });
      setForm(null); setOpen(ticket); load(); setMsg({ ok: 'Thanks. Our support team will reply here.' });
    } catch (ex) { setMsg({ err: errText(ex) }); }
  }
  async function send() {
    setMsg(null);
    try { const { ticket } = await api(`/my/tickets/${open.id}/messages`, { method: 'POST', body: { body: reply } }); setOpen(ticket); setReply(''); load(); } catch (e) { setMsg({ err: errText(e) }); }
  }

  return (
    <div>
      {msg && msg.ok && <div className="alert ok"><Icon name="check" />{msg.ok}</div>}
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}
      {!form && <button className="btn small primary" onClick={() => { setForm({ orderId: orders[0] ? String(orders[0].id) : '', category: 'DAMAGED', subject: '', body: '' }); setOpen(null); }} disabled={!orders.length}><Icon name="info" />Report a problem with an order</button>}
      {!orders.length && <p className="small muted">Problems can be reported once you have a paid order.</p>}

      {form && (
        <form className="card" onSubmit={create} style={{ marginTop: 10 }}>
          <div className="staff-form">
            <label>Order
              <select value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
                {orders.map((o) => <option key={o.id} value={o.id}>#{o.id} · {o.items.map((i) => i.name).join(', ').slice(0, 50)} · {o.status.toLowerCase()}</option>)}
              </select>
            </label>
            <label>What went wrong?
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label style={{ gridColumn: '1 / -1' }}>Short title<input value={form.subject} maxLength={120} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Speaker grille is cracked" /></label>
            <label style={{ gridColumn: '1 / -1' }}>Tell us more
              <textarea value={form.body} maxLength={1000} onChange={(e) => setForm({ ...form, body: e.target.value })} style={{ minHeight: 70 }} placeholder="What happened, and what would you like us to do?" />
            </label>
            <div className="row-actions">
              <button className="btn primary" disabled={form.subject.trim().length < 3 || form.body.trim().length < 2}>Send to support</button>
              <button type="button" className="btn ghost" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </div>
        </form>
      )}

      <div className="tk-layout" style={{ marginTop: 12 }}>
        <div className="tk-list">
          {tickets === null && <p className="muted small">Loading…</p>}
          {tickets && !tickets.length && <p className="muted small">No support requests yet.</p>}
          {(tickets || []).map((t) => (
            <button key={t.id} className={`tk-item ${open && open.id === t.id ? 'on' : ''}`} onClick={() => api(`/my/tickets/${t.id}`).then((d) => { setOpen(d.ticket); setForm(null); })}>
              <b>{t.subject}</b>
              <span>Order #{t.orderId} · {CATEGORY_LABEL[t.category]}</span>
              <span>{t.status === 'OPEN' ? 'Open' : OUTCOME[t.resolution]}</span>
            </button>
          ))}
        </div>
        {open && (
          <section className="card">
            <h3 style={{ margin: 0 }}>{open.subject}</h3>
            <p className="small muted" style={{ margin: '2px 0 0' }}>Order #{open.orderId} · {CATEGORY_LABEL[open.category]}</p>
            <Thread ticket={open} />
            {open.status === 'OPEN' ? (
              <div className="tk-box">
                <textarea placeholder="Add a message" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1000} />
                <button className="btn" disabled={reply.trim().length < 2} onClick={send}>Send</button>
              </div>
            ) : (
              <div className="alert ok"><Icon name="check" />
                <span>{OUTCOME[open.resolution]}.{open.exchangeOrderId ? ` Replacement order #${open.exchangeOrderId}.` : ''}{open.refundId ? ` Refund status: ${String(open.refundStatus || '').toLowerCase()}.` : ''}</span>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
