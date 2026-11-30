import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../app/api';
import Icon from '../../app/Icons';
import ProductArt from '../ProductArt';
import { Price, QtyStepper, Shelf, Stars } from '../components';
import { cart, MAX_QTY, rupees, useCart } from '../cart';
import { BRAND } from '../../config';

export default function ProductPage() {
  const { me } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [related, setRelated] = useState([]);
  const [error, setError] = useState('');
  const { items } = useCart();

  useEffect(() => {
    setP(null); setError('');
    api(`/catalog/products/${id}`, { auth: false })
      .then(({ product }) => {
        setP(product);
        return product.category ? api(`/catalog/products?category=${product.category}&limit=12`, { auth: false }) : null;
      })
      .then((d) => d && setRelated(d.products.filter((x) => String(x.id) !== String(id))))
      .catch((e) => setError(e.status === 404 ? 'This product is not available.' : e.message));
  }, [id]);

  if (error) return <div className="store-page"><div className="denied"><h1>{error}</h1><Link className="btn" to="/">Back to the homepage</Link></div></div>;
  if (!p) return <div className="store-page"><div className="center muted">Loading…</div></div>;
  const sold = p.status === 'SOLD_OUT' || p.stock === 0;
  const inCart = (items.find((i) => i.id === p.id) || {}).qty || 0;
  const maxQty = Math.min(MAX_QTY, p.stock);

  return (
    <div className="store-page">
      <nav className="crumbs"><Link to="/">Home</Link><Icon name="chevron" />{p.category && <><Link to={`/s?category=${p.category}`}>{p.categoryName}</Link><Icon name="chevron" /></>}<span>{p.name}</span></nav>
      <div className="pdp">
        <div className="pdp-img"><ProductArt image={p.image} imageUrl={p.imageUrl} category={p.category} label={p.name} /></div>
        <div className="pdp-info">
          <h1>{p.name}</h1>
          <span className="small">Sold by {p.shopSlug ? <Link to={`/shop/${p.shopSlug}`}><b>{p.shopName || p.sellerName}</b></Link> : <b>{p.sellerName}</b>}</span>
          {p.categories.length > 0 && (
            <div className="pdp-cats">{p.categories.map((c, k) => <Link key={c} to={`/s?category=${c}`} className="cat-chip">{p.categoryNames[k]}</Link>)}</div>
          )}
          <Stars value={p.rating} count={p.reviews} />
          <hr />
          <Price p={p} size="lg" />
          <span className="small muted">Inclusive of all taxes</span>
          <hr />
          <h4>About this item</h4>
          <p>{p.description}</p>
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
          <dl className="buy-meta"><dt>Ships from</dt><dd>{BRAND.name}</dd><dt>Sold by</dt><dd>{p.shopSlug ? <Link to={`/shop/${p.shopSlug}`}>{p.shopName || p.sellerName}</Link> : p.sellerName}</dd><dt>Returns</dt><dd>7-day return window</dd></dl>
        </aside>
      </div>
      {p.category && <Shelf title={`More in ${p.categoryName}`} link={`/s?category=${p.category}`} products={related} />}
    </div>
  );
}
