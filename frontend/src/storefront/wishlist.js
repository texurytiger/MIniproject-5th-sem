import { useEffect, useState } from 'react';
import { toast } from '../app/toast';

const WISH_KEY = 'vendora.wishlist';
const listeners = new Set();

function readWishlist() {
  try {
    const raw = localStorage.getItem(WISH_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let items = readWishlist();

function writeWishlist(next) {
  items = next;
  try {
    localStorage.setItem(WISH_KEY, JSON.stringify(next));
  } catch {
    listeners.forEach((fn) => fn(items));
    return;
  }
  listeners.forEach((fn) => fn(items));
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === WISH_KEY) {
      items = readWishlist();
      listeners.forEach((fn) => fn(items));
    }
  });
}

function shapeItem(product) {
  return {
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
    sellerName: product.sellerName,
    shopName: product.shopName,
  };
}

export const wishlist = {
  get: () => items,
  has: (id) => items.some((x) => String(x.id) === String(id)),
  toggle(product) {
    if (!product || !product.id) return false;
    if (wishlist.has(product.id)) {
      writeWishlist(items.filter((x) => String(x.id) !== String(product.id)));
      toast.info(`${product.name} removed from wishlist.`);
      return false;
    }
    writeWishlist([shapeItem(product), ...items]);
    toast.ok(`${product.name} saved to wishlist.`);
    return true;
  },
  remove(id) {
    const target = items.find((x) => String(x.id) === String(id));
    writeWishlist(items.filter((x) => String(x.id) !== String(id)));
    if (target) toast.info(`${target.name} removed from wishlist.`);
  },
  clear() {
    if (!items.length) return;
    writeWishlist([]);
    toast.info('Wishlist cleared.');
  },
};

export function useWishlist() {
  const [list, setList] = useState(items);
  useEffect(() => {
    listeners.add(setList);
    return () => listeners.delete(setList);
  }, []);
  return {
    items: list,
    count: list.length,
    has: (id) => list.some((x) => String(x.id) === String(id)),
  };
}

