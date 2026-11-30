import { useCallback, useEffect, useState } from 'react';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { rupees } from '../cart';
import RouteMap, { googleMapsLink } from './RouteMap';
import { useFlash } from '../../app/toast';

const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

function Stop({ s, run, warehouse, onRun }) {
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const active = run.status === 'ON_ROUTE' && s.stopStatus === 'PENDING';
  async function finish(kind) {
    setErr('');
    try {
      const body = kind === 'failed' ? { reason } : {};
      const { run: next } = await api(`/driver/runs/${run.id}/stops/${s.orderId}/${kind}`, { method: 'POST', body });
      setFailing(false); onRun(next);
    } catch (e) { setErr(e.message); }
  }
  return (
    <li className={`stop ${s.stopStatus.toLowerCase()}`}>
      <div className="stop-head">
        <span className="stop-no">{s.stopNo}</span>
        <div style={{ flex: 1 }}>
          <b>{s.shippingName}</b> <span className="muted small">· order #{s.orderId} · {s.units} item{s.units === 1 ? '' : 's'} · {rupees(s.total)}</span>
          <div className="small">{s.shippingAddress}, {s.area} {s.shippingPincode}</div>
          <div className="small"><a href={`tel:${s.shippingPhone}`}>{s.shippingPhone}</a>{s.note ? <span className="muted"> · {s.note}</span> : null}</div>
        </div>
        <span className={`badge dot ${s.stopStatus === 'DELIVERED' ? 'allow' : s.stopStatus === 'FAILED' ? 'deny' : 'warn'}`}>{s.stopStatus.toLowerCase()}</span>
      </div>
      {active && !failing && (
        <div className="row-actions" style={{ marginTop: 6 }}>
          <a className="btn small" href={googleMapsLink(warehouse, [s])} target="_blank" rel="noreferrer"><Icon name="pin" />Navigate</a>
          <button className="btn small primary" onClick={() => finish('delivered')}><Icon name="check" />Delivered</button>
          <button className="btn small ghost" onClick={() => setFailing(true)}>Could not deliver</button>
        </div>
      )}
      {active && failing && (
        <div className="inline-edit">
          <input placeholder="What happened? (e.g. nobody home)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} style={{ minWidth: 220 }} />
          <button className="btn small primary" disabled={reason.trim().length < 3} onClick={() => finish('failed')}>Return to warehouse</button>
          <button className="btn small ghost" onClick={() => setFailing(false)}>Cancel</button>
        </div>
      )}
      {err && <span className="inv-msg err">{err}</span>}
    </li>
  );
}

/** Driver: today's run (pickup time, remaining stops, route, navigation) and recent runs. */
export default function DriverRuns() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useFlash();
  const load = useCallback(() => api('/driver/runs').then(setD).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => { load(); }, [load]);

  if (!d) return <div className="pt-stack"><p className="muted">Loading…</p>{msg && msg.err && <div className="alert error">{msg.err}</div>}</div>;
  const current = d.runs.find((r) => r.status !== 'DONE');
  const past = d.runs.filter((r) => r.status === 'DONE');
  const setRun = (next) => setD({ ...d, runs: d.runs.map((r) => (r.id === next.id ? next : r)) });

  async function start() {
    setMsg(null);
    try {
      const { run, dropped } = await api(`/driver/runs/${current.id}/start`, { method: 'POST' });
      setRun(run);
      setMsg({ ok: `Run started. ${run.stops.length} parcel${run.stops.length === 1 ? '' : 's'} out for delivery.${dropped ? ` ${dropped} order(s) were removed because they changed after planning.` : ''}` });
    } catch (e) { setMsg({ err: e.message }); }
  }

  const pending = current ? current.stops.filter((s) => s.stopStatus === 'PENDING') : [];
  return (
    <div className="pt-stack">
      <div className="pt-head">
        <div><h1>My deliveries</h1><p className="muted">Pick up at {d.warehouse.name}, then follow the stops in order.</p></div>
        <span className="spacer" />
        <button className="btn small outline" onClick={load}><Icon name="refresh" />Refresh</button>
      </div>
      {msg && msg.ok && <div className="alert ok"><Icon name="check" />{msg.ok}</div>}
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}

      {!current ? (
        <section className="pt-card"><p className="muted">No run assigned right now. The warehouse manager will plan your next one.</p></section>
      ) : (
        <section className="pt-card">
          <div className="chart-head">
            <div>
              <h3 style={{ margin: 0 }}>Run #{current.id} · {current.status === 'PLANNED' ? 'waiting for pickup' : 'on route'}</h3>
              <p className="small muted" style={{ margin: '2px 0 0' }}>
                Pickup {when(current.pickupAt)} at the warehouse · {current.totalKm} km · <b>{current.remaining} of {current.stops.length} stops left</b>
              </p>
            </div>
            <div className="row-actions">
              {googleMapsLink(d.warehouse, pending.length ? pending : current.stops) && (
                <a className="btn small" href={googleMapsLink(d.warehouse, pending.length ? pending : current.stops)} target="_blank" rel="noreferrer"><Icon name="pin" />Full route in Google Maps</a>
              )}
              {current.status === 'PLANNED' && <button className="btn small primary" onClick={start}><Icon name="truck" />I picked up the parcels</button>}
            </div>
          </div>
          <RouteMap warehouse={d.warehouse} stops={current.stops} />
          <ol className="stop-list driver">
            {current.stops.map((s) => <Stop key={s.orderId} s={s} run={current} warehouse={d.warehouse} onRun={setRun} />)}
          </ol>
          {current.status === 'PLANNED' && <p className="small muted">Delivery buttons unlock once you confirm the pickup.</p>}
        </section>
      )}

      {past.length > 0 && (
        <section className="pt-card">
          <h3 style={{ margin: '0 0 6px' }}>Finished runs</h3>
          {past.map((r) => (
            <div key={r.id} className="team-row">
              <span><b>Run #{r.id}</b> · {when(r.finishedAt)}</span>
              <span className="small muted">{r.stops.filter((s) => s.stopStatus === 'DELIVERED').length} delivered · {r.stops.filter((s) => s.stopStatus === 'FAILED').length} failed · {r.totalKm} km</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
