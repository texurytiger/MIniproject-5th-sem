import Icon from '../../app/Icons';

function csvCell(value) {
  const s = String(value == null ? '' : value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportProductsCsv(products) {
  const rows = [
    ['ID', 'Name', 'Status', 'Listing Status', 'Price (INR)', 'MRP (INR)', 'Stock', 'Featured', 'Categories'],
    ...(products || []).map((p) => [
      p.id,
      p.name,
      p.status,
      p.listingStatus || '',
      p.price,
      p.mrp || p.price,
      p.stock,
      p.featured ? 'Yes' : 'No',
      (p.categoryNames || []).join(' | '),
    ]),
  ];
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vendora-seller-catalog.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function filterAndSortSellerProducts(products, { query, statusFilter, sortBy, lowStockOnly }) {
  const q = String(query || '').trim().toLowerCase();
  const filtered = (products || []).filter((p) => {
    if (statusFilter && p.status !== statusFilter) return false;
    if (lowStockOnly && !(p.stock > 0 && p.stock <= 10)) return false;
    if (!q) return true;
    const hay = `${p.id} ${p.name} ${(p.categoryNames || []).join(' ')} ${p.status} ${p.listingStatus || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const sorted = [...filtered];
  if (sortBy === 'price_asc') sorted.sort((a, b) => Number(a.price) - Number(b.price));
  else if (sortBy === 'price_desc') sorted.sort((a, b) => Number(b.price) - Number(a.price));
  else if (sortBy === 'stock_asc') sorted.sort((a, b) => Number(a.stock) - Number(b.stock));
  else if (sortBy === 'name_asc') sorted.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  else sorted.sort((a, b) => Number(b.id) - Number(a.id));
  return sorted;
}

export function SellerCatalogToolbar({
  products,
  query,
  setQuery,
  statusFilter,
  setStatusFilter,
  sortBy,
  setSortBy,
  lowStockOnly,
  setLowStockOnly,
  onExport,
}) {
  const list = products || [];
  const activeCount = list.filter((p) => p.status === 'APPROVED').length;
  const lowCount = list.filter((p) => p.stock > 0 && p.stock <= 10).length;
  const outCount = list.filter((p) => p.status === 'SOLD_OUT' || p.stock === 0).length;

  return (
    <div className="seller-tools">
      <div className="seller-stats">
        <span className="seller-stat"><b>{list.length}</b> Total listings</span>
        <span className="seller-stat allow"><b>{activeCount}</b> Active</span>
        <span className="seller-stat warn"><b>{lowCount}</b> Low stock (&le; 10)</span>
        <span className="seller-stat deny"><b>{outCount}</b> Out of stock</span>
      </div>
      <div className="seller-controls">
        <div className="pt-search">
          <Icon name="search" />
          <input
            placeholder="Search by product name, ID, or category"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search seller catalog"
          />
        </div>
        <select className="compact" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="APPROVED">Active</option>
          <option value="SOLD_OUT">Out of stock</option>
          <option value="PENDING">Awaiting approval</option>
        </select>
        <select className="compact" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort listings">
          <option value="newest">Newest first</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="stock_asc">Stock: Low to High</option>
          <option value="name_asc">Name: A to Z</option>
        </select>
        <button
          type="button"
          className={`btn small ${lowStockOnly ? 'primary' : ''}`}
          onClick={() => setLowStockOnly((v) => !v)}
        >
          Low stock only
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!list.length}
          onClick={onExport}
        >
          Export CSV
        </button>
      </div>
    </div>
  );
}

