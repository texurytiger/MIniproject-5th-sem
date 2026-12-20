import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import { ProductCard, buildTree } from '../components';
import { ActiveFilterChips, RecentSearchesBar, ViewModeToggle, recordRecentSearch } from '../SearchTools';

const SORTS = { featured: 'Featured', price_asc: 'Price: low to high', price_desc: 'Price: high to low', rating: 'Avg. customer review', newest: 'Newest' };
const PRICE_STEPS = [
  { label: 'Under Rs. 2k', max: 2000 },
  { label: 'Rs. 2k - 10k', min: 2000, max: 10000 },
  { label: 'Rs. 10k - 30k', min: 10000, max: 30000 },
  { label: 'Over Rs. 30k', min: 30000 },
];

function PriceRange({ minPrice, maxPrice, range, onApply }) {
  const [lo, setLo] = useState(minPrice);
  const [hi, setHi] = useState(maxPrice);
  useEffect(() => { setLo(minPrice); setHi(maxPrice); }, [minPrice, maxPrice]);
  const bad = lo !== '' && hi !== '' && Number(lo) > Number(hi);
  const apply = (e) => { e.preventDefault(); if (!bad) onApply({ minPrice: lo === '' ? '' : String(Math.max(0, Math.round(lo))), maxPrice: hi === '' ? '' : String(Math.max(0, Math.round(hi))) }); };
  return (
    <form className="fp-range" onSubmit={apply}>
      <label><span>Min Rs.</span><input type="number" min="0" inputMode="numeric" placeholder={range ? String(range.min) : '0'} value={lo} onChange={(e) => setLo(e.target.value)} aria-label="Minimum price" /></label>
      <span className="fp-dash">-</span>
      <label><span>Max Rs.</span><input type="number" min="0" inputMode="numeric" placeholder={range ? String(range.max) : 'Any'} value={hi} onChange={(e) => setHi(e.target.value)} aria-label="Maximum price" /></label>
      <button type="submit" disabled={bad}>Go</button>
      {bad && <small className="fp-err">Min must be less than max.</small>}
    </form>
  );
}

/** Shop page: the kept layout (results bar, filters, grid) in the BAGUETTE filter-panel style. Filters run on the server. */
export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'featured';
  const minRating = params.get('minRating') || '';
  const minPrice = params.get('minPrice') || '';
  const maxPrice = params.get('maxPrice') || '';
  const page = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);
  const [data, setData] = useState(null);
  const [cats, setCats] = useState([]);
  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('vendora.searchView') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('vendora.searchView', viewMode);
    } catch {
      return;
    }
  }, [viewMode]);

  useEffect(() => {
    if (q) recordRecentSearch(q);
  }, [q]);

  useEffect(() => { api('/catalog/categories', { auth: false }).then((d) => setCats(d.categories)).catch(() => {}); }, []);
  useEffect(() => {
    setData(null);
    const s = new URLSearchParams({ limit: '24', page: String(page) });
    ['q', 'category', 'sort', 'minRating', 'minPrice', 'maxPrice'].forEach((k) => params.get(k) && s.set(k, params.get(k)));
    api(`/catalog/products?${s}`, { auth: false }).then(setData).catch((e) => setData({ products: [], error: e.message }));
  }, [params, page]);

  const tree = useMemo(() => buildTree(cats), [cats]);
  const set = (changes) => {
    const s = new URLSearchParams(params);
    if (!('page' in changes)) s.delete('page');
    Object.entries(changes).forEach(([k, v]) => (v === '' || v == null ? s.delete(k) : s.set(k, v)));
    setParams(s);
  };
  const goToPage = (nextPage) => {
    const s = new URLSearchParams(params);
    if (nextPage <= 1) s.delete('page');
    else s.set('page', String(nextPage));
    setParams(s);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const cat = cats.find((c) => c.slug === category);
  const shown = data ? data.products : [];
  const total = data && typeof data.total === 'number' ? data.total : shown.length;
  const totalPages = data && data.totalPages ? data.totalPages : 1;
  const priceOn = (st) => String(st.min || '') === minPrice && String(st.max || '') === maxPrice;
  const anyFilter = category || minRating || minPrice || maxPrice;

  return (
    <div className="store-page search">
      <div className="search-bar">
        <span>
          {data ? (total > shown.length ? <>{shown.length} of {total} results</> : <>{total} result{total === 1 ? '' : 's'}</>) : 'Searching'}
          {(data && data.correctedQuery) ? <> for <b>"{data.correctedQuery}"</b></> : q ? <> for <b>"{q}"</b></> : null}
          {cat && <> in <b>{cat.name}</b></>}
        </span>
        <div className="search-bar-r">
          <ViewModeToggle mode={viewMode} onChange={setViewMode} />
          <button className="bg-btn outline small filters-toggle" onClick={() => setOpen(!open)}><Icon name="menu" />Filters</button>
          <label className="sort">Sort by
            <select value={sort} onChange={(e) => set({ sort: e.target.value === 'featured' ? '' : e.target.value })}>
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      </div>
      <RecentSearchesBar currentQuery={q} onSelect={(term) => set({ q: term })} />
      <ActiveFilterChips
        q={q}
        category={category}
        categoryName={cat ? cat.name : ''}
        minRating={minRating}
        minPrice={minPrice}
        maxPrice={maxPrice}
        onRemove={(key) => {
          if (key === 'price') set({ minPrice: '', maxPrice: '' });
          else set({ [key]: '' });
        }}
        onClearAll={() => set({ q: '', category: '', minRating: '', minPrice: '', maxPrice: '' })}
      />
      {data && data.correctedQuery && (
        <div className="did-you-mean">
          Showing results for <b>{data.correctedQuery}</b>. No matches for <s>{q}</s>; our search corrected the spelling.
        </div>
      )}
      <div className="search-grid">
        <aside className={`filter-panel ${open ? 'open' : ''}`} aria-label="Filters">
          <div className="fp-head"><h3>Filter by</h3>{anyFilter && <button className="fp-clear" onClick={() => set({ category: '', minRating: '', minPrice: '', maxPrice: '' })}>Clear</button>}</div>

          <h4>Category</h4>
          <div className="fp-chips">
            <button className={!category ? 'on' : ''} onClick={() => set({ category: '' })}>All</button>
            {tree.map((c) => <button key={c.id} className={category === c.slug ? 'on' : ''} onClick={() => set({ category: c.slug })}>{c.name}</button>)}
          </div>
          {tree.filter((c) => c.children.length).map((c) => (
            <div key={c.id} className="fp-sub">
              <span>{c.name}</span>
              <div className="fp-chips small">
                {c.children.map((k) => <button key={k.id} className={category === k.slug ? 'on' : ''} onClick={() => set({ category: k.slug })}>{k.name}</button>)}
              </div>
            </div>
          ))}

          <h4>Price</h4>
          <div className="fp-chips">
            {PRICE_STEPS.map((st) => (
              <button key={st.label} className={priceOn(st) ? 'on' : ''}
                onClick={() => set(priceOn(st) ? { minPrice: '', maxPrice: '' } : { minPrice: st.min || '', maxPrice: st.max || '' })}>{st.label}</button>
            ))}
          </div>
          <PriceRange minPrice={minPrice} maxPrice={maxPrice} range={data && data.priceRange} onApply={set} />
          {(minPrice || maxPrice) && !PRICE_STEPS.some(priceOn) && <p className="fp-note">Showing {minPrice ? `Rs. ${Number(minPrice).toLocaleString('en-IN')}` : 'Rs. 0'} - {maxPrice ? `Rs. ${Number(maxPrice).toLocaleString('en-IN')}` : 'any price'}</p>}
          {data && data.priceRange && <p className="fp-note">Prices in store: Rs. {data.priceRange.min.toLocaleString('en-IN')} - Rs. {data.priceRange.max.toLocaleString('en-IN')}</p>}

          <h4>Customer review</h4>
          <div className="fp-chips">
            {[['4', '4+ stars'], ['3', '3+ stars'], ['', 'Any rating']].map(([v, label]) => (
              <button key={label} className={minRating === v ? 'on' : ''} onClick={() => set({ minRating: v })}>{label}</button>
            ))}
          </div>
        </aside>
        <section>
          {data && data.error && <div className="alert error"><Icon name="alert" />{data.error}</div>}
          {data && !shown.length && !data.error && (
            <div className="no-results">
              <h2>No results{q ? <> for "{q}"</> : ''}</h2>
              <p className="muted">Check the spelling, try a more general word, remove a filter, or <Link to="/s">browse every product</Link>.</p>
            </div>
          )}
          <div className={`results ${viewMode === 'list' ? 'results-list' : ''}`}>{shown.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          {data && totalPages > 1 && (
            <nav className="search-pager" aria-label="Search results pagination">
              <button type="button" className="bg-btn outline small" disabled={page <= 1} onClick={() => goToPage(page - 1)}>Previous</button>
              <div className="search-pager-pages">
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`bg-btn small ${n === page ? 'dark' : 'outline'}`}
                    aria-current={n === page ? 'page' : undefined}
                    onClick={() => goToPage(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button type="button" className="bg-btn outline small" disabled={page >= totalPages} onClick={() => goToPage(page + 1)}>Next</button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
