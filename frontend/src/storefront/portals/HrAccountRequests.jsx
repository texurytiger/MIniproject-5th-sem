import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { useFlash } from '../../app/toast';

const TYPE_CLS = { CREATE: 'allow', PROMOTE: 'role', DEACTIVATE: 'warn', DELETE: 'deny' };
const STATUS_CLS = { PENDING: 'warn', APPROVED: 'allow', REJECTED: 'deny' };
const errText = (e) => (e.details ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message);
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** HR asks for a new account (optionally for an applicant who got an offer). Admin approves and sets the temporary password. */
function NewAccountForm({ roles, offered, onSent }) {
  const blank = { candidateId: '', name: '', email: '', roleId: '', reason: '' };
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useFlash();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickCandidate = (e) => {
    const c = offered.find((x) => String(x.id) === e.target.value);
    setF({ ...f, candidateId: e.target.value, name: c ? c.name : f.name, email: c ? c.email : f.email, reason: c && !f.reason ? `Hired: ${c.roleApplied}` : f.reason });
  };
  async function submit(e) {
    e.preventDefault(); setMsg(null);
    try {
      await api('/accounts/requests', { method: 'POST', body: { type: 'CREATE', ...f, roleId: Number(f.roleId), candidateId: f.candidateId ? Number(f.candidateId) : null } });
      setMsg({ ok: `Request sent for ${f.email}. Admin will create the account and hand over a temporary password.` });
      setF(blank); onSent();
    } catch (ex) { setMsg({ err: errText(ex) }); }
  }
  return (
    <form className="pt-card" onSubmit={submit} noValidate>
      <h3 style={{ margin: '0 0 4px' }}>Request a new account</h3>
      <p className="muted small" style={{ margin: '0 0 10px' }}>For someone who has been hired into a staff role (Finance, Warehouse, HR, …).</p>
      <div className="staff-form">
        <label>From an applicant (optional)
          <select value={f.candidateId} onChange={pickCandidate}>
            <option value="">None: type the details</option>
            {offered.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.roleApplied})</option>)}
          </select>
        </label>
        <label>Name<input value={f.name} onChange={set('name')} /></label>
        <label>Email<input value={f.email} onChange={set('email')} /></label>
        <label>Role
          <select value={f.roleId} onChange={set('roleId')}>
            <option value="">Choose a role</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label style={{ gridColumn: '1 / -1' }}>Reason<input value={f.reason} onChange={set('reason')} maxLength={300} placeholder="e.g. Joined the warehouse team on 2 Dec" /></label>
        <button className="btn primary" disabled={!f.name || !f.email || !f.roleId || f.reason.trim().length < 3}><Icon name="arrow" />Send to Admin</button>
      </div>
      {msg && msg.ok && <span className="inv-msg ok"><Icon name="check" />{msg.ok}</span>}
      {msg && msg.err && <span className="inv-msg err">{msg.err}</span>}
    </form>
  );
}

/** HR asks to promote / move (new staff role), deactivate (keeps the account, blocks sign-in) or delete (audit history stays). */
function ChangeAccountForm({ directory, roles, onSent }) {
  const [f, setF] = useState({ targetUserId: '', type: 'PROMOTE', roleId: '', reason: '' });
  const [msg, setMsg] = useFlash();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setMsg(null);
    try {
      await api('/accounts/requests', { method: 'POST', body: { ...f, targetUserId: Number(f.targetUserId), roleId: f.type === 'PROMOTE' ? Number(f.roleId) : undefined } });
      setMsg({ ok: 'Request sent to Admin.' });
      setF({ targetUserId: '', type: f.type, roleId: '', reason: '' }); onSent();
    } catch (ex) { setMsg({ err: errText(ex) }); }
  }
  return (
    <form className="pt-card" onSubmit={submit} noValidate>
      <h3 style={{ margin: '0 0 4px' }}>Promote, deactivate or delete an account</h3>
      <p className="muted small" style={{ margin: '0 0 10px' }}>Promote moves someone to another staff role (e.g. Finance associate → Finance officer) and takes them out of their old team. Deactivate keeps the account but blocks sign-in at once. Delete removes it for good. The audit history is always kept.</p>
      <div className="staff-form">
        <label>Account
          <select value={f.targetUserId} onChange={set('targetUserId')}>
            <option value="">Choose an account</option>
            {directory.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role}{u.isActive ? '' : ' (deactivated)'}</option>)}
          </select>
        </label>
        <label>Action
          <select value={f.type} onChange={set('type')}>
            <option value="PROMOTE">Promote / change role</option>
            <option value="DEACTIVATE">Deactivate</option>
            <option value="DELETE">Delete</option>
          </select>
        </label>
        {f.type === 'PROMOTE' && (
          <label>New role
            <select value={f.roleId} onChange={set('roleId')}>
              <option value="">Choose a role</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        )}
        <label style={{ gridColumn: '1 / -1' }}>Reason<input value={f.reason} onChange={set('reason')} maxLength={300} placeholder={f.type === 'PROMOTE' ? 'e.g. Two years as associate, strong reviews' : 'e.g. Contract ended on 30 Nov'} /></label>
        <button className="btn primary" disabled={!f.targetUserId || f.reason.trim().length < 3 || (f.type === 'PROMOTE' && !f.roleId)}><Icon name="arrow" />Send to Admin</button>
      </div>
      {msg && msg.ok && <span className="inv-msg ok"><Icon name="check" />{msg.ok}</span>}
      {msg && msg.err && <span className="inv-msg err">{msg.err}</span>}
    </form>
  );
}

export default function HrAccountRequests() {
  const { can } = useAuth();
  const [roles, setRoles] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [offered, setOffered] = useState([]);
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');

  const loadRequests = useCallback(() => api('/accounts/requests').then((d) => setRequests(d.requests)).catch((e) => setError(e.message)), []);
  const loadDirectory = useCallback(() => api('/accounts/directory').then((d) => setDirectory(d.users)).catch(() => {}), []);
  useEffect(() => {
    loadRequests(); loadDirectory();
    api('/accounts/roles').then((d) => setRoles(d.roles)).catch(() => {});
    if (can('candidate:read')) api('/hr/candidates?status=OFFERED').then((d) => setOffered(d.candidates || [])).catch(() => {});
  }, [loadRequests, loadDirectory, can]);
  const sent = () => { loadRequests(); loadDirectory(); };

  return (
    <div className="pt-stack">
      <div className="pt-head">
        <div>
          <h1>Account requests</h1>
          <p className="muted">Ask Admin to create, deactivate or delete accounts. You request; only Admin can approve (maker-checker).</p>
        </div>
        <span className="spacer" />
        <button className="btn small outline" onClick={sent}><Icon name="refresh" />Refresh</button>
      </div>
      {error && <div className="alert error"><Icon name="alert" />{error}</div>}

      <NewAccountForm roles={roles} offered={offered} onSent={sent} />
      <ChangeAccountForm directory={directory} roles={roles} onSent={sent} />

      <section className="pt-card">
        <h3 style={{ margin: '0 0 8px' }}>Requests and their status</h3>
        <table className="table inv">
          <thead><tr><th>Request</th><th>Account</th><th>Reason</th><th>Status</th><th>Admin's note</th></tr></thead>
          <tbody>
            {requests === null && <tr><td colSpan="5" className="empty">Loading…</td></tr>}
            {requests && !requests.length && <tr><td colSpan="5" className="empty">No requests yet.</td></tr>}
            {(requests || []).map((q) => (
              <tr key={q.id}>
                <td><span className={`badge ${TYPE_CLS[q.type]} req-type`}>{q.type}</span><div className="small muted">{when(q.createdAt)} · {q.requestedByName || '—'}</div></td>
                <td><b>{q.targetName || q.name}</b><div className="small muted">{q.targetEmail || q.email}{q.type === 'CREATE' && q.roleName ? ` · ${q.roleName}` : ''}{q.type === 'PROMOTE' && q.roleName ? ` · → ${q.roleName}` : ''}</div></td>
                <td className="small" style={{ maxWidth: 260 }}>{q.reason}</td>
                <td><span className={`badge dot ${STATUS_CLS[q.status]}`}>{q.status.toLowerCase()}</span>{q.decidedAt && <div className="small muted">{when(q.decidedAt)}</div>}</td>
                <td className="small muted">{q.decisionNote || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
