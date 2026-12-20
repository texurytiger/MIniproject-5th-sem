import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../app/api';
import Icon, { initials } from '../../app/Icons';
import ProductArt from '../ProductArt';
import { Price, QtyStepper, Shelf, Stars } from '../components';
import { cart, MAX_QTY, rupees, useCart } from '../cart';
import { BRAND } from '../../config';
import { ImageLightbox, RecentlyViewedShelf, recordRecentlyViewed } from '../RecentAndZoom';
import { useWishlist, wishlist } from '../wishlist';

const SORT_OPTIONS = [
  { value: 'recent', label: 'Most Recent' },
  { value: 'highest', label: 'Top Rated' },
  { value: 'lowest', label: 'Lowest Rated' },
  { value: 'helpful', label: 'Most Helpful' },
];

const EMPTY_SUMMARY = {
  averageRating: 0,
  totalCount: 0,
  breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
  reviews: [],
};

function resolveProductDetails(p) {
  const raw = p.details && typeof p.details === 'object' ? p.details : {};
  const highlights = Array.isArray(raw.highlights) && raw.highlights.length
    ? raw.highlights
    : [
        p.description || `${p.name} built for everyday use.`,
        `Sold and fulfilled through ${BRAND.name}.`,
        'Eligible for 7-day returns on unused items in original packaging.',
      ];
  const specs = raw.specs && typeof raw.specs === 'object' ? raw.specs : {};
  return {
    highlights,
    specs,
    inTheBox: raw.inTheBox || `1 x ${p.name}, Care Leaflet`,
    care: raw.care || 'Keep clean and dry; follow any care instructions included in the box.',
    warranty: raw.warranty || '7-day replacement window for transit damage or defects.',
  };
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ProductPage() {
  const { me } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const detailsRef = useRef(null);
  const reviewsRef = useRef(null);
  const [p, setP] = useState(null);
  const [related, setRelated] = useState([]);
  const [error, setError] = useState('');
  const { items } = useCart();
  const wish = useWishlist();

  const [reviewData, setReviewData] = useState(EMPTY_SUMMARY);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [starFilter, setStarFilter] = useState(null);
  const [sortBy, setSortBy] = useState('recent');

  const [formOpen, setFormOpen] = useState(false);
  const [myRating, setMyRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [myTitle, setMyTitle] = useState('');
  const [myComment, setMyComment] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [hasExistingReview, setHasExistingReview] = useState(false);

  const loadReviews = useCallback(async (ratingVal = starFilter, sortVal = sortBy) => {
    setReviewsLoading(true);
    try {
      const params = new URLSearchParams();
      if (ratingVal) params.set('rating', String(ratingVal));
      if (sortVal) params.set('sort', sortVal);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const data = await api(`/products/${id}/reviews${qs}`, { auth: !!me });
      setReviewData(data);

      // Pre-fill form if logged-in user already has a review on this product
      if (me && !ratingVal) {
        const mine = (data.reviews || []).find((r) => Number(r.userId) === Number(me.id));
        if (mine) {
          setHasExistingReview(true);
          setMyRating(mine.rating);
          setMyTitle(mine.title || '');
          setMyComment(mine.comment || '');
        } else {
          setHasExistingReview(false);
        }
      }
    } catch {
      // Product error handler already handles 404
    } finally {
      setReviewsLoading(false);
    }
  }, [id, me, starFilter, sortBy]);

  useEffect(() => {
    setP(null);
    setError('');
    setStarFilter(null);
    setSortBy('recent');
    setFormOpen(false);
    setMyRating(5);
    setMyTitle('');
    setMyComment('');
    setHasExistingReview(false);

    api(`/catalog/products/${id}`, { auth: false })
      .then(({ product }) => {
        setP(product);
        return product.category ? api(`/catalog/products?category=${product.category}&limit=12`, { auth: false }) : null;
      })
      .then((d) => d && setRelated(d.products.filter((x) => String(x.id) !== String(id))))
      .catch((e) => setError(e.status === 404 ? 'This product is not available.' : e.message));
  }, [id]);

  useEffect(() => {
    if (!p) return;
    recordRecentlyViewed(p);
    loadReviews(starFilter, sortBy);
  }, [p, starFilter, sortBy, loadReviews]);

  const scrollToDetails = (e) => {
    e.preventDefault();
    detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToReviews = (e) => {
    e.preventDefault();
    reviewsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenReviewForm = () => {
    if (!me) {
      navigate(`/login?next=/p/${id}`);
      return;
    }
    setFormOpen((v) => !v);
    setFormError('');
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!me) {
      navigate(`/login?next=/p/${id}`);
      return;
    }
    setFormError('');
    if (!myComment.trim()) {
      setFormError('Please write a review comment before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      await api(`/products/${id}/reviews`, {
        method: 'POST',
        body: { rating: myRating, title: myTitle, comment: myComment },
      });
      setFormOpen(false);
      setHasExistingReview(true);
      await loadReviews(starFilter, sortBy);
      const { product } = await api(`/catalog/products/${id}`, { auth: false });
      setP(product);
    } catch (err) {
      setFormError(err.message || 'Could not save your review.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHelpful = async (reviewId) => {
    if (!me) {
      navigate(`/login?next=/p/${id}`);
      return;
    }
    try {
      const res = await api(`/products/${id}/reviews/${reviewId}/helpful`, { method: 'POST' });
      setReviewData((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) => (
          r.id === reviewId
            ? { ...r, helpfulCount: res.helpfulCount, viewerVotedHelpful: true }
            : r
        )),
      }));
    } catch {
      // Toast/error handled by api()
    }
  };

  if (error) return <div className="store-page"><div className="denied"><h1>{error}</h1><Link className="btn" to="/">Back to the homepage</Link></div></div>;
  if (!p) return <div className="store-page"><div className="center muted">Loading...</div></div>;

  const sold = p.status === 'SOLD_OUT' || p.stock === 0;
  const inCart = (items.find((i) => i.id === p.id) || {}).qty || 0;
  const maxQty = Math.min(MAX_QTY, p.stock);
  const displayRating = reviewData.totalCount > 0 ? reviewData.averageRating : p.rating;
  const displayCount = reviewData.totalCount > 0 ? reviewData.totalCount : p.reviews;
  const details = resolveProductDetails(p);
  const specEntries = Object.entries(details.specs);

  return (
    <div className="store-page">
      <nav className="crumbs"><Link to="/">Home</Link><Icon name="chevron" />{p.category && <><Link to={`/s?category=${p.category}`}>{p.categoryName}</Link><Icon name="chevron" /></>}<span>{p.name}</span></nav>
      <div className="pdp">
        <div className="pdp-img">
          <button type="button" className="pdp-img-wrap" onClick={() => setLightboxOpen(true)} aria-label={`Inspect ${p.name} image`}>
            <ProductArt image={p.image} imageUrl={p.imageUrl} category={p.category} label={p.name} />
            <span className="pdp-zoom-hint">Click to zoom</span>
          </button>
        </div>
        <div className="pdp-info">
          <h1>{p.name}</h1>
          <span className="small">Sold by {p.shopSlug ? <Link to={`/shop/${p.shopSlug}`}><b>{p.shopName || p.sellerName}</b></Link> : <b>{p.sellerName}</b>}</span>
          {p.categories.length > 0 && (
            <div className="pdp-cats">{p.categories.map((c, k) => <Link key={c} to={`/s?category=${c}`} className="cat-chip">{p.categoryNames[k]}</Link>)}</div>
          )}
          <a href="#customer-reviews" className="pdp-rating-link" onClick={scrollToReviews} title="Jump to customer reviews">
            <Stars value={displayRating} count={displayCount} />
            <span className="pdp-rating-badge">{displayCount === 1 ? '1 customer review' : `${Number(displayCount).toLocaleString('en-IN')} customer reviews`}</span>
          </a>
          <hr />
          <Price p={p} size="lg" />
          <span className="small muted">Inclusive of all taxes</span>
          <hr />
          <h4>About this item</h4>
          <p>{p.description}</p>
          {details.highlights.length > 0 && (
            <ul className="pdp-highlights">
              {details.highlights.map((item, idx) => <li key={idx}>{item}</li>)}
            </ul>
          )}
          <a href="#product-details" className="pdp-details-jump" onClick={scrollToDetails}>
            See full product details &amp; specifications
          </a>
        </div>
        <aside className="buybox">
          <Price p={p} />
          <span className="small"><Icon name="truck" /> Free delivery on your first order</span>
          {sold ? <span className="stock out">Currently unavailable</span> : <span className={`stock ${p.stock <= 15 ? 'low' : ''}`}>{p.stock <= 15 ? `Only ${p.stock} left in stock` : 'In stock'}</span>}
          {!sold && (
            <>
              {inCart ? (
                <div className="in-cart">
                  <div className="in-cart-top"><Icon name="check" /><span><b>In your cart</b><small>{rupees(p.price * inCart)} for {inCart}</small></span></div>
                  <div className="in-cart-row">
                    <QtyStepper value={inCart} max={maxQty} size="lg" onChange={(n) => cart.setQty(p.id, Math.min(n, maxQty))} />
                    <Link to="/cart" className="btn">Go to cart</Link>
                  </div>
                  {inCart >= maxQty && <small className="muted">That's the most you can buy in one order.</small>}
                </div>
              ) : (
                <button className="btn primary block lg" onClick={() => {
                  if (!me) { navigate(`/login?next=/p/${p.id}`); return; }
                  cart.add(p, 1);
                }}><Icon name="cart" />Add to cart</button>
              )}
              <button className="btn block lg" onClick={() => {
                if (!me) { navigate(`/login?next=/p/${p.id}`); return; }
                if (!inCart) cart.add(p, 1, { quiet: true });
                navigate('/checkout');
              }}>Buy now</button>
            </>
          )}
          <button
            type="button"
            className={`btn block ${wish.has(p.id) ? 'primary' : ''}`}
            onClick={() => wishlist.toggle(p)}
          >
            {wish.has(p.id) ? 'Saved in wishlist' : 'Save to wishlist'}
          </button>
          <dl className="buy-meta"><dt>Ships from</dt><dd>{BRAND.name}</dd><dt>Sold by</dt><dd>{p.shopSlug ? <Link to={`/shop/${p.shopSlug}`}>{p.shopName || p.sellerName}</Link> : p.sellerName}</dd><dt>Returns</dt><dd>7-day return window</dd></dl>
        </aside>
      </div>

      <section id="product-details" ref={detailsRef} className="pdp-details-section" aria-label="Product details">
        <div className="pdp-details-head">
          <h2>Product details</h2>
          <p className="muted small">Specifications, materials &amp; care for {p.name}</p>
        </div>
        <div className="pdp-details-grid">
          <div className="pdp-details-col">
            <div className="pdp-detail-block">
              <h3>Key highlights</h3>
              <ul className="pdp-detail-list">
                {details.highlights.map((item, idx) => (
                  <li key={idx}><Icon name="check" /><span>{item}</span></li>
                ))}
              </ul>
            </div>
            <div className="pdp-detail-block">
              <h3>What&apos;s in the box</h3>
              <p className="pdp-detail-copy">{details.inTheBox}</p>
            </div>
            <div className="pdp-detail-cards">
              <div className="pdp-detail-mini">
                <span className="pdp-mini-label">Care instructions</span>
                <p>{details.care}</p>
              </div>
              <div className="pdp-detail-mini">
                <span className="pdp-mini-label">Warranty &amp; returns</span>
                <p>{details.warranty}</p>
              </div>
            </div>
          </div>
          <div className="pdp-details-col">
            <div className="pdp-detail-block">
              <h3>Specifications &amp; item information</h3>
              <dl className="pdp-specs">
                {specEntries.map(([label, value]) => (
                  <div key={label} className="pdp-spec-row">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
                <div className="pdp-spec-row">
                  <dt>Brand / Seller</dt>
                  <dd>{p.shopSlug ? <Link to={`/shop/${p.shopSlug}`}>{p.shopName || p.sellerName}</Link> : p.sellerName}</dd>
                </div>
                {p.categoryNames.length > 0 && (
                  <div className="pdp-spec-row">
                    <dt>Category</dt>
                    <dd>{p.categoryNames.join(', ')}</dd>
                  </div>
                )}
                <div className="pdp-spec-row">
                  <dt>Availability</dt>
                  <dd>{sold ? 'Currently unavailable' : p.stock <= 15 ? `In stock (${p.stock} left)` : 'In stock'}</dd>
                </div>
                <div className="pdp-spec-row">
                  <dt>Item SKU</dt>
                  <dd>BG-{String(p.id).padStart(4, '0')}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section id="customer-reviews" ref={reviewsRef} className="rev-section" aria-label="Customer Reviews">
        <div className="rev-summary">
          <h2>Customer Reviews</h2>
          <div className="rev-score-row">
            <Stars value={reviewData.averageRating} />
            <strong className="rev-score-text">{Number(reviewData.averageRating).toFixed(1)} out of 5</strong>
          </div>
          <p className="rev-total-count muted">
            {reviewData.totalCount} {reviewData.totalCount === 1 ? 'global rating' : 'global ratings'}
          </p>

          <div className="rev-bars" role="group" aria-label="Filter reviews by star rating">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = reviewData.breakdown[star] || 0;
              const pct = reviewData.totalCount > 0 ? Math.round((count / reviewData.totalCount) * 100) : 0;
              const active = starFilter === star;
              return (
                <button
                  key={star}
                  type="button"
                  className={`rev-bar-row ${active ? 'on' : ''}`}
                  onClick={() => setStarFilter(active ? null : star)}
                  aria-pressed={active}
                >
                  <span className="rev-bar-label">{star} star</span>
                  <span className="rev-bar-track"><span className="rev-bar-fill" style={{ width: `${pct}%` }} /></span>
                  <span className="rev-bar-pct">{pct}%</span>
                </button>
              );
            })}
          </div>

          {starFilter && (
            <button type="button" className="rev-clear-btn" onClick={() => setStarFilter(null)}>
              Clear {starFilter}-star filter
            </button>
          )}

          <div className="rev-write-cta">
            <h3>Review this product</h3>
            <p className="small muted">Share your thoughts with other customers</p>
            <button type="button" className="btn block" onClick={handleOpenReviewForm}>
              {hasExistingReview ? 'Edit your review' : 'Write a customer review'}
            </button>
          </div>
        </div>

        <div className="rev-feed-col">
          {formOpen && (
            <form className="rev-form" onSubmit={handleSubmitReview}>
              <div className="rev-form-head">
                <h3>{hasExistingReview ? 'Update your review' : 'Create Review'}</h3>
                <button type="button" className="rev-form-close" onClick={() => setFormOpen(false)} aria-label="Close review form">
                  <Icon name="x" />
                </button>
              </div>

              <div className="rev-form-field">
                <span className="rev-label">Overall rating</span>
                <div className="rev-star-picker" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= (hoverRating || myRating);
                    return (
                      <button
                        key={star}
                        type="button"
                        className={`rev-star-btn ${filled ? 'on' : ''}`}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setMyRating(star)}
                        aria-label={`${star} star${star > 1 ? 's' : ''}`}
                        aria-checked={myRating === star}
                        role="radio"
                      >
                        *
                      </button>
                    );
                  })}
                  <span className="small muted">{myRating} of 5 stars</span>
                </div>
              </div>

              <label className="rev-form-field">
                <span className="rev-label">Add a headline</span>
                <input
                  type="text"
                  maxLength={120}
                  value={myTitle}
                  onChange={(e) => setMyTitle(e.target.value)}
                  placeholder="What's most important to know?"
                />
              </label>

              <label className="rev-form-field">
                <span className="rev-label">Add a written review</span>
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={myComment}
                  onChange={(e) => setMyComment(e.target.value)}
                  placeholder="What did you like or dislike? What did you use this product for?"
                  required
                />
              </label>

              {formError && <p className="rev-form-err">{formError}</p>}

              <div className="rev-form-actions">
                <button type="submit" className="btn primary" disabled={submitting}>
                  {submitting ? 'Saving' : hasExistingReview ? 'Update review' : 'Submit review'}
                </button>
                <button type="button" className="btn" onClick={() => setFormOpen(false)}>Cancel</button>
              </div>
            </form>
          )}

          {!me && (
            <div className="rev-signin-banner">
              <span>Have you used this product?</span>
              <Link to={`/login?next=/p/${id}`} className="btn small">Sign in to write a review</Link>
            </div>
          )}

          <div className="rev-controls">
            <div className="rev-controls-left">
              <strong>
                {starFilter
                  ? `Showing ${starFilter}-star reviews (${reviewData.reviews.length})`
                  : `Top reviews (${reviewData.reviews.length})`}
              </strong>
              {starFilter && (
                <button type="button" className="rev-clear-inline" onClick={() => setStarFilter(null)}>
                  Clear filter
                </button>
              )}
            </div>
            <label className="rev-sort">
              <span className="small muted">Sort by:</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort reviews">
                {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>

          {reviewsLoading ? (
            <div className="rev-empty muted">Loading reviews...</div>
          ) : reviewData.reviews.length === 0 ? (
            <div className="rev-empty">
              <p className="muted">
                {starFilter
                  ? `No ${starFilter}-star reviews yet.`
                  : 'No customer reviews yet. Be the first to review this product!'}
              </p>
              {starFilter && (
                <button type="button" className="btn small" onClick={() => setStarFilter(null)}>
                  Show all reviews
                </button>
              )}
            </div>
          ) : (
            <div className="rev-list">
              {reviewData.reviews.map((r) => (
                <article key={r.id} className="rev-card">
                  <div className="rev-author">
                    <span className="rev-avatar" aria-hidden>{initials(r.authorName)}</span>
                    <span className="rev-author-name">{r.authorName}</span>
                  </div>
                  <div className="rev-headline-row">
                    <Stars value={r.rating} />
                    {r.title && <strong className="rev-title">{r.title}</strong>}
                  </div>
                  <div className="rev-meta-row">
                    <span className="small muted">Reviewed on {formatDate(r.createdAt)}</span>
                    {r.verifiedPurchase && (
                      <span className="rev-verified">
                        <Icon name="check" /> Verified Purchase
                      </span>
                    )}
                  </div>
                  <p className="rev-body">{r.comment}</p>
                  <div className="rev-card-foot">
                    <button
                      type="button"
                      className={`rev-helpful-btn ${r.viewerVotedHelpful ? 'voted' : ''}`}
                      onClick={() => handleHelpful(r.id)}
                      disabled={r.viewerVotedHelpful}
                    >
                      {r.viewerVotedHelpful ? 'Helpful (Voted)' : 'Helpful'} ({r.helpfulCount})
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {p.category && <Shelf title={`More in ${p.categoryName}`} link={`/s?category=${p.category}`} products={related} />}

      <RecentlyViewedShelf excludeId={p.id} />

      <ImageLightbox open={lightboxOpen} onClose={() => setLightboxOpen(false)} title={p.name}>
        <ProductArt image={p.image} imageUrl={p.imageUrl} category={p.category} label={p.name} />
      </ImageLightbox>
    </div>
  );
}
