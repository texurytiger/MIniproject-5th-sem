import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { cart, rupees, useCart } from '../cart';
import { AddressForm, oneLine } from '../portals/AddressBook';
import ProductArt from '../ProductArt';
import { toast, useFlash } from '../../app/toast';

/** One key per checkout attempt: if "Place order" is sent twice, the server returns the same order (no duplicate). */
const newKey = () => (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
const METHOD_LABEL = { UPI: 'UPI', CARD: 'card', NETBANKING: 'net banking' };
const errText = (e) => (e.details && typeof e.details === 'object' && !e.details.productId ? `${e.message} ${Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ')}` : e.message);

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, new Date(until).getTime() - now);
  const m = Math.floor(left / 60000); const s = Math.floor((left % 60000) / 1000);
  return <b>{left ? `${m}:${String(s).padStart(2, '0')}` : 'expired'}</b>;
}

/** Payment method form. This is a MOCK simulator: no real money moves and no card data is stored. */
function PaymentForm({ method, setMethod, details, setDetails }) {
  const set = (k) => (e) => setDetails({ ...details, [k]: e.target.value });
  return (
    <div>
      <div className="pay-methods">
        {[['UPI', 'UPI', 'Any UPI app', 'wallet'], ['CARD', 'Card', 'Debit or credit', 'key'], ['NETBANKING', 'Net banking', 'Your bank', 'store']].map(([k, l, sub, ic]) => (
          <button type="button" key={k} className={`pay-method ${method === k ? 'on' : ''}`} onClick={() => { setMethod(k); setDetails({}); }}>
            <Icon name={ic} /><span><b>{l}</b><small>{sub}</small></span>
          </button>
        ))}
      </div>
      <div className="staff-form">
        {method === 'UPI' && <label style={{ gridColumn: '1 / -1' }}>UPI ID<input value={details.upiId || ''} onChange={set('upiId')} placeholder="yourname@okaxis" /></label>}
        {method === 'CARD' && (
          <>
            <label style={{ gridColumn: '1 / -1' }}>Card number (test)<input value={details.cardNumber || ''} onChange={set('cardNumber')} inputMode="numeric" placeholder="4111 1111 1111 1111" autoComplete="off" /></label>
            <label>Expiry<input value={details.expiry || ''} onChange={set('expiry')} placeholder="MM/YY" autoComplete="off" /></label>
            <label>CVV<input value={details.cvv || ''} onChange={set('cvv')} inputMode="numeric" placeholder="123" autoComplete="off" /></label>
          </>
        )}
        {method === 'NETBANKING' && (
          <label style={{ gridColumn: '1 / -1' }}>Bank
            <select value={details.bankCode || ''} onChange={set('bankCode')}>
              <option value="">Choose your bank</option>
              {['HDFC', 'SBI', 'ICICI', 'AXIS', 'KOTAK'].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
        )}
      </div>
      <details className="pay-note">
        <summary><Icon name="info" />Demo payment: no real money moves</summary>
        <p>Never type a real card number. Any <code>name@bank</code> UPI ID or card <code>4111 1111 1111 1111</code> succeeds; <code>fail@okaxis</code> or card <code>4000 0000 0000 0002</code> is declined.</p>
      </details>
    </div>
  );
}

/** Checkout: cart -> delivery address -> live quote (server-side prices and shipping) -> pay -> confirmation. */
export default function CheckoutPage() {
  const { items } = useCart();
  const lines = useMemo(() => items.map((i) => ({ productId: i.id, quantity: i.qty })), [items]);
  const [addresses, setAddresses] = useState(null);
  const [addressId, setAddressId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [quote, setQuote] = useState(null);
  const [method, setMethod] = useState('UPI');
  const [details, setDetails] = useState({});
  const [order, setOrder] = useState(null);       // created but not yet paid
  const [done, setDone] = useState(null);         // paid order
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useFlash();
  const orderKey = useRef(newKey());

  useEffect(() => {
    api('/my/addresses').then((d) => {
      setAddresses(d.addresses);
      const def = d.addresses.find((a) => a.isDefault) || d.addresses[0];
      if (def) setAddressId(def.id); else setAdding(true);
    }).catch((e) => setMsg({ err: e.message }));
  }, []);

  useEffect(() => {
    if (!addressId || !lines.length || order) return;
    api('/checkout/quote', { method: 'POST', body: { items: lines, addressId } }).then(setQuote).catch((e) => setMsg({ err: errText(e) }));
  }, [addressId, lines, order]);

  async function pay() {
    setBusy(true); setMsg(null);
    try {
      let current = order;
      if (!current) {
        const res = await api('/orders', { method: 'POST', body: { items: lines, addressId, idempotencyKey: orderKey.current } });
        current = res.order; setOrder(current);
      }
      const paid = await api(`/orders/${current.id}/pay`, { method: 'POST', body: { method, details, idempotencyKey: newKey() } });
      if (paid.transaction.status === 'SUCCESS') {
        const addr = (addresses || []).find((a) => a.id === addressId);
        cart.clear(); setDone({ order: paid.order, lines: quote ? quote.lines : [], quote, addr, method }); setOrder(null); orderKey.current = newKey();
        toast.ok(`Payment received. Order #${paid.order.id} is confirmed.`); window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setMsg({ err: `Payment declined: ${paid.transaction.failureReason || 'please try again or use another method'}. Your order is saved for the time shown below.` });
      }
    } catch (e) {
      if (e.code === 'ORDER_EXPIRED') { setOrder(null); orderKey.current = newKey(); }
      setMsg({ err: errText(e) });
      if (['OUT_OF_STOCK', 'NOT_AVAILABLE'].includes(e.code)) {
        api('/checkout/quote', { method: 'POST', body: { items: lines, addressId } }).then(setQuote).catch(() => {});
      }
    } finally { setBusy(false); }
  }

  if (done) {
    const o = done.order; const q = done.quote || {};
    return (
      <div className="store-page checkout">
        <section className="card done-card">
          <div className="done-head">
            <span className="done-tick"><Icon name="check" /></span>
            <div>
              <h1>Order placed, thank you!</h1>
              <p className="muted">Order <b>#{o.id}</b> · paid {rupees(o.total)} by {METHOD_LABEL[done.method] || done.method}</p>
            </div>
          </div>

          <ol className="done-steps">
            <li className="on"><span>1</span>Paid</li>
            <li><span>2</span>Packed at our warehouse</li>
            <li><span>3</span>{q.kind === 'COURIER' ? 'Handed to courier' : 'Out for delivery'}</li>
            <li><span>4</span>Delivered</li>
          </ol>

          <div className="done-grid">
            <div>
              <h3>Items</h3>
              {done.lines.map((l) => (
                <div key={l.productId} className="sum-row"><span>{l.name || `Product #${l.productId}`} <span className="muted">× {l.quantity}</span></span><span>{l.price != null ? rupees(l.price * l.quantity) : ''}</span></div>
              ))}
              <div className="sum-row muted"><span>Shipping</span><span>{o.shippingFee ? rupees(o.shippingFee) : 'Free'}</span></div>
              <div className="sum-row sum-total"><span>Total paid</span><span>{rupees(o.total)}</span></div>
            </div>
            <div>
              <h3>Delivering to</h3>
              {done.addr ? (<p><b>{done.addr.name}</b><br />{oneLine(done.addr)}<br /><span className="muted">{done.addr.phone}</span></p>) : <p>{o.shippingAddress}</p>}
              <p className="small muted">{q.kind === 'LOCAL' ? `Our own delivery van · ${q.area}` : 'Sent by courier (outside our delivery area)'}</p>
            </div>
          </div>

          <div className="row-actions done-actions">
            <Link className="btn primary" to="/account#orders"><Icon name="truck" />Track my order</Link>
            <Link className="btn" to="/">Continue shopping</Link>
          </div>
        </section>
      </div>
    );
  }
  if (!items.length && !order) {
    return <div className="store-page checkout"><section className="card"><h1>Your cart is empty</h1><Link className="btn" to="/">Continue shopping</Link></section></div>;
  }

  const ready = quote && quote.canOrder && addressId && !busy;
  const art = new Map(items.map((i) => [i.id, i]));
  const unitCount = quote ? quote.lines.reduce((n, l) => n + l.quantity, 0) : 0;
  const toFree = quote && quote.fee > 0 && quote.subtotal < quote.freeAbove ? quote.freeAbove - quote.subtotal : 0;
  const chosen = (addresses || []).find((a) => a.id === addressId);
  return (
    <div className="store-page checkout co">
      <div className="co-head">
        <div>
          <h1>Checkout</h1>
          <p className="muted small"><Icon name="lock" className="inline-ic" />Secure checkout · prices and shipping are checked on our server</p>
        </div>
        <ol className="co-progress">
          <li className="done"><Link to="/cart">Cart</Link></li>
          <li className="on">Checkout</li>
          <li>Done</li>
        </ol>
      </div>
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}
      {order && order.expiresAt && (
        <div className="co-timer"><Icon name="clock" /><span>Order <b>#{order.id}</b> is reserved for you. Pay within <Countdown until={order.expiresAt} /> or it is cancelled and the items go back on sale.</span></div>
      )}
      <div className="checkout-grid">
        <div className="checkout-main">
          <section className="card co-card">
            <h2 className="step-h"><span>1</span>Delivery address{chosen && !adding && <small className="co-h-note">{chosen.city} · {chosen.pincode}</small>}</h2>
            <div className="addr-grid">
              {(addresses || []).map((a) => (
                <label key={a.id} className={`addr-tile ${addressId === a.id ? 'on' : ''} ${order ? 'locked' : ''}`}>
                  <input type="radio" name="addr" disabled={!!order} checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
                  <span><b>{a.name}</b> <span className="addr-label">{a.label}</span><div className="small muted">{oneLine(a)}</div><div className="small muted">{a.phone}</div></span>
                </label>
              ))}
              {!order && !adding && (
                <button type="button" className="addr-add" onClick={() => setAdding(true)}><Icon name="plus" /><span>Add a new address</span></button>
              )}
            </div>
            {!order && adding && (
              <AddressForm submitLabel="Save and deliver here" onSaved={(a) => { setAddresses([...(addresses || []), a]); setAddressId(a.id); setAdding(false); }} onCancel={addresses && addresses.length ? () => setAdding(false) : undefined} />
            )}
          </section>

          <section className="card co-card">
            <h2 className="step-h"><span>2</span>Review items<small className="co-h-note">{unitCount} item{unitCount === 1 ? '' : 's'}</small></h2>
            {(quote ? quote.lines : []).map((l) => {
              const c = art.get(l.productId) || {};
              return (
                <div key={l.productId} className={`co-item ${l.problem ? 'bad' : ''}`}>
                  <div className="co-thumb"><ProductArt image={c.image} imageUrl={c.imageUrl} category={c.category} label={l.name} /></div>
                  <div className="co-item-text">
                    <b>{l.name || `Product #${l.productId}`}</b>
                    <span className="small muted">Qty {l.quantity}{l.price != null && l.quantity > 1 ? ` · ${rupees(l.price)} each` : ''}</span>
                    {l.problem && <span className="small co-problem"><Icon name="alert" className="inline-ic" />{l.problem}: update your cart</span>}
                  </div>
                  <b className="co-item-price">{l.price != null ? rupees(l.price * l.quantity) : '—'}</b>
                </div>
              );
            })}
            {!quote && <p className="muted small">Loading your items…</p>}
            {quote && (quote.canOrder ? <Link className="co-edit" to="/cart">Change quantities in your cart</Link> : <Link className="btn small" to="/cart">Fix my cart</Link>)}
          </section>

          <section className="card co-card">
            <h2 className="step-h"><span>3</span>Payment</h2>
            <PaymentForm method={method} setMethod={setMethod} details={details} setDetails={setDetails} />
          </section>
        </div>

        <aside className="checkout-summary co-summary">
          <h2>Order summary</h2>
          {quote ? (
            <>
              <div className="sum-row"><span>Items ({unitCount})</span><span>{rupees(quote.subtotal)}</span></div>
              <div className="sum-row">
                <span>Shipping<small>{quote.kind === 'LOCAL' ? `Our van · ${quote.area}, ${quote.km} km` : 'Courier · outside our delivery area'}</small></span>
                <span>{quote.fee ? rupees(quote.fee) : <b className="co-free">FREE</b>}</span>
              </div>
              {toFree > 0 && (
                <div className="co-freebar">
                  <small>Add {rupees(toFree)} more for free shipping</small>
                  <div><i style={{ width: `${Math.min(100, (quote.subtotal / quote.freeAbove) * 100)}%` }} /></div>
                </div>
              )}
              <div className="sum-row sum-total"><span>Total</span><span>{rupees(order ? order.total : quote.total)}</span></div>
              <button className="btn co-pay block" disabled={!ready} onClick={pay}>
                {busy ? 'Processing…' : order ? `Retry payment · ${rupees(order.total)}` : `Place order & pay ${rupees(quote.total)}`}
              </button>
              <ul className="co-trust">
                <li><Icon name="lock" />Pay within {quote.expiryMinutes} min of placing, or it is cancelled automatically</li>
                <li><Icon name="return" />7-day returns</li>
                <li><Icon name="truck" />Track every step on your account page</li>
              </ul>
            </>
          ) : <p className="small co-wait">{addressId ? 'Calculating your total…' : 'Choose a delivery address.'}</p>}
        </aside>
      </div>
    </div>
  );
}
