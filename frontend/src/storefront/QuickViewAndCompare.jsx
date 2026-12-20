import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../app/Icons';
import ProductArt from './ProductArt';
import { Price, Stars } from './components';
import { cart, off } from './cart';
import { compare, useCompare } from './compare';
import { useWishlist, wishlist } from './wishlist';

const qvListeners = new Set();
let activeProduct = null;

export const quickView = {
  open(product) {
    activeProduct = product || null;
    qvListeners.forEach((fn) => fn(activeProduct));
  },
  close() {
    activeProduct = null;
    qvListeners.forEach((fn) => fn(null));
  },
};

export function QuickViewHost() {
  const [product, setProduct] = useState(activeProduct);
  const wish = useWishlist();

  useEffect(() => {
    qvListeners.add(setProduct);
    return () => qvListeners.delete(setProduct);
  }, []);

  useEffect(() => {
    if (!product) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') quickView.close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product]);

  if (!product) return null;

  const sold = product.status === 'SOLD_OUT' || product.stock === 0;
  const saved = wish.has(product.id);

  return (
    <div
      className="qv-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Quick view: ${product.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) quickView.close();
      }}
    >
      <div className="qv-dialog">
        <button type="button" className="qv-close btn small" onClick={() => quickView.close()} aria-label="Close quick view">
          <Icon name="x" />
        </button>
        <div className="qv-grid">
          <div className="qv-media">
            <ProductArt image={product.image} imageUrl={product.imageUrl} category={product.category} label={product.name} />
          </div>
          <div className="qv-info">
            {product.categoryName && <span className="qv-cat">{product.categoryName}</span>}
            <h2>{product.name}</h2>
            <div className="qv-rating">
              <Stars value={product.rating} count={product.reviews} />
              <span className="qv-seller">by {product.shopName || product.sellerName || 'Vendora'}</span>
            </div>
            <Price p={product} size="lg" />
            <span className={`stock ${sold ? 'out' : product.stock <= 15 ? 'low' : ''}`}>
              {sold ? 'Currently unavailable' : product.stock <= 15 ? `Only ${product.stock} left in stock` : 'In stock'}
            </span>
            {product.description && <p className="qv-desc">{product.description}</p>}
            <div className="qv-actions">
              <button
                type="button"
                className="btn primary"
                disabled={sold}
                onClick={() => {
                  cart.add(product, 1);
                  quickView.close();
                }}
              >
                <Icon name="cart" />{sold ? 'Sold out' : 'Add to bag'}
              </button>
              <button
                type="button"
                className={`btn ${saved ? 'primary' : ''}`}
                onClick={() => wishlist.toggle(product)}
              >
                {saved ? 'Saved in wishlist' : 'Save to wishlist'}
              </button>
              <Link to={`/p/${product.id}`} className="btn" onClick={() => quickView.close()}>
                Full details
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CompareBar() {
  const { items } = useCompare();
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!items.length) setModalOpen(false);
  }, [items.length]);

  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  if (!items.length) return null;

  return (
    <>
      <div className="cmp-bar" role="region" aria-label="Product comparison tray">
        <div className="cmp-chips">
          <span className="cmp-count">Compare ({items.length}/{compare.max})</span>
          {items.map((item) => (
            <span key={item.id} className="cmp-chip">
              <span>{item.name}</span>
              <button type="button" onClick={() => compare.remove(item.id)} aria-label={`Remove ${item.name} from compare`}>
                <Icon name="x" />
              </button>
            </span>
          ))}
        </div>
        <div className="cmp-bar-actions">
          <button type="button" className="btn small ghost" onClick={() => compare.clear()}>
            Clear
          </button>
          <button
            type="button"
            className="btn small primary"
            disabled={items.length < 2}
            onClick={() => setModalOpen(true)}
          >
            Compare now
          </button>
        </div>
      </div>

      {modalOpen && (
        <div
          className="qv-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Side-by-side product comparison"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="cmp-modal">
            <div className="cmp-modal-head">
              <div>
                <h2>Compare products</h2>
                <span>Comparing {items.length} items side by side</span>
              </div>
              <button type="button" className="btn small" onClick={() => setModalOpen(false)}>
                Close
              </button>
            </div>
            <div className="cmp-table-wrap">
              <table className="cmp-table">
                <thead>
                  <tr>
                    <th>Attribute</th>
                    {items.map((item) => (
                      <th key={item.id}>
                        <div className="cmp-col-head">
                          <Link to={`/p/${item.id}`} onClick={() => setModalOpen(false)}>{item.name}</Link>
                          <button type="button" className="btn small ghost" onClick={() => compare.remove(item.id)} aria-label={`Remove ${item.name}`}>
                            <Icon name="x" />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Preview</th>
                    {items.map((item) => (
                      <td key={item.id}>
                        <Link to={`/p/${item.id}`} className="cmp-thumb" onClick={() => setModalOpen(false)}>
                          <ProductArt image={item.image} imageUrl={item.imageUrl} category={item.category} label={item.name} />
                        </Link>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>Price</th>
                    {items.map((item) => (
                      <td key={item.id}><Price p={item} /></td>
                    ))}
                  </tr>
                  <tr>
                    <th>Discount</th>
                    {items.map((item) => {
                      const d = off(item);
                      return <td key={item.id}>{d > 0 ? `${d}% off` : 'Standard price'}</td>;
                    })}
                  </tr>
                  <tr>
                    <th>Rating</th>
                    {items.map((item) => (
                      <td key={item.id}><Stars value={item.rating} count={item.reviews} /></td>
                    ))}
                  </tr>
                  <tr>
                    <th>Availability</th>
                    {items.map((item) => {
                      const sold = item.status === 'SOLD_OUT' || item.stock === 0;
                      return (
                        <td key={item.id}>
                          <span className={`stock ${sold ? 'out' : item.stock <= 15 ? 'low' : ''}`}>
                            {sold ? 'Out of stock' : `${item.stock} available`}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th>Category</th>
                    {items.map((item) => (
                      <td key={item.id}>{item.categoryName || 'General'}</td>
                    ))}
                  </tr>
                  <tr>
                    <th>Seller</th>
                    {items.map((item) => (
                      <td key={item.id}>{item.shopName || item.sellerName || 'Vendora'}</td>
                    ))}
                  </tr>
                  <tr>
                    <th>Action</th>
                    {items.map((item) => {
                      const sold = item.status === 'SOLD_OUT' || item.stock === 0;
                      return (
                        <td key={item.id}>
                          <button
                            type="button"
                            className="btn small primary"
                            disabled={sold}
                            onClick={() => cart.add(item, 1)}
                          >
                            {sold ? 'Sold out' : 'Add to bag'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

