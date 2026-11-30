import { useCallback, useEffect, useState } from 'react';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { useFlash } from '../../app/toast';

const BLANK = { label: 'Home', name: '', phone: '', line1: '', line2: '', city: 'Bengaluru', state: 'Karnataka', pincode: '' };
const errText = (e) => (e.details ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message);

/** Add / edit form for one address (shared by the account page and the checkout page). */
export function AddressForm({ initial = BLANK, onSaved, onCancel, submitLabel = 'Save address' }) {
  const [f, setF] = useState({ ...BLANK, ...initial });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setErr('');
    try {
      const { address } = await api(initial.id ? `/my/addresses/${initial.id}` : '/my/addresses', { method: initial.id ? 'PUT' : 'POST', body: f });
      onSaved(address);
    } catch (ex) { setErr(errText(ex)); }
  }
  return (
    <form className="card" onSubmit={save} noValidate style={{ marginTop: 10 }}>
      <div className="staff-form">
        <label>Label<input value={f.label} onChange={set('label')} maxLength={30} placeholder="Home, Work…" /></label>
        <label>Receiver name<input value={f.name} onChange={set('name')} maxLength={80} /></label>
        <label>Phone<input value={f.phone} onChange={set('phone')} inputMode="numeric" maxLength={15} /></label>
        <label style={{ gridColumn: '1 / -1' }}>Address line 1<input value={f.line1} onChange={set('line1')} maxLength={200} placeholder="Flat, building, street" /></label>
        <label style={{ gridColumn: '1 / -1' }}>Address line 2 (optional)<input value={f.line2} onChange={set('line2')} maxLength={200} placeholder="Area, landmark" /></label>
        <label>City<input value={f.city} onChange={set('city')} maxLength={60} /></label>
        <label>State<input value={f.state} onChange={set('state')} maxLength={60} /></label>
        <label>Pincode<input value={f.pincode} onChange={set('pincode')} inputMode="numeric" maxLength={6} /></label>
        <div className="row-actions">
          <button className="btn primary">{submitLabel}</button>
          {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
        </div>
      </div>
      {err && <span className="inv-msg err">{err}</span>}
    </form>
  );
}

export const oneLine = (a) => [a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', ');

/** Account page: the customer's saved addresses. */
export default function AddressBook() {
  const [list, setList] = useState(null);
  const [max, setMax] = useState(10);
  const [editing, setEditing] = useState(null);   // null | 'new' | address
  const [msg, setMsg] = useFlash();
  const load = useCallback(() => api('/my/addresses').then((d) => { setList(d.addresses); setMax(d.max); }).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => { load(); }, [load]);
  async function run(fn) { setMsg(null); try { await fn(); load(); } catch (e) { setMsg({ err: e.message }); } }

  return (
    <div>
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}
      {(list || []).map((a) => (
        editing && editing.id === a.id
          ? <AddressForm key={a.id} initial={a} onSaved={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} />
          : (
            <div key={a.id} className="team-row">
              <div><b>{a.label}</b>{a.isDefault && <span className="badge allow" style={{ marginLeft: 6 }}>default</span>}<div className="small">{a.name} · {a.phone}</div><div className="small muted">{oneLine(a)}</div></div>
              <div className="row-actions">
                {!a.isDefault && <button className="btn small ghost" onClick={() => run(() => api(`/my/addresses/${a.id}/default`, { method: 'PUT' }))}>Make default</button>}
                <button className="btn small" onClick={() => setEditing(a)}><Icon name="edit" />Edit</button>
                <button className="btn small ghost" onClick={() => window.confirm('Delete this address? Past orders keep their own copy.') && run(() => api(`/my/addresses/${a.id}`, { method: 'DELETE' }))}>Delete</button>
              </div>
            </div>
          )
      ))}
      {list && !list.length && <p className="small muted">No saved addresses yet.</p>}
      {editing === 'new'
        ? <AddressForm onSaved={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} />
        : list && list.length < max && <button className="btn small" style={{ marginTop: 8 }} onClick={() => setEditing('new')}><Icon name="pin" />Add an address</button>}
    </div>
  );
}
