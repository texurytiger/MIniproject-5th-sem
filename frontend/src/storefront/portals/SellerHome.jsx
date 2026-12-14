import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { api, tokenStore } from '../../app/api';
import Icon from '../../app/Icons';
import ProductArt from '../ProductArt';
import { rupees } from '../cart';
import { buildTree } from '../components';
import { TABS } from './PortalLayout';
import { Attention, BarList, CHART_COLORS as C, Donut, Kpi, LineChart, greeting, periodLabels } from './charts';
import { SellerOrders, SellerPayments } from './SellerOrdersPayments';
import { useFlash } from '../../app/toast';

export const STATUS = {
  APPROVED: ['allow', 'Active'],
  SOLD_OUT: ['deny', 'Out of stock'],
  PENDING: ['warn', 'Awaiting approval'],
};
const PERIODS = [['day', 'Days'], ['week', 'Weeks'], ['month', 'Months'], ['year', 'Years']];

/** Seller approval banner: shown on every tab until an admin approves the shop. */
function ShopGate({ shop, reapplyDays, onShop }) {
  const [state, setState] = useState(null);
  if (!shop || shop.status === 'APPROVED') return null;
  const rejected = shop.status === 'REJECTED';
  const readyAt = shop.canReapplyAt ? new Date(shop.canReapplyAt) : null;
  const ready = rejected && readyAt && readyAt <= new Date();
  async function reapply() {
    setState({ busy: true });
    try { const { shop: sh } = await api('/seller/shop/reapply', { method: 'POST' }); onShop(sh); setState(null); } catch (e) { setState({ err: e.message }); }
  }
  return (
    <div className={`shop-gate ${rejected ? 'rejected' : ''}`} role="status">
      <Icon name={rejected ? 'alert' : 'clock'} />
      <div style={{ flex: 1 }}>
        <b>{rejected ? 'Your shop was not approved' : 'Your shop is waiting for admin approval'}</b>
        {rejected ? (
          <>
            <p><b>Reason:</b> {shop.reviewNote}</p>
            <p>Fix your shop details on <Link to="?tab=shop">My shop</Link>, then apply again. {ready ? 'You can apply again now.' : `You can apply again from ${readyAt ? readyAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'later'} (${reapplyDays} days after the decision).`}</p>
          </>
        ) : (
          <p>You can set up your shop details, logo and banner now. Until an admin approves the shop, customers cannot see it and you cannot change products.</p>
        )}
        {state && state.err && <span className="inv-msg err">{state.err}</span>}
      </div>
      {rejected && <button className="btn small primary" disabled={!ready || (state && state.busy)} onClick={reapply}>Apply again</button>}
    </div>
  );
}

function Seg({ value, onChange }) {
  return <div className="seg">{PERIODS.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

function buildSeries(analytics, period, metric, productId = null) {
  const now = new Date();
  const byDay = new Map((analytics?.byDay || []).map((d) => [d.day, d[metric] || 0]));
  const monthRows = productId
    ? (analytics?.byProductMonth || []).filter((m) => m.productId === Number(productId))
    : (analytics?.byMonth || []);
  const byMonth = new Map(monthRows.map((m) => [m.month, m[metric] || 0]));

  if (period === 'day') {
    const vals = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      vals.push(productId ? 0 : (byDay.get(key) || 0));
    }
    return vals;
  }
  if (period === 'week') {
    const vals = [];
    for (let i = 11; i >= 0; i--) {
      let sum = 0;
      for (let j = 0; j < 7; j++) {
        const d = new Date(now);
        d.setDate(d.getDate() - (i * 7 + j));
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        sum += productId ? 0 : (byDay.get(key) || 0);
      }
      vals.push(sum);
    }
    return vals;
  }
  if (period === 'month') {
    const vals = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      vals.push(byMonth.get(key) || 0);
    }
    return vals;
  }
  const vals = [];
  for (let i = 4; i >= 0; i--) {
    const yr = String(now.getFullYear() - i);
    let sum = 0;
    for (const [m, v] of byMonth.entries()) {
      if (m.startsWith(yr)) sum += v;
    }
    vals.push(sum);
  }
  return vals;
}

function SalesChart({ title, sub, money, analytics, metric, period, setPeriod }) {
  const labels = periodLabels(period);
  const values = buildSeries(analytics, period, metric);
  const hasData = !!(analytics?.available && (analytics?.totals?.orders || 0) > 0);
  return (
    <section className="chart-card">
      <div className="chart-head">
        <div><h3>{title}</h3><p className="chart-sub">{sub}</p></div>
        <Seg value={period} onChange={setPeriod} />
      </div>
      <LineChart
        labels={labels}
        money={money}
        series={[{ label: title, values, color: money ? C.tan : C.brown }]}
        empty={!hasData}
        emptyTitle="No sales yet"
        emptyText="Orders placed for your products will appear here."
      />
    </section>
  );
}

function Insights({ stats, analytics }) {
  const [period, setPeriod] = useState('month');
  const [pid, setPid] = useState(stats.products[0] ? stats.products[0].id : null);
  const s = stats.statusCounts;
  const low = stats.products.filter((p) => p.stock <= stats.lowStockThreshold && p.status !== 'PENDING');
  const one = stats.products.find((p) => p.id === Number(pid));
  const byStock = [...stats.products].sort((a, b) => a.stock - b.stock);
  const byProduct = analytics?.byProduct || [];
  const hasSales = !!(analytics?.available && (analytics?.totals?.orders || 0) > 0);
  const totalRevenue = analytics?.totals?.revenue || 0;
  const totalUnits = analytics?.totals?.unitsSold || 0;
  const oneProductStats = byProduct.find((x) => x.productId === Number(pid));
  const oneHasSales = !!(oneProductStats && oneProductStats.unitsSold > 0);
  return (
    <>
      <div className="kpis">
        <Kpi icon="store" label="Active listings" value={s.APPROVED} note="visible in the store" />
        <Kpi icon="alert" label="Low stock" value={low.length} note={`${stats.lowStockThreshold} or fewer left`} tone={low.length ? 'warn' : ''} />
        <Kpi icon="box" label="Units sold" value={totalUnits} note={`${analytics?.totals?.orders || 0} completed orders`} />
        <Kpi icon="wallet" label="Total sales revenue" value={rupees(totalRevenue)} note={`Stock value: ${rupees(stats.stockValue)}`} tone={totalRevenue > 0 ? 'ok' : ''} small />
      </div>

      <div className="charts">
        <section className="chart-card wide">
          <div className="chart-head">
            <div><h3>Needs your attention</h3><p className="chart-sub">Stock that is running out and listings still waiting for approval.</p></div>
            <Link className="bg-btn outline small" to="?tab=inventory">Open inventory<Icon name="arrow" /></Link>
          </div>
          <Attention clear="All stocked up. Nothing needs you right now." items={[
            ...[...stats.products].filter((p) => p.status !== 'PENDING' && p.stock <= stats.lowStockThreshold).sort((a, b) => a.stock - b.stock).map((p) => ({
              key: `s${p.id}`, tone: p.stock === 0 ? 'bad' : 'warn',
              title: p.stock === 0 ? `${p.name} is out of stock` : `${p.name}: only ${p.stock} left`,
              text: p.stock === 0 ? 'Hidden from search until you restock.' : `At or below your low-stock line of ${stats.lowStockThreshold}.`,
              to: '?tab=inventory', action: 'Restock',
            })),
            ...stats.products.filter((p) => p.status === 'PENDING').map((p) => ({
              key: `p${p.id}`, tone: 'info', title: `${p.name} is awaiting approval`, text: 'An admin checks new listings before customers see them.',
            })),
          ]} />
        </section>
        <SalesChart title="Products sold" sub="Units sold per period" analytics={analytics} metric="units" period={period} setPeriod={setPeriod} />
        <SalesChart title="Money made" sub="Revenue per period, in rupees" money analytics={analytics} metric="revenue" period={period} setPeriod={setPeriod} />

        <section className="chart-card">
          <h3>Revenue by product</h3>
          <p className="chart-sub">Earnings across your top-performing listings (₹).</p>
          {hasSales && byProduct.length ? (
            <BarList rows={byProduct.slice(0, 6).map((p) => ({ key: p.productId, label: p.name, value: p.revenue }))} color={C.brown} />
          ) : (
            <div className="chart chart-empty" style={{ minHeight: 170 }}>
              <BarList rows={stats.products.slice(0, 5).map((p) => ({ key: p.id, label: p.name, value: 0 }))} />
              <div className="empty-note"><b>No sales yet</b><span>Revenue by product appears once orders are paid.</span></div>
            </div>
          )}
        </section>
        <section className="chart-card">
          <h3>Best sellers</h3>
          <p className="chart-sub">Your top products by units sold.</p>
          {hasSales && byProduct.length ? (
            <BarList rows={[...byProduct].sort((a, b) => b.unitsSold - a.unitsSold).slice(0, 6).map((p) => ({ key: p.productId, label: p.name, value: p.unitsSold }))} color={C.tan} unit=" sold" />
          ) : (
            <div className="chart chart-empty" style={{ minHeight: 170 }}>
              <BarList rows={stats.products.slice(0, 5).map((p) => ({ key: p.id, label: p.name, value: 0 }))} />
              <div className="empty-note"><b>No sales yet</b><span>Top-selling items appear once orders are paid.</span></div>
            </div>
          )}
        </section>

        <section className="chart-card">
          <h3>Stock per product</h3>
          <p className="chart-sub">Orange bars are at or below the low-stock line ({stats.lowStockThreshold}).</p>
          <BarList rows={byStock.map((p) => ({ key: p.id, label: p.name, value: p.stock }))} threshold={stats.lowStockThreshold} thresholdLabel={`low stock ≤ ${stats.lowStockThreshold}`} />
        </section>
        <section className="chart-card">
          <h3>Listings by status</h3>
          <p className="chart-sub">New listings wait for admin approval before customers see them.</p>
          <Donut parts={[
            { label: 'Active', value: s.APPROVED, color: C.brown },
            { label: 'Out of stock', value: s.SOLD_OUT, color: C.warn },
            { label: 'Awaiting approval', value: s.PENDING, color: C.tanSoft },
          ]} />
        </section>
        <section className="chart-card">
          <h3>Products per category</h3>
          <p className="chart-sub">A product can sit in several categories, so these can add up to more than your listing count.</p>
          <BarList rows={stats.categoryMix.map((c) => ({ key: c.slug, label: c.parentId ? `  ${c.name}` : c.name, value: c.n }))} color={C.tan} />
        </section>

        <section className="chart-card wide">
          <div className="chart-head">
            <div><h3>One product up close</h3><p className="chart-sub">Units sold and revenue for a single product.</p></div>
            <div className="row-actions">
              <select value={pid || ''} onChange={(e) => setPid(e.target.value)} aria-label="Choose a product">
                {stats.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <Seg value={period} onChange={setPeriod} />
            </div>
          </div>
          {one && (
            <div className="one-prod">
              <div className="one-prod-card">
                <ProductArt image={one.image} imageUrl={one.imageUrl} label={one.name} />
                <dl>
                  <dt>Price</dt><dd>{rupees(one.price)}</dd>
                  <dt>In stock</dt><dd className={one.stock <= stats.lowStockThreshold ? 'warn' : ''}>{one.stock}</dd>
                  <dt>Units sold</dt><dd>{oneProductStats ? oneProductStats.unitsSold : 0}</dd>
                  <dt>Revenue</dt><dd>{rupees(oneProductStats ? oneProductStats.revenue : 0)}</dd>
                  <dt>Status</dt><dd>{STATUS[one.status][1]}</dd>
                </dl>
              </div>
              <div className="one-prod-charts">
                <LineChart
                  labels={periodLabels(period === 'day' || period === 'week' ? 'month' : period)}
                  series={[{ label: 'Units', values: buildSeries(analytics, period === 'day' || period === 'week' ? 'month' : period, 'units', one.id), color: C.brown }]}
                  empty={!oneHasSales}
                  emptyTitle="Units sold: none yet"
                  emptyText="This product's sales per period will show here."
                />
                <LineChart
                  labels={periodLabels(period === 'day' || period === 'week' ? 'month' : period)}
                  money
                  series={[{ label: 'Revenue', values: buildSeries(analytics, period === 'day' || period === 'week' ? 'month' : period, 'revenue', one.id), color: C.tan }]}
                  empty={!oneHasSales}
                  emptyTitle="Revenue: none yet"
                  emptyText="Money made from just this product."
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function CategoryPicker({ tree, value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="cat-picker">
      {tree.map((c) => (
        <span key={c.id} style={{ display: 'contents' }}>
          <label><input type="checkbox" checked={value.includes(c.id)} onChange={() => toggle(c.id)} />{c.name}</label>
          {c.children.map((k) => <label key={k.id} className="sub"><input type="checkbox" checked={value.includes(k.id)} onChange={() => toggle(k.id)} />{c.name} › {k.name}</label>)}
        </span>
      ))}
    </div>
  );
}

function emptyDetailsState(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const highlights = Array.isArray(d.highlights) ? d.highlights : [];
  const entries = d.specs && typeof d.specs === 'object' ? Object.entries(d.specs) : [];
  const specsRows = entries.length
    ? entries.map(([label, value]) => ({ label, value: String(value) }))
    : [{ label: '', value: '' }];
  return {
    highlightsText: highlights.join('\n'),
    specsRows,
    inTheBox: d.inTheBox || '',
    care: d.care || '',
    warranty: d.warranty || '',
  };
}

function serializeDetailsState(form) {
  const highlights = String(form.highlightsText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const specs = {};
  for (const row of form.specsRows || []) {
    const k = String(row.label || '').trim();
    const v = String(row.value || '').trim();
    if (k && v) {
      specs[k] = v;
    }
  }
  const inTheBox = String(form.inTheBox || '').trim();
  const care = String(form.care || '').trim();
  const warranty = String(form.warranty || '').trim();
  if (!highlights.length && !Object.keys(specs).length && !inTheBox && !care && !warranty) {
    return null;
  }
  return { highlights, specs, inTheBox, care, warranty };
}

function ProductDetailsFields({ value, onChange, idPrefix }) {
  const updateField = (key, val) => {
    onChange({ ...value, [key]: val });
  };
  const updateSpec = (idx, key, val) => {
    const next = value.specsRows.map((row, i) => (i === idx ? { ...row, [key]: val } : row));
    updateField('specsRows', next);
  };
  const addSpec = () => {
    if (value.specsRows.length >= 15) return;
    updateField('specsRows', [...value.specsRows, { label: '', value: '' }]);
  };
  const removeSpec = (idx) => {
    const next = value.specsRows.filter((_, i) => i !== idx);
    updateField('specsRows', next.length ? next : [{ label: '', value: '' }]);
  };

  return (
    <div className="pdp-form-details">
      <div className="pdp-form-details-head">
        <strong>Product details (shown on the product page)</strong>
        <span className="muted small">Optional highlights, specifications, box contents, care, and warranty.</span>
      </div>
      <div className="rgrid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '16px', marginTop: '10px' }}>
        <div>
          <label className="field-label" htmlFor={`${idPrefix}-highlights`}>Key highlights (one per line)</label>
          <textarea
            id={`${idPrefix}-highlights`}
            value={value.highlightsText}
            onChange={(e) => updateField('highlightsText', e.target.value)}
            placeholder={'Soft-touch silicone finish\nRaised camera lip protection\nSupports wireless charging'}
            style={{ minHeight: '96px' }}
          />
          <label className="field-label" htmlFor={`${idPrefix}-box`} style={{ marginTop: '10px' }}>What is in the box</label>
          <input
            id={`${idPrefix}-box`}
            type="text"
            maxLength={300}
            value={value.inTheBox}
            onChange={(e) => updateField('inTheBox', e.target.value)}
            placeholder="e.g. 1 x Ceramic Mug, Care Leaflet"
          />
          <label className="field-label" htmlFor={`${idPrefix}-care`} style={{ marginTop: '10px' }}>Care instructions</label>
          <input
            id={`${idPrefix}-care`}
            type="text"
            maxLength={300}
            value={value.care}
            onChange={(e) => updateField('care', e.target.value)}
            placeholder="e.g. Hand wash with mild soap"
          />
          <label className="field-label" htmlFor={`${idPrefix}-warranty`} style={{ marginTop: '10px' }}>Warranty and returns</label>
          <input
            id={`${idPrefix}-warranty`}
            type="text"
            maxLength={300}
            value={value.warranty}
            onChange={(e) => updateField('warranty', e.target.value)}
            placeholder="e.g. 6-month replacement warranty"
          />
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
            <label className="field-label" style={{ margin: 0 }}>Specifications</label>
            <button type="button" className="btn small" onClick={addSpec} disabled={value.specsRows.length >= 15}>
              <Icon name="plus" />Add spec
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {value.specsRows.map((row, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr) auto', gap: '8px', alignItems: 'center' }}>
                <input
                  type="text"
                  maxLength={60}
                  value={row.label}
                  onChange={(e) => updateSpec(idx, 'label', e.target.value)}
                  placeholder="Label (e.g. Material)"
                  aria-label={`Specification label ${idx + 1}`}
                />
                <input
                  type="text"
                  maxLength={160}
                  value={row.value}
                  onChange={(e) => updateSpec(idx, 'value', e.target.value)}
                  placeholder="Value (e.g. Stoneware)"
                  aria-label={`Specification value ${idx + 1}`}
                />
                <button type="button" className="btn small" onClick={() => removeSpec(idx)} aria-label={`Remove specification ${idx + 1}`}>
                  <Icon name="x" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ p, cats, tree, onSaved, onDeleted, locked }) {
  const [price, setPrice] = useState(String(p.price));
  const [stock, setStock] = useState(String(p.stock));
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(p.name);
  const [editDesc, setEditDesc] = useState(p.description || '');
  const [editDetails, setEditDetails] = useState(() => emptyDetailsState(p.details));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(false);
  const idsOf = (prod) => cats.filter((c) => prod.categories.includes(c.slug)).map((c) => c.id);
  const [catIds, setCatIds] = useState(idsOf(p));
  useEffect(() => {
    setCatIds(idsOf(p));
    setEditName(p.name);
    setEditDesc(p.description || '');
    setEditDetails(emptyDetailsState(p.details));
  }, [p, cats]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = Number(price) !== p.price || Number(stock) !== p.stock;
  const serializedEditDetails = serializeDetailsState(editDetails);
  const detailsDirty =
    editName.trim() !== p.name ||
    editDesc.trim() !== (p.description || '') ||
    JSON.stringify(serializedEditDetails) !== JSON.stringify(p.details || null);
  const catDirty = [...catIds].sort().join() !== idsOf(p).sort().join();

  async function run(fn, ok) {
    setState({ busy: true });
    try { const { product } = await fn(); onSaved(product); setState({ ok }); return true; } catch (e) {
      setState({ err: e.details ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message });
      return false;
    }
  }
  const save = () => run(() => api(`/catalog/products/${p.id}`, { method: 'PATCH', body: { price: Number(price), stock: Number(stock) } }), 'Saved');
  const saveDetails = async () => {
    const ok = await run(
      () => api(`/catalog/products/${p.id}`, {
        method: 'PATCH',
        body: { name: editName.trim(), description: editDesc.trim(), details: serializedEditDetails },
      }),
      'Details saved'
    );
    if (ok) setEditOpen(false);
  };
  const cancelEdit = () => {
    setEditOpen(false);
    setEditName(p.name);
    setEditDesc(p.description || '');
    setEditDetails(emptyDetailsState(p.details));
  };
  const removeProduct = async () => {
    setState({ busy: true });
    try {
      await api(`/catalog/products/${p.id}`, { method: 'DELETE' });
      onDeleted(p.id);
    } catch (e) {
      setConfirmDelete(false);
      setState({ err: `${e.code ? `${e.code}: ` : ''}${e.message}` });
    }
  };
  const saveCats = () => run(() => api(`/seller/products/${p.id}/categories`, { method: 'PUT', body: { categoryIds: catIds } }), 'Categories saved');
  const feature = () => run(() => api(`/seller/products/${p.id}/featured`, { method: 'PUT', body: { featured: !p.featured } }), p.featured ? 'Removed from featured' : 'Featured');
  const listingBadge = (() => {
    if (p.listingStatus === 'PENDING_WAREHOUSE') return ['warn', 'Pending Warehouse Verification'];
    if (p.listingStatus === 'REJECTED') return ['deny', 'Rejected'];
    if (p.status === 'APPROVED') return ['allow', 'Live / Approved'];
    return STATUS[p.status] || ['warn', p.status];
  })();
  const [cls, label] = listingBadge;
  return (
    <>
      <tr>
        <td><div className="inv-prod"><ProductArt image={p.image} imageUrl={p.imageUrl} category={p.category} /><div><Link to={`/p/${p.id}`}>{p.name}</Link><span>{p.categoryNames.join(' · ') || 'No category'} · ID {p.id}</span></div></div></td>
        <td>
          <span className={`badge dot ${cls}`}>{label}</span>
          {p.listingStatus === 'REJECTED' && p.rejectionReason && (
            <div className="small" style={{ color: 'var(--deny)', marginTop: 4 }}>{p.rejectionReason}</div>
          )}
        </td>
        <td><div className="inv-in"><span>₹</span><input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`Price of ${p.name}`} /></div></td>
        <td><input className="inv-qty" type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} aria-label={`Stock of ${p.name}`} /></td>
        <td className="right">
          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
            <button className={`btn small ${p.featured ? 'primary' : ''}`} disabled={locked} onClick={feature} title="Show first on your shop page">{p.featured ? '★ Featured' : '☆ Feature'}</button>
            <button className="btn small" disabled={locked} onClick={() => setEditOpen(!editOpen)} aria-expanded={editOpen}><Icon name="edit" />Edit details</button>
            <button className="btn small" disabled={locked} onClick={() => setOpen(!open)} aria-expanded={open}>Categories</button>
            <button className="btn small primary" disabled={locked || !dirty || (state && state.busy)} onClick={save}>Save</button>
            {!confirmDelete ? (
              <button className="btn small" style={{ color: 'var(--deny)' }} disabled={locked || (state && state.busy)} onClick={() => setConfirmDelete(true)}>Delete</button>
            ) : (
              <>
                <button className="btn small" style={{ background: 'var(--deny)', borderColor: 'var(--deny)', color: '#fff' }} disabled={state && state.busy} onClick={removeProduct}>Confirm</button>
                <button className="btn small" disabled={state && state.busy} onClick={() => setConfirmDelete(false)}>Cancel</button>
              </>
            )}
          </div>
          {state && state.ok && <span className="inv-msg ok"><Icon name="check" />{state.ok}</span>}
          {state && state.err && <span className="inv-msg err">{state.err}</span>}
        </td>
      </tr>
      {editOpen && (
        <tr className="inv-cats">
          <td colSpan="5">
            <div className="rgrid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)', gap: 12, alignItems: 'start' }}>
              <label className="field">
                <span>Product name (2-120 chars)</span>
                <input type="text" value={editName} maxLength={120} onChange={(e) => setEditName(e.target.value)} aria-label={`Name of ${p.name}`} />
              </label>
              <label className="field">
                <span>Description ({editDesc.length}/400)</span>
                <input type="text" value={editDesc} maxLength={400} onChange={(e) => setEditDesc(e.target.value)} aria-label={`Description of ${p.name}`} />
              </label>
            </div>
            <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--line)' }}>
              <ProductDetailsFields value={editDetails} onChange={setEditDetails} idPrefix={`edit-${p.id}`} />
            </div>
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button className="btn small primary" disabled={!detailsDirty || editName.trim().length < 2 || (state && state.busy)} onClick={saveDetails}>Save details</button>
              <button className="btn small" onClick={cancelEdit}>Cancel</button>
              {editName.trim().length < 2 && <span className="small" style={{ color: 'var(--deny)' }}>Name must be at least 2 characters.</span>}
            </div>
          </td>
        </tr>
      )}
      {open && (
        <tr className="inv-cats">
          <td colSpan="5">
            <p className="small muted" style={{ margin: '0 0 8px' }}>Tick every category this product belongs to (a phone case can be in Electronics and Mobile accessories). Categories are created by the admin team.</p>
            <CategoryPicker tree={tree} value={catIds} onChange={setCatIds} />
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button className="btn small primary" disabled={!catDirty || !catIds.length} onClick={saveCats}>Save categories</button>
              {!catIds.length && <span className="small" style={{ color: 'var(--deny)' }}>Pick at least one category.</span>}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Calls PATCH on another seller's product: E1 must answer 403 NOT_OWNER. */
function OwnershipCheck({ myId }) {
  const [res, setRes] = useState(null);
  async function run() {
    setRes({ busy: true });
    const { products } = await api('/catalog/products?limit=60', { auth: false });
    const other = products.find((x) => x.sellerId !== myId);
    if (!other) return setRes({ text: 'No product from another seller to test with.' });
    try {
      await api(`/catalog/products/${other.id}`, { method: 'PATCH', body: { price: other.price } });
      setRes({ bad: true, text: `Unexpected: the server allowed editing "${other.name}".` });
    } catch (e) {
      setRes({ code: e.status, text: `${e.status} ${e.code}: ${e.message}`, name: other.name, seller: other.sellerName });
    }
  }
  return (
    <section className="ws-card">
      <div className="chart-head">
        <div><h2>Ownership check</h2><p className="muted small">Try to change the price of a product listed by another seller. The server should refuse.</p></div>
        <button className="btn small" onClick={run} disabled={res && res.busy}><Icon name="play" />Run check</button>
      </div>
      {res && !res.busy && (
        <div className={`alert ${res.code === 403 ? 'ok' : 'error'}`}>
          <Icon name={res.code === 403 ? 'check' : 'alert'} />
          <span>{res.name && <>Tried "{res.name}" (seller: {res.seller}). </>}Server answered <b>{res.text}</b></span>
        </div>
      )}
    </section>
  );
}

function NewProductCard({ cats, tree, onCreated, onCancel }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [details, setDetails] = useState(() => emptyDetailsState(null));
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [stock, setStock] = useState('10');
  const [catIds, setCatIds] = useState([]);
  const [image, setImage] = useState('vase');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function handleImageFile(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPG or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be under 5 MB.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const res = await fetch('/api/seller/products/upload-image', {
        method: 'POST',
        headers: { 'Content-Type': file.type, Authorization: `Bearer ${tokenStore.get()}` },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Upload failed (${res.status})`);
      setImageUrl(data.imageUrl);
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || name.trim().length < 2) {
      setError('Enter a product name (at least 2 characters).');
      return;
    }
    const numPrice = Number(price);
    if (!price || isNaN(numPrice) || numPrice < 0) {
      setError('Enter a valid selling price.');
      return;
    }
    const numMrp = mrp ? Number(mrp) : numPrice;
    if (isNaN(numMrp) || numMrp < numPrice) {
      setError('MRP must be at least the selling price.');
      return;
    }
    const numStock = Number(stock);
    if (isNaN(numStock) || numStock < 0) {
      setError('Enter a valid stock number.');
      return;
    }
    if (!catIds.length) {
      setError('Pick at least one category.');
      return;
    }

    setBusy(true);
    try {
      const data = await api('/seller/products', {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim(),
          details: serializeDetailsState(details),
          price: numPrice,
          mrp: numMrp,
          stock: Math.floor(numStock),
          image,
          imageUrl: imageUrl || null,
          categoryIds: catIds,
        },
      });
      onCreated(data.product);
    } catch (e) {
      setError(e.details ? Object.entries(e.details).map(([k, v]) => `${k} ${v}`).join(', ') : e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ws-card" style={{ marginBottom: '24px', borderColor: 'var(--line-2)' }}>
      <div className="chart-head" style={{ marginBottom: '16px' }}>
        <div>
          <h2>Add new product to your shop</h2>
          <p className="muted small">List a handcrafted item with photo, pricing, inventory stock, and categories.</p>
        </div>
        <button type="button" className="btn small" onClick={onCancel}><Icon name="x" />Cancel</button>
      </div>

      {error && (
        <div className="alert error" style={{ marginBottom: '16px' }}>
          <Icon name="alert" /><span>{error}</span>
        </div>
      )}

      <form onSubmit={submit} noValidate>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '20px' }}>
          <div>
            <label className="field-label" htmlFor="np-name">Product Name *</label>
            <input
              id="np-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Stoneware Ceramic Mug"
              required
              autoFocus
            />

            <label className="field-label" htmlFor="np-desc" style={{ marginTop: '12px' }}>Description</label>
            <textarea
              id="np-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details on material, size, care, or crafting technique..."
              maxLength={400}
              style={{ minHeight: '80px' }}
            />
            <small className="muted" style={{ display: 'block', fontSize: '11px', textAlign: 'right' }}>{description.length}/400</small>

            <div className="rgrid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '12px', marginTop: '12px' }}>
              <div>
                <label className="field-label" htmlFor="np-price">Selling Price (₹) *</label>
                <input
                  id="np-price"
                  type="number"
                  min="0"
                  step="1"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g. 1499"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="np-mrp">MRP / List (₹)</label>
                <input
                  id="np-mrp"
                  type="number"
                  min="0"
                  step="1"
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                  placeholder={price ? `e.g. ${Math.round(Number(price) * 1.2)}` : 'e.g. 1999'}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="np-stock">Stock Quantity *</label>
                <input
                  id="np-stock"
                  type="number"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  required
                />
              </div>
            </div>

            <div style={{ marginTop: '16px' }}>
              <label className="field-label">Categories * (Select 1 to 8)</label>
              <CategoryPicker tree={tree} value={catIds} onChange={setCatIds} />
            </div>
          </div>

          <div>
            <label className="field-label">Product Photo</label>
            <div className="img-pick" style={{ marginTop: '4px', background: '#F8F6F1', padding: '14px', borderRadius: '10px' }}>
              <div
                className="img-prev"
                style={{
                  width: '100%',
                  height: '180px',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: '#EDE6DE',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {imageUrl ? (
                  <img src={imageUrl} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                ) : (
                  <ProductArt image={image} label={name || 'Preview'} />
                )}
              </div>

              <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <label className={`btn small primary ${uploading ? 'disabled' : ''}`}>
                  <Icon name="edit" />{uploading ? 'Uploading…' : imageUrl ? 'Replace photo' : 'Upload photo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    disabled={uploading}
                    onChange={(e) => handleImageFile(e.target.files[0])}
                  />
                </label>
                {imageUrl && (
                  <button type="button" className="btn small" onClick={() => setImageUrl('')}>
                    Remove
                  </button>
                )}
              </div>
              <small className="muted" style={{ display: 'block', marginTop: '6px', fontSize: '11.5px' }}>
                PNG, JPG or WebP (up to 5 MB).
              </small>

              <label className="field-label" style={{ marginTop: '16px' }}>Fallback Illustration</label>
              <select value={image} onChange={(e) => setImage(e.target.value)} style={{ width: '100%' }}>
                <option value="vase">Vase / Pottery</option>
                <option value="bowl">Bowl / Dish</option>
                <option value="candle">Candle</option>
                <option value="chair">Chair / Furniture</option>
                <option value="lamp">Lamp / Lighting</option>
                <option value="speaker">Speaker / Audio</option>
                <option value="headphones">Headphones</option>
                <option value="sleeve">Case / Sleeve</option>
                <option value="bottle">Bottle / Skincare</option>
                <option value="baguette">Baguette / Bakery</option>
                <option value="book">Book / Notebook</option>
              </select>
            </div>
          </div>
        </div>

        <div style={{ marginTop: '18px', paddingTop: '16px', borderTop: '1px solid var(--line)' }}>
          <ProductDetailsFields value={details} onChange={setDetails} idPrefix="np" />
        </div>

        <div className="row-actions" style={{ marginTop: '20px', justifyContent: 'flex-end', borderTop: '1px solid var(--line)', paddingTop: '16px' }}>
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || uploading}>
            {busy ? 'Publishing…' : 'Publish Product'}
          </button>
        </div>
      </form>
    </section>
  );
}

function Inventory({ products, setProducts, cats, me, locked }) {
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const tree = useMemo(() => buildTree(cats), [cats]);
  const shown = (products || []).filter((p) => `${p.name} ${p.categoryNames.join(' ')} ${p.status}`.toLowerCase().includes(filter.toLowerCase()));
  const saved = (np) => setProducts((list) => list.map((x) => (x.id === np.id ? np : x)));
  const deleted = (id) => setProducts((list) => list.filter((x) => x.id !== id));
  return (
    <>
      <div className="ws-head">
        <div><h1>Product inventory</h1><p>{products ? `${products.length} listing${products.length === 1 ? '' : 's'}` : 'loading…'} · prices, stock, categories and featured picks</p></div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <div className="pt-search"><Icon name="search" /><input placeholder="Search your listings" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
          <button className="btn primary" disabled={locked && !adding} title={locked ? 'Available once an admin approves your shop' : undefined} onClick={() => setAdding(!adding)} style={{ whiteSpace: 'nowrap' }}>
            <Icon name={adding ? 'x' : 'plus'} />{adding ? 'Cancel' : 'Upload product'}
          </button>
        </div>
      </div>
      {adding && (
        <NewProductCard
          cats={cats}
          tree={tree}
          onCreated={(newP) => {
            setProducts((list) => [newP, ...(list || [])]);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      <section className="ws-card flush" style={{ padding: 0 }}>
        <table className="table inv">
          <thead><tr><th>Product</th><th>Status</th><th>Price</th><th>Available</th><th /></tr></thead>
          <tbody>
            {shown.map((p) => <Row key={p.id} p={p} cats={cats} tree={tree} onSaved={saved} onDeleted={deleted} locked={locked} />)}
            {products && !shown.length && <tr><td colSpan="5" className="empty">No listings match.</td></tr>}
          </tbody>
        </table>
      </section>
      <p className="muted small">Setting stock to 0 marks a listing <b>Out of stock</b> and hides it from search; restocking makes it active again. New listings wait for admin approval.</p>
      <OwnershipCheck myId={me.user.id} />
    </>
  );
}

function ImagePick({ kind, url, onUploaded, disabled }) {
  const [state, setState] = useState(null);
  async function upload(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setState({ err: 'Choose a PNG, JPG or WebP image.' }); return; }
    if (file.size > 2 * 1024 * 1024) { setState({ err: 'That image is over 2 MB. Choose a smaller one.' }); return; }
    setState({ busy: true });
    try {
      const res = await fetch(`/api/seller/shop/${kind}`, { method: 'POST', headers: { 'Content-Type': file.type, Authorization: `Bearer ${tokenStore.get()}` }, body: file });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Upload failed (${res.status})`);
      onUploaded(data.shop); setState({ ok: 'Uploaded' });
    } catch (e) { setState({ err: e.message }); }
  }
  return (
    <div className="img-pick">
      <span className="field-label">{kind === 'logo' ? 'Logo' : 'Banner'}</span>
      <div className={`img-prev ${kind}`}>{url ? <img src={url} alt="" /> : <span>{kind === 'logo' ? 'No logo yet' : 'No banner yet (4:1 works best)'}</span>}</div>
      <label className={`btn small ${disabled ? 'disabled' : ''}`} style={{ alignSelf: 'flex-start' }}>
        <Icon name="edit" />{url ? 'Replace' : 'Upload'} {kind}
        <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={disabled} onChange={(e) => upload(e.target.files[0])} />
      </label>
      {state && state.busy && <span className="small muted">Uploading…</span>}
      {state && state.ok && <span className="inv-msg ok"><Icon name="check" />{state.ok}</span>}
      {state && state.err && <span className="inv-msg err">{state.err}</span>}
    </div>
  );
}

function MyShop({ products, setProducts, shop, setShop, locked }) {
  const [form, setForm] = useState({ name: '', slug: '', about: '', returnPolicy: '' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useFlash();
  const shopId = shop ? shop.sellerId : null;
  useEffect(() => {
    if (shop) setForm({ name: shop.name, slug: shop.slug, about: shop.about, returnPolicy: shop.returnPolicy });
  }, [shopId]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: null }); };
  async function save(e) {
    e.preventDefault(); setMsg(null);
    try { const { shop: sh } = await api('/seller/shop', { method: 'PUT', body: form }); setShop(sh); setMsg({ ok: 'Shop saved. Your public page is up to date.' }); } catch (ex) {
      if (ex.details) setErrors(ex.details); setMsg({ err: ex.message });
    }
  }
  async function toggleFeatured(p) {
    try { const { product } = await api(`/seller/products/${p.id}/featured`, { method: 'PUT', body: { featured: !p.featured } }); setProducts((l) => l.map((x) => (x.id === product.id ? product : x))); } catch (ex) { setMsg({ err: ex.message }); }
  }
  if (shop === undefined) return <div className="ws-card muted">Loading your shop…</div>;
  return (
    <>
      <div className="ws-head">
        <div><h1>My shop</h1><p>What customers see on your shop page.</p></div>
        {shop && shop.status === 'APPROVED' && <Link className="bg-btn dark small" to={`/shop/${shop.slug}`}>View my shop page<Icon name="arrow" /></Link>}
      </div>
      <form className="ws-card" onSubmit={save} noValidate>
        <h2>Shop details</h2>
        <p className="muted">Name, web address, a short description and your return policy.</p>
        <div className="form-grid">
          <label className="field"><span>Shop name</span><input value={form.name} onChange={set('name')} className={errors.name ? 'bad' : ''} /><small className="field-error-txt">{errors.name}</small></label>
          <label className="field"><span>Web address</span><div className="inv-in" style={{ width: '100%' }}><span>/shop/</span><input value={form.slug} onChange={set('slug')} className={errors.slug ? 'bad' : ''} /></div><small className="field-error-txt">{errors.slug}</small></label>
          <label className="field full"><span>About your shop</span><textarea value={form.about} onChange={set('about')} maxLength={600} /><small className="muted">{form.about.length}/600</small></label>
          <label className="field full"><span>Return policy</span><textarea value={form.returnPolicy} onChange={set('returnPolicy')} maxLength={1000} /><small className="muted">{form.returnPolicy.length}/1000</small></label>
        </div>
        <div className="row-actions" style={{ marginTop: 14 }}>
          <button className="btn primary">Save shop details</button>
          {msg && msg.ok && <span className="inv-msg ok"><Icon name="check" />{msg.ok}</span>}
          {msg && msg.err && <span className="inv-msg err">{msg.err}</span>}
        </div>
      </form>
      <section className="ws-card">
        <h2>Logo and banner</h2>
        <p className="muted">PNG, JPG or WebP, up to 2 MB each.{!shop && ' Save your shop details first.'}</p>
        <div className="rgrid form-grid" style={{ gridTemplateColumns: '180px 1fr' }}>
          <ImagePick kind="logo" url={shop && shop.logoUrl} onUploaded={setShop} disabled={!shop} />
          <ImagePick kind="banner" url={shop && shop.bannerUrl} onUploaded={setShop} disabled={!shop} />
        </div>
      </section>
      <section className="ws-card">
        <h2>Featured products</h2>
        <p className="muted">Click to choose which products show first on your shop page and in the homepage "Curated pieces" band.</p>
        <div className="featured-grid">
          {(products || []).filter((p) => p.status !== 'PENDING').map((p) => (
            <button type="button" key={p.id} className={`feat ${p.featured ? 'on' : ''}`} disabled={locked} onClick={() => toggleFeatured(p)} aria-pressed={p.featured}>
              <span className="tick"><Icon name="check" /></span>
              <ProductArt image={p.image} imageUrl={p.imageUrl} label={p.name} />
              <b>{p.name}</b>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

export default function SellerHome() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const tab = params.get('tab') || TABS.seller[0].id;
  const [products, setProducts] = useState(null);
  const [cats, setCats] = useState([]);
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState('');
  const [shop, setShop] = useState(undefined);            // undefined = loading, null = no shop yet
  const [reapplyDays, setReapplyDays] = useState(7);
  const locked = !!shop && shop.status !== 'APPROVED';    // the server enforces this too (403 SHOP_NOT_APPROVED)

  useEffect(() => {
    api('/seller/shop').then((d) => { setShop(d.shop); if (d.reapplyDays !== undefined) setReapplyDays(d.reapplyDays); }).catch((e) => { setError(e.message); setShop(null); });
    api('/seller/products').then((d) => setProducts(d.products)).catch((e) => { setError(e.message); setProducts([]); });
    api('/catalog/categories', { auth: false }).then((d) => setCats(d.categories)).catch(() => {});
  }, []);
  useEffect(() => {
    if (tab === 'overview') {
      api('/seller/stats').then(setStats).catch((e) => setError(e.message));
      api('/seller/analytics').then(setAnalytics).catch(() => {});
    }
  }, [tab, products]);

  const gate = <ShopGate shop={shop} reapplyDays={reapplyDays} onShop={setShop} />;
  if (tab === 'orders') return <>{gate}<SellerOrders /></>;
  if (tab === 'payments') return <>{gate}<SellerPayments /></>;

  return (
    <>
      {gate}
      {error && <div className="alert error"><Icon name="alert" />{error}</div>}
      {tab === 'overview' && (
        <>
          <div className="ws-head">
            <div><span className="ws-hello">{greeting().part}, {me.user.name}</span><h1>Shop insights</h1><p>{greeting().date} · how your catalog is doing</p></div>
            <div className="row-actions"><Link className="bg-btn outline small" to="?tab=shop">My shop<Icon name="store" /></Link><Link className="bg-btn small" to="?tab=inventory">Update stock<Icon name="arrow" /></Link></div>
          </div>
          {stats ? <Insights stats={stats} analytics={analytics} /> : <div className="ws-card muted">Loading your numbers…</div>}
        </>
      )}
      {tab === 'inventory' && <Inventory products={products} setProducts={setProducts} cats={cats} me={me} locked={locked} />}
      {tab === 'shop' && <MyShop products={products} setProducts={setProducts} shop={shop} setShop={setShop} locked={locked} />}
    </>
  );
}
