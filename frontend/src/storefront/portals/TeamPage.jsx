import { useCallback, useEffect, useState } from 'react';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { useFlash } from '../../app/toast';

/** An officer/manager builds their team from associates who are in nobody's team. Refunds above an associate's limit go to their officer. */
export default function TeamPage() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useFlash();
  const load = useCallback(() => api('/team').then(setD).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => { load(); }, [load]);

  async function run(fn, ok) {
    setMsg(null);
    try { await fn(); setMsg({ ok }); load(); } catch (e) { setMsg({ err: e.message }); }
  }

  return (
    <div className="pt-stack">
      <div className="pt-head">
        <div>
          <h1>My team</h1>
          <p className="muted">{d ? `Your team is made of ${d.associateRole} accounts. ` : ''}Each associate belongs to one officer. Their above-limit work (for example big refunds) is escalated to you.</p>
        </div>
        <span className="spacer" />
        <button className="btn small outline" onClick={load}><Icon name="refresh" />Refresh</button>
      </div>
      {msg && msg.ok && <div className="alert ok"><Icon name="check" />{msg.ok}</div>}
      {msg && msg.err && <div className="alert error"><Icon name="alert" />{msg.err}</div>}
      {d && (
        <div className="team-grid">
          <section className="pt-card">
            <h3 style={{ margin: '0 0 6px' }}>In my team ({d.members.length})</h3>
            {!d.members.length && <p className="muted small">Nobody yet. Add associates from the list on the right.</p>}
            {d.members.map((u) => (
              <div className="team-row" key={u.id}>
                <div><b>{u.name}</b><div className="small muted">{u.email}{u.isActive ? '' : ' · deactivated'}</div></div>
                <button className="btn small ghost" onClick={() => run(() => api(`/team/members/${u.id}`, { method: 'DELETE' }), `${u.name} left your team.`)}>Remove</button>
              </div>
            ))}
          </section>
          <section className="pt-card">
            <h3 style={{ margin: '0 0 6px' }}>Not in any team ({d.available.length})</h3>
            {!d.available.length && <p className="muted small">Every {d.associateRole} is already in a team. HR can request new accounts.</p>}
            {d.available.map((u) => (
              <div className="team-row" key={u.id}>
                <div><b>{u.name}</b><div className="small muted">{u.email}</div></div>
                <button className="btn small primary" onClick={() => run(() => api('/team/members', { method: 'POST', body: { userId: u.id } }), `${u.name} joined your team.`)}><Icon name="check" />Add</button>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
