import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import Icon from '../../app/Icons';
import ProductArt from '../ProductArt';
import { cart, MAX_QTY, rupees, useCart } from '../cart';
import { QtyStepper } from '../components';
import { wishlist } from '../wishlist';
import { CartSavingsCard, FreeShippingMeter } from '../CartExtras';

export default function CartPage() {
  const { me, can, loading } = useAuth();
  const { items, count, total } = useCart();

  if (loading) return <div className="store-page"><p className="muted">Loading your cart…</p></div>;
  if (!me) {
    return <Navigate to="/login?next=/cart" replace />;
  }

  return (
    <div className="store-page cart-page">
      <section className="cart-list">
        <h1>Shopping cart</h1>
        {!items.length ? (
          <div className="no-results"><h2>Your cart is empty</h2><p className="muted"><Link to="/">Continue shopping</Link> — today's deals are on the homepage.</p></div>
        ) : (
          <>
            <FreeShippingMeter total={total} />
            <div className="cart-head"><span /><span className="small muted">Price</span></div>
            {items.map((i) => (
              <div key={i.id} className="cart-row">
                <Link to={`/p/${i.id}`} className="cart-img"><ProductArt image={i.image} category={i.category} label={i.name} /></Link>
                <div>
                  <Link to={`/p/${i.id}`} className="cart-name">{i.name}</Link>
                  <span className="stock">In stock</span>
                  <div className="cart-ctl">
                    <QtyStepper value={i.qty} max={Math.min(MAX_QTY, i.stock ?? MAX_QTY)} onChange={(n) => cart.setQty(i.id, n)} />
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => {
                        if (!wishlist.has(i.id)) wishlist.toggle(i);
                        cart.setQty(i.id, 0);
                      }}
                    >
                      Save for later
                    </button>
                    <button className="linkish" onClick={() => cart.setQty(i.id, 0)}>Remove</button>
                    {i.qty > 1 && <span className="small muted">{rupees(i.price)} each</span>}
                  </div>
                </div>
                <b className="cart-price">{rupees(i.price * i.qty)}</b>
              </div>
            ))}
            <div className="cart-sub">Subtotal ({count} item{count === 1 ? '' : 's'}): <b>{rupees(total)}</b></div>
          </>
        )}
      </section>
      {items.length > 0 && (
        <aside className="cart-box">
          <CartSavingsCard items={items} total={total} />
          <div className="cart-sub">Subtotal ({count} item{count === 1 ? '' : 's'}): <b>{rupees(total)}</b></div>
          {!me && <Link to="/login?next=/cart" className="btn primary block lg">Sign in to check out</Link>}
          {me && can('order:create') && (
            <>
              <Link to="/checkout" className="btn primary block lg">Proceed to buy</Link>
              <p className="small muted">Delivery address, shipping fee and payment on the next page.</p>
            </>
          )}
          {me && !can('order:create') && (
            <div className="alert error"><Icon name="lock" />Your account ({me.user.role}) cannot place orders. Sign in with a customer account to buy.</div>
          )}
        </aside>
      )}
    </div>
  );
}
