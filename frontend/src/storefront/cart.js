import { useEffect, useState } from 'react';
import { tokenStore } from '../app/api';
import { toast } from '../app/toast';

/**
 * Browser-side cart (like a guest cart). Checkout is server-side in Sprint 2 (E2 orders + payments),
 * so nothing here is trusted: prices are re-read from the server at checkout.
 */
const KEY = 'baguette.cart';
export const MAX_QTY = 10;   // per product per order
const read = () => {
  if (!tokenStore.get()) return [];
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
};
const write = (items) => {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* private mode */ }
  window.dispatchEvent(new Event('team3:cart'));
};

export const cart = {
  items: read,
  add(product, qty = 1, { quiet = false } = {}) {
    if (!tokenStore.get()) { toast.info('Sign in to add items to your cart.'); return false; }
    const items = read();
    const row = items.find((i) => i.id === product.id);
    const cap = Math.min(MAX_QTY, product.stock ?? MAX_QTY);
    if (row && row.qty >= cap) { toast.info(`You already have the most you can buy of ${product.name} (${cap}).`); return false; }
    if (row) row.qty = Math.min(cap, row.qty + qty);
    else items.push({ id: product.id, name: product.name, price: product.price, mrp: product.mrp, image: product.image, imageUrl: product.imageUrl || null, category: product.category, stock: product.stock, qty: Math.min(cap, qty) });
    write(items);
    if (!quiet) toast.ok(`${product.name} added to your cart.`);
    return true;
  },
  setQty(id, qty) {
    if (!tokenStore.get()) return;
    const row = read().find((i) => i.id === id);
    write(read().map((i) => (i.id === id ? { ...i, qty } : i)).filter((i) => i.qty > 0));
    if (row && qty <= 0) toast.ok(`${row.name} removed from your cart.`);
  },
  qtyOf: (id) => (read().find((i) => i.id === id) || {}).qty || 0,
  clear() {
    try { localStorage.removeItem(KEY); } catch { /* private mode */ }
    window.dispatchEvent(new Event('team3:cart'));
  },
};

export function useCart() {
  const [items, setItems] = useState(read);
  useEffect(() => {
    const on = () => setItems(read());
    window.addEventListener('team3:cart', on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener('team3:cart', on); window.removeEventListener('storage', on); };
  }, []);
  return { items, count: items.reduce((n, i) => n + i.qty, 0), total: items.reduce((n, i) => n + i.qty * i.price, 0) };
}

export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const off = (p) => (p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0);
