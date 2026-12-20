import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../app/Icons';
import ProductArt from './ProductArt';
import { Price } from './components';
import { cart } from './cart';
import { useWishlist, wishlist } from './wishlist';

export default function WishlistDrawer({ open, onClose }) {
  const { items } = useWishlist();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="wish-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Saved wishlist"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="wish-drawer">
        <div className="wish-head">
          <div>
            <h2>Saved wishlist</h2>
            <span>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
          </div>
          <div className="wish-head-actions">
            {items.length > 0 && (
              <button type="button" className="btn small ghost" onClick={() => wishlist.clear()}>
                Clear all
              </button>
            )}
            <button type="button" className="btn small" onClick={onClose} aria-label="Close wishlist">
              <Icon name="x" />
            </button>
          </div>
        </div>

        <div className="wish-body">
          {!items.length ? (
            <div className="wish-empty">
              <Icon name="store" />
              <strong>No saved items yet</strong>
              <p>Tap the heart icon on any product card or product page to save it here for later.</p>
              <Link to="/s" className="btn primary small" onClick={onClose}>
                Browse products
              </Link>
            </div>
          ) : (
            <div className="wish-list">
              {items.map((item) => {
                const soldOut = item.status === 'SOLD_OUT' || item.stock === 0;
                return (
                  <div key={item.id} className="wish-row">
                    <Link to={`/p/${item.id}`} className="wish-thumb" onClick={onClose}>
                      <ProductArt image={item.image} imageUrl={item.imageUrl} category={item.category} label={item.name} />
                    </Link>
                    <div className="wish-info">
                      <Link to={`/p/${item.id}`} className="wish-name" onClick={onClose}>
                        {item.name}
                      </Link>
                      <Price p={item} />
                      <div className="wish-meta">
                        <span className={`wish-stock ${soldOut ? 'out' : 'in'}`}>
                          {soldOut ? 'Out of stock' : 'In stock'}
                        </span>
                        <div className="wish-row-actions">
                          {!soldOut && (
                            <button
                              type="button"
                              className="btn small primary"
                              onClick={() => {
                                if (cart.add(item, 1)) wishlist.remove(item.id);
                              }}
                            >
                              Move to bag
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn small ghost"
                            onClick={() => wishlist.remove(item.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

