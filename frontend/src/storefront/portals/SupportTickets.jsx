import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { rupees } from '../cart';
import { useFlash } from '../../app/toast';

export const CATEGORY_LABEL = {
  DAMAGED: 'Item arrived damaged', WRONG_ITEM: 'Wrong item sent', MISSING_ITEM: 'Item missing from parcel',
  NOT_DELIVERED: 'Order not delivered', QUALITY: 'Quality problem', OTHER: 'Something else',
};
const RESOLUTION_LABEL = { REFUND: 'Refund requested', EXCHANGE: 'Replacement sent', NO_ACTION: 'No action' };
const when = (t) => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const errText = (e) => (e.details && typeof e.details === 'object' && !e.details.productId ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message);

/** The message thread, shared by the customer and the support views. */
export function Thread({ ticket }) {
  return (
    <div className="tk-thread">
      {ticket.messages.map((m) => (
        <div key={m.id} className={`tk-msg ${m.authorRole === 'CUSTOMER' ? '' : 'staff'}`}>
          <header>{m.authorRole === 'CUSTOMER' ? (m.authorName || 'Customer') : `${m.authorName || 'Support'} · support`} · {when(m.createdAt)}</header>
          <p>{m.body}</p>
        </div>
      ))}
    </div>
  );
}

function Resolve({ ticket, order, onDone }) {
  const [resolution, setResolution] = useState('REFUND');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState(() => (order ? order.items.map((i) => i.productId) : []));
  const [msg, setMsg] = useFlash();
  const delivered = order && order.status === 'DELIVERED';
  async function submit() {
    setMsg(null);
    try {
      await api(`/support/tickets/${ticket.id}/resolve`, { method: 'POST', body: { resolution, note, productIds: resolution === 'EXCHANGE' ? picked : undefined } });
      onDone();
    } catch (e) { setMsg(errText(e)); }
  }
  return (
    <div className="pt-card" style={{ marginTop: 10 }}>
      <h3 style={{ margin: '0 0 6px' }}>Resolve this ticket</h3>
      <div className="seg" style={{ marginBottom: 8 }}>
        {['REFUND', 'EXCHANGE', 'NO_ACTION'].map((r) => <button key={r} className={resolution === r ? 'on' : ''} onClick={() => setResolution(r)}>{RESOLUTION_LABEL[r].replace(' requested', '').replace(' sent', '')}</button>)}
      </div>
      <p className="small muted" style={{ margin: '0 0 8px' }}>
        {resolution === 'REFUND' && `Creates a refund request for ${order ? rupees(order.total) : 'the order'}. Finance approves the money (associates up to their limit, officers above it).`}
        {resolution === 'EXCHANGE' && (delivered ? 'Creates a free replacement order for the ticked items. Stock is reserved and it joins the warehouse queue.' : 'Only possible once the order is delivered.')}
        {resolution === 'NO_ACTION' && 'Closes the ticket with your explanation.'}
      </p>
      {resolution === 'EXCHANGE' && order && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
          {order.items.map((i) => (
            <label key={i.productId} className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={picked.includes(i.productId)} onChange={() => setPicked((p) => (p.includes(i.productId) ? p.filter((x) => x !== i.productId) : [...p, i.productId]))} />
              {i.name} × {i.quantity} <span className="muted">(in stock: {i.stock})</span>
            </label>
          ))}
        </div>
      )}
      <div className="tk-box">
        <textarea placeholder="What you decided and why. The customer sees this." value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        <button className="btn primary" disabled={note.trim().length < 3 || (resolution === 'EXCHANGE' && (!delivered || !picked.length))} onClick={submit}>Resolve</button>
      </div>
      {msg && <span className="inv-msg err">{msg}</span>}
    </div>
  );
}

/** Customer support queue: open tickets first; reply; resolve with a refund request, an exchange or no action. */
export default function SupportTickets() {
  const { can } = useAuth();
  const [status, setStatus] = useState('OPEN');
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(null);           // { ticket, order }
  const [reply, setReply] = useState('');
  const [msg, setMsg] = useFlash();

  const loadList = useCallback(() => api(`/support/tickets${status ? `?status=${status}` : ''}`).then((d) => setList(d.tickets)).catch((e) => setMsg({ err: e.message })), [status]);
  const open = useCallback((id) => api(`/support/tickets/${id}`).then(setSel).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => { loadList(); }, [loadList]);

  async function send() {
    setMsg(null);
    try { const d = await api(`/support/tickets/${sel.ticket.id}/messages`, { method: 'POST', body: { body: reply } }); setSel({ ...sel, ticket: d.ticket }); setReply(''); loadList(); } catch (e) { setMsg({ err: errText(e) }); }
  }

  return (
    <div className="pt-stack">
      <div className="pt-head">
        <div><h1>Support tickets</h1><p className="muted">Customers report a problem with an order. Reply, then resolve it with a refund request, a replacement, or an explanation.</p></div>
        <span className="spacer" />
        <div className="seg">
          {[['OPEN', 'Open'], ['RESOLVED', 'Resolved'], ['', 'All']].map(([k, l]) => <button key={l} className={status === k ? 'on' : ''} onClick={() => { setStatus(k); setSel(null); }}>{l}</button>)}
        </div>
      </div>
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}
      <div className="tk-layout">
        <div className="tk-list">
          {list === null && <p className="muted">Loading…</p>}
          {list && !list.length && <p className="muted">No tickets here.</p>}
          {(list || []).map((t) => (
            <button key={t.id} className={`tk-item ${sel && sel.ticket.id === t.id ? 'on' : ''}`} onClick={() => open(t.id)}>
              <b>#{t.id} · {t.subject}</b>
              <span>{CATEGORY_LABEL[t.category]} · Order #{t.orderId} · {t.customerName}</span>
              <span>{t.status === 'OPEN' ? `Open · ${t.messageCount} message${t.messageCount === 1 ? '' : 's'}` : `${RESOLUTION_LABEL[t.resolution]} · ${t.resolvedByName || ''}`}</span>
            </button>
          ))}
        </div>
        <section className="pt-card">
          {!sel ? <p className="muted">Pick a ticket on the left.</p> : (
            <>
              <h3 style={{ margin: 0 }}>#{sel.ticket.id} · {sel.ticket.subject}</h3>
              <p className="small muted" style={{ margin: '2px 0 0' }}>
                {sel.ticket.customerName} ({sel.ticket.customerEmail}) · Order #{sel.ticket.orderId} · {sel.order && sel.order.status} · {sel.order && rupees(sel.order.total)}
              </p>
              {sel.order && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  {sel.order.items.map((i) => <span key={i.productId} className="badge">{i.name} × {i.quantity}</span>)}
                </div>
              )}
              <Thread ticket={sel.ticket} />
              {sel.ticket.status === 'OPEN' ? (
                <>
                  <div className="tk-box">
                    <textarea placeholder="Reply to the customer" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1000} />
                    <button className="btn" disabled={reply.trim().length < 2} onClick={send}>Send</button>
                  </div>
                  {can('ticket:resolve') && <Resolve key={sel.ticket.id} ticket={sel.ticket} order={sel.order} onDone={() => { open(sel.ticket.id); loadList(); }} />}
                </>
              ) : (
                <div className="alert ok"><Icon name="check" />
                  <span>{RESOLUTION_LABEL[sel.ticket.resolution]} by {sel.ticket.resolvedByName || 'support'}.
                    {sel.ticket.refundId && ` Refund #${sel.ticket.refundId} is ${String(sel.ticket.refundStatus || '').toLowerCase()}.`}
                    {sel.ticket.exchangeOrderId && ` Replacement order #${sel.ticket.exchangeOrderId}.`}</span>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
