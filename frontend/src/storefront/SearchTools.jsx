import { useEffect, useState } from 'react';
import Icon from '../app/Icons';

const RECENT_SEARCH_KEY = 'vendora.recentSearches';
const MAX_SEARCHES = 6;

function readRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentSearch(term) {
  const clean = String(term || '').trim();
  if (clean.length < 2) return;
  try {
    const next = [
      clean,
      ...readRecentSearches().filter((x) => String(x).toLowerCase() !== clean.toLowerCase()),
    ].slice(0, MAX_SEARCHES);
    localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

export function RecentSearchesBar({ currentQuery, onSelect }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    setItems(readRecentSearches());
  }, [currentQuery]);

  if (!items.length) return null;

  function clearAll() {
    try {
      localStorage.removeItem(RECENT_SEARCH_KEY);
    } catch {
      return;
    }
    setItems([]);
  }

  return (
    <div className="recent-searches" aria-label="Recent searches">
      <span className="rs-label">Recent:</span>
      <div className="rs-list">
        {items.map((term) => (
          <button
            key={term}
            type="button"
            className={`rs-chip ${String(currentQuery || '').toLowerCase() === term.toLowerCase() ? 'on' : ''}`}
            onClick={() => onSelect(term)}
          >
            {term}
          </button>
        ))}
      </div>
      <button type="button" className="rs-clear" onClick={clearAll}>
        Clear
      </button>
    </div>
  );
}

export function ActiveFilterChips({
  q,
  category,
  categoryName,
  minRating,
  minPrice,
  maxPrice,
  onRemove,
  onClearAll,
}) {
  const chips = [];
  if (q) chips.push({ key: 'q', label: `Search: ${q}` });
  if (category) chips.push({ key: 'category', label: `Category: ${categoryName || category}` });
  if (minPrice || maxPrice) {
    const lo = minPrice ? `Rs. ${Number(minPrice).toLocaleString('en-IN')}` : 'Rs. 0';
    const hi = maxPrice ? `Rs. ${Number(maxPrice).toLocaleString('en-IN')}` : 'Any';
    chips.push({ key: 'price', label: `Price: ${lo} to ${hi}` });
  }
  if (minRating) chips.push({ key: 'minRating', label: `Rating: ${minRating}+ stars` });

  if (!chips.length) return null;

  return (
    <div className="active-chips" aria-label="Active filters">
      <div className="ac-list">
        {chips.map((c) => (
          <span key={c.key} className="ac-chip">
            <span>{c.label}</span>
            <button
              type="button"
              onClick={() => onRemove(c.key)}
              aria-label={`Remove filter ${c.label}`}
            >
              <Icon name="x" />
            </button>
          </span>
        ))}
      </div>
      <button type="button" className="ac-reset" onClick={onClearAll}>
        Reset all
      </button>
    </div>
  );
}

export function ViewModeToggle({ mode, onChange }) {
  return (
    <div className="view-toggle" role="group" aria-label="Results layout">
      <button
        type="button"
        className={mode === 'grid' ? 'on' : ''}
        aria-pressed={mode === 'grid'}
        onClick={() => onChange('grid')}
      >
        <Icon name="grid" />
        <span>Grid</span>
      </button>
      <button
        type="button"
        className={mode === 'list' ? 'on' : ''}
        aria-pressed={mode === 'list'}
        onClick={() => onChange('list')}
      >
        <Icon name="menu" />
        <span>List</span>
      </button>
    </div>
  );
}

