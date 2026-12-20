import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../app/Icons';
import ProductArt from './ProductArt';
import { Price } from './components';

const RECENT_KEY = 'vendora.recent';
const MAX_RECENT = 8;

function readRecent() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(product) {
  if (!product || !product.id) return;
  const entry = {
    id: product.id,
    name: product.name,
    price: product.price,
    mrp: product.mrp,
    image: product.image,
    imageUrl: product.imageUrl,
    category: product.category,
    categoryName: product.categoryName,
    rating: product.rating,
    reviews: product.reviews,
    stock: product.stock,
    status: product.status,
  };
  try {
    const next = [entry, ...readRecent().filter((item) => String(item.id) !== String(product.id))].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

export function RecentlyViewedShelf({ excludeId }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const list = readRecent().filter((item) => String(item.id) !== String(excludeId));
    setItems(list);
  }, [excludeId]);

  if (!items.length) return null;

  function clearHistory() {
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      return;
    }
    setItems([]);
  }

  return (
    <section className="recent-shelf" aria-label="Recently viewed products">
      <div className="recent-head">
        <h2>Recently viewed</h2>
        <button type="button" className="btn small ghost" onClick={clearHistory}>
          Clear history
        </button>
      </div>
      <div className="shelf-row">
        {items.map((item) => (
          <Link key={item.id} to={`/p/${item.id}`} className="pcard">
            <div className="pcard-img">
              <ProductArt image={item.image} imageUrl={item.imageUrl} category={item.category} label={item.name} />
            </div>
            <div className="pcard-body">
              <span className="pcard-name">{item.name}</span>
              <Price p={item} />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function ImageLightbox({ open, onClose, title, children }) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!open) {
      setZoomed(false);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Product image preview'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lightbox-dialog">
        <div className="lightbox-head">
          <strong>{title}</strong>
          <div className="lightbox-controls">
            <button type="button" className="btn small" onClick={() => setZoomed((z) => !z)}>
              {zoomed ? 'Reset zoom' : 'Zoom in'}
            </button>
            <button type="button" className="btn small primary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
        <div className="lightbox-body">
          <div className={`lightbox-media ${zoomed ? 'zoomed' : ''}`} onClick={() => setZoomed((z) => !z)}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function FloatingBackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 360);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <button
      type="button"
      className={`fab-top ${visible ? 'show' : ''}`}
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    >
      <Icon name="arrow" />
      <span>Top</span>
    </button>
  );
}

