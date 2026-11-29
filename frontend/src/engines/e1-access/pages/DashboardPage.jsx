import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../app/api';
import Icon from '../../../app/Icons';
import { Attention, BarList, CHART_COLORS as C, DayBars, Donut, Kpi, LineChart, greeting, periodLabels } from '../../../storefront/portals/charts';
import { rupees } from '../../../storefront/cart';
import { useAuth } from '../../../app/AuthContext';

/** Last 7 calendar days (oldest first) as YYYY-MM-DD, so days with no activity still show as zero. */
function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

/** Last N calendar months (oldest first) as YYYY-MM to match SQL DATE_FORMAT('%Y-%m'). */
function lastMonths(n) {
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

/** Admin overview: live RBAC, catalog, and GMV/revenue numbers from the database. */
export default function DashboardPage() {
  const { me } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/admin/overview').then(setD).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="alert error"><Icon name="alert" />{error}</div>;
  if (!d) return <div className="ws-card muted">Loading the overview…</div>;
  const users = d.usersByRole.reduce((s, r) => s + r.n, 0);
  const s = d.statusCounts;
  const days = lastDays(7).map((day) => ({
    day,
    a: (d.decisionsByDay.find((x) => x.day === day && x.decision === 'ALLOW') || {}).n || 0,
    b: (d.decisionsByDay.find((x) => x.day === day && x.decision === 'DENY') || {}).n || 0,
  }));
  const labels = periodLabels('month');
  const monthKeys = lastMonths(12);
  const rev = d.revenue || { gmv: 0, activeOrders: 0, settledGross: 0, refunded: 0, netRevenue: 0, byMonth: [] };
  const gmvSeries = monthKeys.map((ym) => (rev.byMonth.find((m) => m.ym === ym) || {}).gmv || 0);
  const netSeries = monthKeys.map((ym) => (rev.byMonth.find((m) => m.ym === ym) || {}).net || 0);
  const hasRevenue = rev.gmv > 0 || rev.netRevenue > 0;
  const allowed = days.reduce((t, x) => t + x.a, 0);
  const refused = days.reduce((t, x) => t + x.b, 0);
  const shopsWaiting = (d.shopCounts && d.shopCounts.PENDING) || 0;
  const todo = [
    shopsWaiting ? { key: 'shops', tone: 'info', title: `${shopsWaiting} seller shop${shopsWaiting === 1 ? '' : 's'} waiting for approval`, text: 'New sellers cannot change products, and customers cannot see their shop, until you approve it.', to: '/admin/approvals', action: 'Review' } : null,
    s.PENDING ? { key: 'pending', tone: 'info', title: `${s.PENDING} listing${s.PENDING === 1 ? '' : 's'} awaiting approval`, text: 'Customers cannot see these until they are approved.', to: '/admin/approvals', action: 'Review' } : null,
    d.lowStock ? { key: 'low', tone: 'warn', title: `${d.lowStock} product${d.lowStock === 1 ? '' : 's'} low on stock`, text: `${d.lowStockThreshold} or fewer units left across all shops.` } : null,
    s.SOLD_OUT ? { key: 'out', tone: 'bad', title: `${s.SOLD_OUT} product${s.SOLD_OUT === 1 ? '' : 's'} sold out`, text: 'Hidden from search until the seller restocks.' } : null,
    refused ? { key: 'deny', tone: 'warn', title: `${refused} refused request${refused === 1 ? '' : 's'} this week`, text: 'Worth a look if one account keeps getting refused.', to: '/admin/audit', action: 'Audit log' } : null,
  ].filter(Boolean);

  return (
    <>
      <div className="ws-head">
        <div><span className="ws-hello">{greeting().part}, {me?.user?.name?.split(' ')[0] || 'admin'}</span><h1>Overview</h1><p>{greeting().date} · live numbers from the database</p></div>
        <div className="row-actions"><Link className="bg-btn outline small" to="/admin/categories">Categories<Icon name="tree" /></Link><Link className="bg-btn small" to="/admin/audit">Audit log<Icon name="arrow" /></Link></div>
      </div>

      <div className="kpis">
        <Kpi icon="users" label="Accounts" value={users} note={`across ${d.usersByRole.filter((r) => r.n).length} roles`} />
        <Kpi icon="store" label="Products live" value={s.APPROVED} note={`${s.PENDING} awaiting approval`} />
        <Kpi icon="wallet" label="Gross GMV" value={rupees(rev.gmv)} note={`${rev.activeOrders} active orders · Net ${rupees(rev.netRevenue)}`} tone="ok" small />
        <Kpi icon="alert" label="Low stock" value={d.lowStock} note={`${d.lowStockThreshold} or fewer left`} tone={d.lowStock ? 'warn' : ''} />
        <Kpi icon="shield" label="Refused this week" value={refused} note={`of ${allowed + refused} access checks`} tone={refused ? 'warn' : 'ok'} />
      </div>

      <div className="charts">
        <section className="chart-card wide">
          <h3>Needs your attention</h3>
          <p className="chart-sub">Things across the store worth checking today.</p>
          <Attention items={todo} clear="All clear. Nothing needs you right now." />
        </section>
        <section className="chart-card wide">
          <h3>Access decisions, last 7 days</h3>
          <p className="chart-sub">Every permission check E1 made, allowed or refused (from the audit log).</p>
          <DayBars days={days} aLabel="Allowed" bLabel="Refused" width={1000} />
        </section>
        <section className="chart-card">
          <h3>Accounts by role</h3>
          <p className="chart-sub">EMPLOYEE is a parent role: nobody holds it directly.</p>
          <BarList rows={d.usersByRole.map((r) => ({ key: r.name, label: r.name, value: r.n }))} />
        </section>
        <section className="chart-card">
          <h3>Products by status</h3>
          <p className="chart-sub">Pending listings wait for your approval.</p>
          <Donut parts={[
            { label: 'Live', value: s.APPROVED, color: C.brown },
            { label: 'Sold out', value: s.SOLD_OUT, color: C.warn },
            { label: 'Awaiting approval', value: s.PENDING, color: C.tanSoft },
          ]} />
        </section>
        <section className="chart-card">
          <h3>Why requests were refused</h3>
          <p className="chart-sub">Top refusal reasons, all time.</p>
          {d.topDenials.length ? <BarList rows={d.topDenials.map((r) => ({ key: r.reason, label: r.reason, value: r.n }))} color={C.deny} /> : <p className="muted">No refusals recorded yet.</p>}
        </section>
        <section className="chart-card">
          <h3>Orders and revenue (GMV)</h3>
          <p className="chart-sub">
            GMV: <b>{rupees(rev.gmv)}</b> · Net settled: <b>{rupees(rev.netRevenue)}</b> · Refunds: <b>{rupees(rev.refunded)}</b>
          </p>
          <LineChart
            labels={labels}
            money
            empty={!hasRevenue}
            emptyTitle="No orders yet"
            emptyText="Place an order to populate monthly GMV and net revenue."
            series={[
              { label: 'GMV', values: gmvSeries, color: C.brown },
              { label: 'Net (after refunds)', values: netSeries, color: C.ok || '#059669' },
            ]}
          />
          {hasRevenue && (
            <div className="legend">
              <span><i style={{ background: C.brown }} />GMV (Orders)</span>
              <span><i style={{ background: C.ok || '#059669' }} />Net after refunds</span>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
