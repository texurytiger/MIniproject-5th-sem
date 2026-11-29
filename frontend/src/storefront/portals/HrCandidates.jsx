import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { Kpi } from './charts';
import { CANDIDATE_STATUS, CANDIDATE_STATUS_META } from '../statuses';

const ACTION_LABEL = {
  [CANDIDATE_STATUS.SHORTLISTED]: 'Shortlist',
  [CANDIDATE_STATUS.INTERVIEWED]: 'Mark Interviewed',
  [CANDIDATE_STATUS.OFFERED]: 'Extend Offer',
  [CANDIDATE_STATUS.REJECTED]: 'Reject',
};

export default function HrCandidates() {
  const { can } = useAuth();
  const [candidates, setCandidates] = useState(null);
  const [counts, setCounts] = useState({});
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canUpdate = can('candidate:update');

  const load = () => {
    setError('');
    api('/hr/candidates')
      .then((d) => {
        setCandidates(d.candidates || []);
        setCounts(d.counts || {});
      })
      .catch((e) => {
        setError(e.message || 'Failed to load candidates');
        setCandidates([]);
      });
  };

  useEffect(() => { load(); }, []);

  const shown = useMemo(() => {
    return (candidates || []).filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${c.name} ${c.email} ${c.roleApplied} ${c.resumeNote}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [candidates, statusFilter, search]);

  async function advance(candidate, nextStatus) {
    setBusyId(candidate.id);
    setError('');
    setNotice('');
    try {
      const { candidate: updated } = await api(`/hr/candidates/${candidate.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setCandidates((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setCounts((prev) => ({
        ...prev,
        [candidate.status]: Math.max(0, (prev[candidate.status] || 1) - 1),
        [updated.status]: (prev[updated.status] || 0) + 1,
      }));
      setNotice(`${updated.name} moved to ${CANDIDATE_STATUS_META[updated.status].label}.`);
    } catch (e) {
      setError(e.message || 'Could not update candidate status.');
    } finally {
      setBusyId(null);
    }
  }

  const total = Object.values(counts).reduce((s, n) => s + Number(n || 0), 0);

  return (
    <div className="pt-stack">
      <div className="pt-head">
        <div>
          <h1>Applicant Pipeline (HR)</h1>
          <p className="muted">
            {canUpdate
              ? 'Review applicants and advance them through APPLIED → SHORTLISTED → INTERVIEWED → OFFERED / REJECTED.'
              : 'Read-only view of job applicants.'}
          </p>
        </div>
        <span className="spacer" />
        <button className="btn small outline" onClick={load}><Icon name="refresh" />Refresh</button>
      </div>

      {error && <div className="alert error"><Icon name="alert" />{error}</div>}
      {notice && <div className="alert ok"><Icon name="check" />{notice}</div>}

      <div className="kpis">
        <Kpi icon="users" label="Total applicants" value={total} note="All active & closed" />
        <Kpi icon="clock" label="Applied" value={counts.APPLIED || 0} note="Awaiting screening" tone={counts.APPLIED ? 'warn' : ''} />
        <Kpi icon="check" label="Shortlisted" value={counts.SHORTLISTED || 0} note="Ready for interview" />
        <Kpi icon="briefcase" label="Interviewed" value={counts.INTERVIEWED || 0} note="Pending final offer" />
        <Kpi icon="store" label="Offered" value={counts.OFFERED || 0} note="Offers extended" tone="ok" />
      </div>

      <section className="pt-card">
        <div className="chart-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="seg" style={{ flexWrap: 'wrap' }}>
            {['ALL', ...Object.values(CANDIDATE_STATUS)].map((st) => (
              <button key={st} className={statusFilter === st ? 'on' : ''} onClick={() => setStatusFilter(st)}>
                {st === 'ALL' ? `All (${total})` : `${CANDIDATE_STATUS_META[st].label} (${counts[st] || 0})`}
              </button>
            ))}
          </div>
          <div className="pt-search">
            <Icon name="search" />
            <input placeholder="Search name, role, skills…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        <table className="table inv">
          <thead>
            <tr>
              <th>Applicant</th>
              <th>Role Applied</th>
              <th>Exp</th>
              <th>Notes</th>
              <th>Status</th>
              <th>Reviewed By</th>
              <th className="right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {candidates === null && <tr><td colSpan="7" className="empty">Loading candidates…</td></tr>}
            {candidates !== null && shown.length === 0 && (
              <tr><td colSpan="7" className="empty">No applicants match this filter.</td></tr>
            )}
            {shown.map((c) => {
              const meta = CANDIDATE_STATUS_META[c.status] || { label: c.status, cls: 'warn' };
              const packedStyle = c.status === CANDIDATE_STATUS.SHORTLISTED
                ? { background: '#EDE9FE', color: '#5B21B6', border: '1px solid #DDD6FE' }
                : undefined;
              const isBusy = busyId === c.id;
              return (
                <tr key={c.id}>
                  <td>
                    <div>
                      <b>{c.name}</b>
                      <div className="small muted">{c.email}{c.phone ? ` · ${c.phone}` : ''}</div>
                    </div>
                  </td>
                  <td><b>{c.roleApplied}</b></td>
                  <td className="nowrap">{c.experienceYears} yrs</td>
                  <td className="small muted" style={{ maxWidth: 260 }}>{c.resumeNote || '—'}</td>
                  <td>
                    <span className={`badge dot ${meta.cls === 'packed' ? '' : meta.cls}`} style={packedStyle}>
                      {meta.label}
                    </span>
                  </td>
                  <td className="small muted">{c.reviewedByName || '—'}</td>
                  <td className="right">
                    {canUpdate && c.allowedTransitions && c.allowedTransitions.length > 0 ? (
                      <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                        {c.allowedTransitions.map((nextSt) => (
                          <button
                            key={nextSt}
                            className={`btn small ${nextSt === CANDIDATE_STATUS.REJECTED ? '' : 'primary'}`}
                            style={nextSt === CANDIDATE_STATUS.REJECTED ? { color: 'var(--deny)', borderColor: '#EBC6BA' } : undefined}
                            disabled={isBusy}
                            onClick={() => advance(c, nextSt)}
                          >
                            {ACTION_LABEL[nextSt] || nextSt}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="small muted">Terminal state</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
