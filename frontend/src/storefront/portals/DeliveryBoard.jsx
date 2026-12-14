import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { rupees } from '../cart';
import RouteMap, { googleMapsLink } from './RouteMap';
import { useFlash, toast } from '../../app/toast';

const RUN_BADGE = { PLANNED: ['warn', 'Planned'], ON_ROUTE: ['role', 'On route'], DONE: ['allow', 'Done'] };
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const errText = (e) => (e.details ? `${e.message} ${Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join('; ')}` : e.message);
/** datetime-local value for "now + 30 minutes" in the browser's time zone. */
const soon = () => { const d = new Date(Date.now() + 30 * 60000 - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

function RunCard({ run, warehouse, canAssign, onChanged }) {
  const [open, setOpen] = useState(run.status !== 'DONE');
  const [cls, label] = RUN_BADGE[run.status];
  const done = run.stops.filter((s) => s.stopStatus === 'DELIVERED').length;
  const failed = run.stops.filter((s) => s.stopStatus === 'FAILED').length;
  async function cancel() {
    if (!window.confirm(`Cancel run #${run.id}? Its orders go back to the ready list.`)) return;
    try { await api(`/ops/delivery/runs/${run.id}`, { method: 'DELETE' }); onChanged(); } catch (e) { toast.err(e.message); }
  }
  return (
    <div className="appr-row">
      <div className="appr-main">
        <div className="appr-title">
          <b>Run #{run.id}</b><span className={`badge dot ${cls}`}>{label}</span>
          <span>{run.driverName}</span>
          <span className="small muted">pickup {when(run.pickupAt)} · {run.totalKm} km planned{run.naiveKm > run.totalKm ? ` (2-opt saved ${(run.naiveKm - run.totalKm).toFixed(1)} km)` : ''}</span>
        </div>
        <span className="small muted">{run.stops.length} stop{run.stops.length === 1 ? '' : 's'} · {done} delivered · {failed} failed · {run.remaining} to go</span>
        {open && (
          <ol className="stop-list">
            {run.stops.map((s) => (
              <li key={s.orderId} className={`stop ${s.stopStatus.toLowerCase()}`}>
                <b>#{s.orderId}</b> {s.shippingName} · {s.area} ({s.shippingPincode}) · <span className="muted">{s.stopStatus.toLowerCase()}</span>{s.note ? <span className="muted"> · {s.note}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="row-actions appr-actions">
        <button className="btn small ghost" onClick={() => setOpen(!open)}>{open ? 'Hide stops' : 'Show stops'}</button>
        {googleMapsLink(warehouse, run.stops) && <a className="btn small" href={googleMapsLink(warehouse, run.stops)} target="_blank" rel="noreferrer">Google Maps</a>}
        {canAssign && run.status === 'PLANNED' && <button className="btn small ghost" onClick={cancel}>Cancel run</button>}
      </div>
    </div>
  );
}

/** Warehouse manager: plan runs for packed local orders, assign a driver, and follow every run. */
export default function DeliveryBoard() {
  const { can } = useAuth();
  const canAssign = can('delivery:assign');
  const [board, setBoard] = useState(null);
  const [picked, setPicked] = useState([]);
  const [driverId, setDriverId] = useState('');
  const [pickupAt, setPickupAt] = useState(soon);
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useFlash();

  const load = useCallback(() => api('/ops/delivery/board').then((d) => { setBoard(d); setPicked((p) => p.filter((id) => d.ready.local.some((o) => o.id === id))); }).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!picked.length) { setPreview(null); return; }
    api('/ops/delivery/preview', { method: 'POST', body: { orderIds: picked } }).then(setPreview).catch((e) => setMsg({ err: errText(e) }));
  }, [picked]);

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  async function assign() {
    setMsg(null);
    try {
      const { run } = await api('/ops/delivery/runs', { method: 'POST', body: { driverId: Number(driverId), orderIds: picked, pickupAt: new Date(pickupAt).toISOString() } });
      setMsg({ ok: `Run #${run.id} assigned to ${run.driverName}: ${run.stops.length} stops, ${run.totalKm} km.` });
      setPicked([]); setDriverId(''); load();
    } catch (e) { setMsg({ err: errText(e) }); }
  }

  if (!board) return <div className="pt-stack"><p className="muted">Loading…</p>{msg && msg.err && <div className="alert error">{msg.err}</div>}</div>;
  const freeDrivers = board.drivers.filter((d) => !d.openRunId);

  return (
    <div className="pt-stack">
      <div className="pt-head">
        <div><h1>Delivery runs</h1><p className="muted">Our own drivers deliver packed orders inside our zones ({board.zones.length} pincodes around {board.warehouse.name}). Pick orders and a driver; the server works out the shortest visiting order.</p></div>
        <span className="spacer" />
        <button className="btn small outline" onClick={load}><Icon name="refresh" />Refresh</button>
      </div>
      {msg && msg.ok && <div className="alert ok"><Icon name="check" />{msg.ok}</div>}
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}

      <div className="rgrid tk-layout" style={{ gridTemplateColumns: 'minmax(300px, 1fr) minmax(320px, 1.2fr)' }}>
        <section className="pt-card">
          <h3 style={{ margin: '0 0 6px' }}>Packed and ready ({board.ready.local.length})</h3>
          {!board.ready.local.length && <p className="muted small">Nothing packed for our zones. Pack orders on the Orders tab first.</p>}
          {board.ready.local.map((o) => (
            <label key={o.id} className="team-row" style={{ cursor: canAssign ? 'pointer' : 'default' }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {canAssign && <input type="checkbox" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} />}
                <span><b>#{o.id} · {o.shippingName}</b><div className="small muted">{o.area} {o.shippingPincode} · {o.units} item{o.units === 1 ? '' : 's'} · {rupees(o.total)}</div></span>
              </span>
            </label>
          ))}
          {board.ready.outstation.length > 0 && (
            <p className="small muted" style={{ marginTop: 10 }}>
              {board.ready.outstation.length} packed order{board.ready.outstation.length === 1 ? ' is' : 's are'} outside our zones ({board.ready.outstation.map((o) => `#${o.id} ${o.shippingPincode}`).join(', ')}). Send {board.ready.outstation.length === 1 ? 'it' : 'them'} by courier with Dispatch on the Orders tab.
            </p>
          )}
        </section>

        <section className="pt-card">
          <h3 style={{ margin: '0 0 6px' }}>Plan a run</h3>
          <RouteMap warehouse={board.warehouse} stops={preview ? preview.stops : []} />
          {preview && (
            <>
              <p className="small" style={{ margin: '8px 0 4px' }}>
                <b>{preview.totalKm} km</b> round trip{preview.naiveKm > preview.totalKm ? ` (nearest-neighbour alone: ${preview.naiveKm} km, 2-opt saved ${(preview.naiveKm - preview.totalKm).toFixed(1)} km)` : ''}.
              </p>
              <ol className="stop-list">{preview.stops.map((s) => <li key={s.id}><b>#{s.id}</b> {s.area} · {s.shippingName}</li>)}</ol>
            </>
          )}
          {canAssign && (
            <div className="staff-form" style={{ marginTop: 8 }}>
              <label>Driver
                <select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                  <option value="">{freeDrivers.length ? 'Choose a free driver' : 'No free driver'}</option>
                  {freeDrivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label>Pickup at the warehouse<input type="datetime-local" value={pickupAt} onChange={(e) => setPickupAt(e.target.value)} /></label>
              <button className="btn primary" disabled={!picked.length || !driverId} onClick={assign}><Icon name="truck" />Assign run</button>
            </div>
          )}
          <p className="small muted" style={{ marginTop: 8 }}>
            Drivers: {board.drivers.map((d) => `${d.name}${d.openRunId ? ` (run #${d.openRunId}, ${d.openRunStatus === 'ON_ROUTE' ? 'on route' : 'planned'})` : ' (free)'}`).join(' · ') || 'none yet (HR can request DELIVERY_DRIVER accounts)'}
          </p>
        </section>
      </div>

      <section className="pt-card">
        <h3 style={{ margin: '0 0 6px' }}>Runs</h3>
        {!board.runs.length && <p className="muted small">No runs yet.</p>}
        {board.runs.map((run) => <RunCard key={run.id} run={run} warehouse={board.warehouse} canAssign={canAssign} onChanged={load} />)}
      </section>
    </div>
  );
}
