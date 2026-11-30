import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../app/AuthContext';
import { api } from '../../../app/api';
import Icon from '../../../app/Icons';
import { fmtTime } from './shared';
import { useFlash } from '../../../app/toast';

const TYPE_BADGE = { CREATE: 'allow', PROMOTE: 'role', DEACTIVATE: 'warn', DELETE: 'deny' };
const STATUS_BADGE = { PENDING: 'warn', APPROVED: 'allow', REJECTED: 'deny' };
const errText = (e) => (e.details ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message);

/** One HR request. CREATE needs a temporary password to approve; reject always needs a note for HR. */
function RequestRow({ q, onDone }) {
  const [mode, setMode] = useState(null);            // 'approve' | 'reject'
  const [pw, setPw] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useFlash();
  const [busy, setBusy] = useState(false);
  async function send(path, body, ok) {
    setBusy(true); setMsg(null);
    try { await api(`/accounts/requests/${q.id}/${path}`, { method: 'PUT', body }); setMsg({ ok }); setMode(null); onDone(); } catch (e) { setMsg({ err: errText(e) }); } finally { setBusy(false); }
  }
  const who = q.type === 'CREATE'
    ? <><b>{q.name}</b> <span className="muted">{q.email}</span> · role <span className="badge role">{q.roleName || '?'}</span></>
    : <><b>{q.targetName || q.name}</b> <span className="muted">{q.targetEmail || q.email}</span>{q.targetRole && <> · <span className="badge role">{q.targetRole}</span></>}{q.type === 'PROMOTE' && q.roleName && <> → <span className="badge role">{q.roleName}</span></>}{!q.targetUserId && q.status === 'APPROVED' && q.type === 'DELETE' && <span className="badge"> deleted</span>}</>;
  return (
    <div className="appr-row">
      <div className="appr-main">
        <div className="appr-title">
          <span className={`badge ${TYPE_BADGE[q.type]} req-type`}>{q.type}</span>
          <span className={`badge dot ${STATUS_BADGE[q.status]}`}>{q.status.toLowerCase()}</span>
          {who}
        </div>
        <span className="small muted">Requested by {q.requestedByName || 'a deleted user'} · {fmtTime(q.createdAt)}</span>
        <p className="small appr-about"><b>Reason:</b> {q.reason}</p>
        {q.status !== 'PENDING' && <p className="small muted">{q.status === 'APPROVED' ? 'Approved' : 'Rejected'} by {q.decidedByName || 'admin'} · {fmtTime(q.decidedAt)}{q.decisionNote ? ` · "${q.decisionNote}"` : ''}</p>}
        {mode === 'approve' && (
          <div className="inline-edit">
            {q.type === 'CREATE'
              ? <input type="text" placeholder="Temporary password (8+, letter + number)" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Temporary password" autoComplete="off" />
              : <span className="small">{{ DELETE: 'Deletes the account permanently. Its audit history stays.', PROMOTE: `Changes their role to ${q.roleName} and takes them out of their old team.`, DEACTIVATE: 'Signs them out everywhere and blocks sign-in.' }[q.type]}</span>}
            <button className="btn small primary" disabled={busy || (q.type === 'CREATE' && pw.length < 8)}
              onClick={() => send('approve', q.type === 'CREATE' ? { tempPassword: pw } : {}, q.type === 'CREATE' ? `Account created. Give ${q.email} the temporary password; they must change it at first sign-in.` : 'Done.')}>Confirm</button>
            <button className="btn small ghost" onClick={() => setMode(null)}>Cancel</button>
          </div>
        )}
        {mode === 'reject' && (
          <div className="inline-edit">
            <input type="text" style={{ maxWidth: 320 }} placeholder="Why? HR will see this (3–300 characters)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Reason for rejecting" />
            <button className="btn small primary" disabled={busy || note.trim().length < 3} onClick={() => send('reject', { note }, 'Rejected. HR can see your note.')}>Reject request</button>
            <button className="btn small ghost" onClick={() => setMode(null)}>Cancel</button>
          </div>
        )}
        {msg && msg.ok && <span className="inv-msg ok"><Icon name="check" />{msg.ok}</span>}
        {msg && msg.err && <span className="inv-msg err">{msg.err}</span>}
      </div>
      {q.status === 'PENDING' && !mode && (
        <div className="row-actions appr-actions">
          <button className="btn small primary" onClick={() => setMode('approve')}><Icon name="check" />Approve</button>
          <button className="btn small" onClick={() => setMode('reject')}><Icon name="x" />Reject</button>
        </div>
      )}
    </div>
  );
}

/** One staff account: edit name/email, reset password (temporary), deactivate/reactivate, delete. */
function StaffRow({ u, me, can, onChanged }) {
  const [mode, setMode] = useState(null);            // 'edit' | 'password'
  const [form, setForm] = useState({ name: u.name, email: u.email });
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useFlash();
  const self = u.id === me.user.id;
  async function run(fn, ok) {
    setMsg(null);
    try { await fn(); setMsg({ ok }); setMode(null); onChanged(); } catch (e) { setMsg({ err: errText(e) }); }
  }
  const remove = () => {
    if (!window.confirm(`Delete ${u.email} permanently? Their audit history stays, but the account cannot be restored.`)) return;
    run(() => api(`/admin/users/${u.id}`, { method: 'DELETE' }), `${u.email} was deleted.`);
  };
  return (
    <tr>
      <td>
        <b>{u.name}</b>{self && <span className="badge role" style={{ marginLeft: 6 }}>you</span>}
        <div className="small muted">{u.email}</div>
        {mode === 'edit' && (
          <div className="inline-edit">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Name" />
            <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-label="Email" />
            <button className="btn small primary" onClick={() => run(() => api(`/admin/users/${u.id}`, { method: 'PUT', body: form }), 'Saved. They were signed out everywhere.')}>Save</button>
            <button className="btn small ghost" onClick={() => setMode(null)}>Cancel</button>
          </div>
        )}
        {mode === 'password' && (
          <div className="inline-edit">
            <input type="text" placeholder="Temporary password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Temporary password" autoComplete="off" />
            <button className="btn small primary" disabled={pw.length < 8} onClick={() => run(() => api(`/admin/users/${u.id}/password`, { method: 'PUT', body: { tempPassword: pw } }), 'Password reset. They must change it at their next sign-in.')}>Reset</button>
            <button className="btn small ghost" onClick={() => setMode(null)}>Cancel</button>
          </div>
        )}
        {msg && msg.ok && <span className="inv-msg ok"><Icon name="check" />{msg.ok}</span>}
        {msg && msg.err && <span className="inv-msg err">{msg.err}</span>}
      </td>
      <td><span className="badge role">{u.role}</span></td>
      <td>
        <span className={`badge dot ${u.isActive ? 'allow' : 'deny'}`}>{u.isActive ? 'active' : 'deactivated'}</span>
        {u.mustChangePassword && <span className="badge warn" style={{ marginLeft: 6 }}>temporary password</span>}
        {u.locked && <span className="badge warn" style={{ marginLeft: 6 }}>locked</span>}
      </td>
      <td className="small muted nowrap">{fmtTime(u.createdAt)}</td>
      <td className="right">
        {!self && !mode && (
          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
            {can('user:update') && <button className="btn small" onClick={() => { setForm({ name: u.name, email: u.email }); setMode('edit'); }}><Icon name="edit" />Edit</button>}
            {can('user:update') && <button className="btn small" onClick={() => { setPw(''); setMode('password'); }}><Icon name="key" />Reset password</button>}
            {can('user:deactivate') && <button className="btn small ghost" onClick={() => run(() => api(`/admin/users/${u.id}/active`, { method: 'PUT', body: { isActive: !u.isActive } }), u.isActive ? 'Deactivated and signed out.' : 'Reactivated.')}>{u.isActive ? 'Deactivate' : 'Reactivate'}</button>}
            {can('user:delete') && u.role !== 'ADMIN' && <button className="btn small ghost" onClick={remove}>Delete</button>}
          </div>
        )}
      </td>
    </tr>
  );
}

function CreateStaff({ roles, onCreated }) {
  const blank = { name: '', email: '', roleId: '', tempPassword: '' };
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useFlash();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setMsg(null);
    try {
      const { user } = await api('/admin/users', { method: 'POST', body: { ...f, roleId: Number(f.roleId) } });
      setMsg({ ok: `${user.email} created as ${user.role}. Hand over the temporary password; it must be changed at first sign-in.` });
      setF(blank); onCreated();
    } catch (ex) { setMsg({ err: errText(ex) }); }
  }
  return (
    <form className="ws-card" onSubmit={submit} noValidate>
      <h2>Create a staff account</h2>
      <p className="muted">For urgent cases. Normally HR raises a request below and you approve it.</p>
      <div className="staff-form">
        <label>Name<input value={f.name} onChange={set('name')} /></label>
        <label>Email<input value={f.email} onChange={set('email')} /></label>
        <label>Role
          <select value={f.roleId} onChange={set('roleId')}>
            <option value="">Choose a role</option>
            {roles.filter((r) => !['CUSTOMER', 'SELLER'].includes(r.name)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label>Temporary password<input type="text" value={f.tempPassword} onChange={set('tempPassword')} autoComplete="off" placeholder="8+, letter + number" /></label>
        <button className="btn primary" disabled={!f.name || !f.email || !f.roleId || f.tempPassword.length < 8}><Icon name="check" />Create account</button>
      </div>
      {msg && msg.ok && <span className="inv-msg ok"><Icon name="check" />{msg.ok}</span>}
      {msg && msg.err && <span className="inv-msg err">{msg.err}</span>}
    </form>
  );
}

/** Admin: every staff account with its role, HR's account requests, and direct account management. */
export default function StaffPage() {
  const { me, can } = useAuth();
  const [staff, setStaff] = useState(null);
  const [roles, setRoles] = useState([]);
  const [requests, setRequests] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');

  const loadStaff = useCallback(() => api('/admin/staff').then((d) => setStaff(d.users)).catch((e) => setError(e.message)), []);
  const loadRequests = useCallback(() => (can('account_request:read')
    ? api(`/accounts/requests${showAll ? '' : '?status=PENDING'}`).then((d) => setRequests(d.requests)).catch((e) => setError(e.message))
    : null), [can, showAll]);
  useEffect(() => { loadStaff(); }, [loadStaff]);
  useEffect(() => { loadRequests(); }, [loadRequests]);
  useEffect(() => { if (can('role:manage')) api('/admin/roles').then((d) => setRoles(d.roles)).catch(() => {}); }, [can]);
  const refresh = () => { loadStaff(); loadRequests(); };

  const shown = (staff || []).filter((u) => `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <>
      <div className="ws-head">
        <div><h1>Staff accounts</h1><p>Every internal account with its role, plus HR's requests to create, deactivate or delete accounts. Deleting an account never removes its audit history.</p></div>
      </div>
      {error && <div className="alert error"><Icon name="alert" />{error}</div>}

      {can('account_request:read') && (
        <section className="ws-card">
          <div className="chart-head">
            <div><h2>Requests from HR</h2><p className="muted small">HR asks, you decide (maker-checker). Nothing changes until you approve.</p></div>
            <div className="seg">
              <button className={!showAll ? 'on' : ''} onClick={() => setShowAll(false)}>Waiting</button>
              <button className={showAll ? 'on' : ''} onClick={() => setShowAll(true)}>All</button>
            </div>
          </div>
          {!requests ? <p className="muted">Loading…</p>
            : requests.length ? requests.map((q) => <RequestRow key={q.id} q={q} onDone={refresh} />)
              : <p className="empty">{showAll ? 'No requests yet.' : 'No requests are waiting.'}</p>}
        </section>
      )}

      {can('user:create') && <CreateStaff roles={roles} onCreated={refresh} />}

      <section className="ws-card flush" style={{ padding: 0 }}>
        <div className="card-head">
          <div><h2>All staff ({staff ? staff.length : '…'})</h2><p>Customers and sellers are on the Users page.</p></div>
          <span className="spacer" style={{ flex: 1 }} />
          <input className="compact" style={{ width: 240 }} placeholder="Filter by name, email, role" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter staff" />
        </div>
        <table className="table inv">
          <thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Created</th><th /></tr></thead>
          <tbody>
            {shown.map((u) => <StaffRow key={u.id} u={u} me={me} can={can} onChanged={refresh} />)}
            {staff && !shown.length && <tr><td colSpan="5" className="empty">No staff match.</td></tr>}
            {!staff && <tr><td colSpan="5" className="empty">Loading…</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
