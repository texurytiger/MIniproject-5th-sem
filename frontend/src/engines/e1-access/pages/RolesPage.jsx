import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../app/api';
import Icon from '../../../app/Icons';
import { Alert, PageHead } from './shared';
import { useFlash } from '../../../app/toast';

/** Depth-first order with depth, so the role tree reads top-down. */
function treeOrder(roles) {
  const kids = new Map();
  roles.forEach((r) => { const k = r.parentRoleId ?? 0; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(r); });
  const out = []; const seen = new Set();
  const walk = (parent, depth) => (kids.get(parent) || []).forEach((r) => {
    if (seen.has(r.id)) return; seen.add(r.id);
    out.push({ ...r, depth }); walk(r.id, depth + 1);
  });
  walk(0, 0);
  roles.forEach((r) => !seen.has(r.id) && out.push({ ...r, depth: 0 }));
  return out;
}

/** Parent chain of a role, nearest first (stops on a cycle, which the server never allows anyway). */
function ancestorsOf(role, byId) {
  const out = []; const seen = new Set([role.id]);
  let p = byId.get(role.parentRoleId);
  while (p && !seen.has(p.id)) { out.push(p); seen.add(p.id); p = byId.get(p.parentRoleId); }
  return out;
}

const key = (p) => `${p.resource}:${p.action}`;
const actionLabel = (a) => a.replace(/_own$/, ' (own)').replace(/_/g, ' ');

/** FR-07 / UC-E1-05 Manage Roles & Permissions (role tree; cycles rejected with 409). */
export default function RolesPage() {
  const [roles, setRoles] = useState([]);
  const [perms, setPerms] = useState([]);
  const [selected, setSelected] = useState(null);
  const [msg, setMsg] = useFlash();
  const [draft, setDraft] = useState(new Set());
  const [newRole, setNewRole] = useState({ name: '', parentRoleId: '' });
  const [query, setQuery] = useState('');
  const [onlyOn, setOnlyOn] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async (keepId) => {
    const [r, p] = await Promise.all([api('/admin/roles'), api('/admin/permissions')]);
    setRoles(r.roles); setPerms(p.permissions);
    const id = keepId ?? selected ?? r.roles[0]?.id;
    const role = r.roles.find((x) => x.id === id);
    setSelected(id);
    setDraft(new Set(role ? role.directPermissions : []));
  };
  useEffect(() => { load().catch((e) => setMsg({ type: 'error', text: e.message })); }, []);

  const ordered = useMemo(() => treeOrder(roles), [roles]);
  const byId = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const role = byId.get(selected);
  const ancestors = role ? ancestorsOf(role, byId) : [];

  // Where each inherited permission comes from (the nearest ancestor that grants it directly).
  const inheritedFrom = useMemo(() => {
    const m = new Map();
    ancestors.forEach((a) => a.directPermissions.forEach((k) => { if (!m.has(k)) m.set(k, a.name); }));
    return m;
  }, [role, roles]);

  const before = new Set(role ? role.directPermissions : []);
  const grant = perms.filter((p) => draft.has(key(p)) && !before.has(key(p)));
  const revoke = perms.filter((p) => !draft.has(key(p)) && before.has(key(p)));
  const dirty = grant.length + revoke.length > 0;

  const pick = (r) => {
    if (dirty && !window.confirm(`You have ${grant.length + revoke.length} unsaved change(s) on ${role.name}. Discard them?`)) return;
    setSelected(r.id); setDraft(new Set(r.directPermissions)); setMsg(null);
  };
  const report = (err) => setMsg({ type: 'error', text: `${err.status}: ${err.message}` });

  async function changeParent(value) {
    setMsg(null);
    try {
      await api(`/admin/roles/${role.id}/parent`, { method: 'PUT', body: { parentRoleId: value ? Number(value) : null } });
      await load(role.id);
      setMsg({ type: 'ok', text: 'Parent changed. Permission cache rebuilt.' });
    } catch (err) { report(err); }
  }

  async function savePermissions() {
    if (!dirty) return;
    setMsg(null); setSaving(true);
    try {
      await api(`/admin/roles/${role.id}/permissions`, { method: 'PUT', body: { grant: grant.map((p) => p.id), revoke: revoke.map((p) => p.id) } });
      await load(role.id);
      setMsg({ type: 'ok', text: `Saved ${role.name}: +${grant.length} granted, −${revoke.length} removed. Effective immediately.` });
    } catch (err) { report(err); setDraft(new Set(role.directPermissions)); } finally { setSaving(false); }
  }

  async function createRole(e) {
    e.preventDefault(); setMsg(null);
    try {
      const { id } = await api('/admin/roles', { method: 'POST', body: { name: newRole.name, ...(newRole.parentRoleId ? { parentRoleId: Number(newRole.parentRoleId) } : {}) } });
      setNewRole({ name: '', parentRoleId: '' });
      await load(id);
      setMsg({ type: 'ok', text: 'Role created.' });
    } catch (err) { setMsg({ type: 'error', text: err.details ? Object.values(err.details).join(', ') : `${err.status}: ${err.message}` }); }
  }

  const toggle = (k, on) => { const d = new Set(draft); if (on) d.add(k); else d.delete(k); setDraft(d); };
  const setGroup = (list, on) => { const d = new Set(draft); list.forEach((p) => { if (!inheritedFrom.has(key(p))) { if (on) d.add(key(p)); else d.delete(key(p)); } }); setDraft(d); };

  const q = query.trim().toLowerCase();
  const visible = perms.filter((p) => {
    const k = key(p);
    if (q && !`${k} ${p.description || ''}`.toLowerCase().includes(q)) return false;
    if (onlyOn && !draft.has(k) && !inheritedFrom.has(k)) return false;
    return true;
  });
  const byResource = visible.reduce((m, p) => { (m[p.resource] ||= []).push(p); return m; }, {});
  const effectiveNow = role ? new Set([...draft, ...inheritedFrom.keys()]).size : 0;

  return (
    <div className="stack">
      <PageHead title="Roles" fr="FR-07" lead="A child role inherits everything its parent has. Try making EMPLOYEE a child of FINANCE: the server rejects the cycle with 409." />
      <Alert msg={msg} />

      <div className="grid roles">
        <section className="card flush rtree-card">
          <div className="rtree-head">Role tree <span className="muted small">{roles.length} roles</span></div>
          <div className="rtree">
            {ordered.map((r) => (
              <button key={r.id} className={`rtree-row ${r.id === selected ? 'active' : ''}`} style={{ paddingLeft: 12 + r.depth * 18 }} onClick={() => pick(r)}>
                {r.depth > 0 && <span className="rtree-elbow" aria-hidden />}
                <span className="rtree-name">{r.name}</span>
                <span className="rtree-count" title={`${r.directPermissions.length} direct · ${r.effectivePermissions.length} effective`}>{r.effectivePermissions.length}</span>
              </button>
            ))}
          </div>
          <form className="rtree-new" onSubmit={createRole}>
            <div className="rtree-new-title"><Icon name="plus" />New role</div>
            <input className="compact" placeholder="e.g. AUDITOR" value={newRole.name} onChange={(e) => setNewRole({ ...newRole, name: e.target.value.toUpperCase() })} aria-label="New role name" />
            <select className="compact" value={newRole.parentRoleId} onChange={(e) => setNewRole({ ...newRole, parentRoleId: e.target.value })} aria-label="Parent of new role">
              <option value="">No parent (top level)</option>
              {roles.map((r) => <option key={r.id} value={r.id}>Inherits from {r.name}</option>)}
            </select>
            <button className="btn small primary" disabled={!newRole.name}>Create role</button>
          </form>
        </section>

        {role && (
          <section className="card role-editor">
            <div className="role-top">
              <div>
                <h2>{role.name}</h2>
                <p className="muted small">{role.description || 'No description'}</p>
                <div className="role-chain">
                  {ancestors.length
                    ? <>Inherits from {ancestors.map((a, i) => <span key={a.id}>{i > 0 && <span className="muted"> ← </span>}<button className="chip-link" onClick={() => pick(a)}>{a.name}</button></span>)}</>
                    : <span className="muted">Top-level role (inherits nothing)</span>}
                </div>
              </div>
              <label className="field role-parent">Parent role
                <select className="compact" value={role.parentRoleId ?? ''} onChange={(e) => changeParent(e.target.value)} disabled={dirty} title={dirty ? 'Save or discard permission changes first' : ''}>
                  <option value="">None (top level)</option>
                  {roles.filter((r) => r.id !== role.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
            </div>

            <div className="role-stats">
              <div><b>{draft.size}</b><span>Given directly</span></div>
              <div><b>{inheritedFrom.size}</b><span>Inherited</span></div>
              <div><b>{effectiveNow}</b><span>Total effective</span></div>
            </div>

            <div className="perm-toolbar">
              <div className="perm-search"><Icon name="search" /><input placeholder="Search permissions, e.g. refund or order:read" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
              <label className="perm-only"><input type="checkbox" checked={onlyOn} onChange={(e) => setOnlyOn(e.target.checked)} />Only what this role has</label>
              <div className="perm-legend">
                <span><i className="dot on" />Direct</span><span><i className="dot inh" />Inherited</span><span><i className="dot off" />Not given</span>
              </div>
            </div>

            <div className="perm-cards">
              {Object.entries(byResource).map(([resource, list]) => {
                const own = list.filter((p) => !inheritedFrom.has(key(p)));
                const allOn = own.length > 0 && own.every((p) => draft.has(key(p)));
                return (
                  <div key={resource} className="perm-card">
                    <div className="perm-card-head">
                      <span className="perm-res-name">{resource.replace(/_/g, ' ')}</span>
                      {own.length > 0 && <button type="button" className="chip-link" onClick={() => setGroup(list, !allOn)}>{allOn ? 'Clear' : 'Select all'}</button>}
                    </div>
                    {list.map((p) => {
                      const k = key(p);
                      const from = inheritedFrom.get(k);
                      const on = draft.has(k);
                      const changed = on !== before.has(k);
                      return (
                        <label key={k} className={`perm-item ${from ? 'inh' : on ? 'on' : ''} ${changed ? 'changed' : ''}`} title={p.description || k}>
                          <input type="checkbox" checked={on || !!from} disabled={!!from} onChange={(e) => toggle(k, e.target.checked)} />
                          <span className="perm-text">
                            <span className="perm-act">{actionLabel(p.action)}{changed && <em>{on ? 'adding' : 'removing'}</em>}</span>
                            {from ? <span className="perm-desc">from {from}</span> : p.description && <span className="perm-desc">{p.description}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                );
              })}
              {!visible.length && <p className="muted">No permission matches “{query}”.</p>}
            </div>

            <div className={`save-bar ${dirty ? 'show' : ''}`}>
              {dirty
                ? <span><b>{grant.length + revoke.length} unsaved change{grant.length + revoke.length === 1 ? '' : 's'}</b> <span className="muted">· +{grant.length} / −{revoke.length} on {role.name}</span></span>
                : <span className="muted">No unsaved changes</span>}
              <span className="spacer" />
              <button className="btn ghost" disabled={!dirty || saving} onClick={() => setDraft(new Set(role.directPermissions))}>Discard</button>
              <button className="btn primary" disabled={!dirty || saving} onClick={savePermissions}>{saving ? 'Saving…' : 'Save permissions'}</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
