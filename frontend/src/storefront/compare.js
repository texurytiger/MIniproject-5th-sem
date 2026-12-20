import { useEffect, useState } from 'react';
import { toast } from '../app/toast';

const COMPARE_KEY = 'vendora.compare';
const MAX_COMPARE = 4;
const listeners = new Set();

function readCompare() {
  try {
    const raw = localStorage.getItem(COMPARE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}

let items = readCompare();

function writeCompare(next) {
  items = next.slice(0, MAX_COMPARE);
  try {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(items));
  } catch {
    listeners.forEach((fn) => fn(items));
    return;
  }
  listeners.forEach((fn) => fn(items));
}

function shapeCompare(product) {
  return {
    id: product.id,
    name: product.name,
    description: product.description || '',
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
    details: product.details || null,
  };
}

export const compare = {
  max: MAX_COMPARE,
  get: () => items,
  has: (id) => items.some((x) => String(x.id) === String(id)),
  isFull: () => items.length >= MAX_COMPARE,
  toggle(product) {
    if (!product || !product.id) return false;
    if (compare.has(product.id)) {
      writeCompare(items.filter((x) => String(x.id) !== String(product.id)));
      return false;
    }
    if (items.length >= MAX_COMPARE) {
      toast.info(`You can compare up to ${MAX_COMPARE} products at a time.`);
      return false;
    }
    writeCompare([...items, shapeCompare(product)]);
    toast.ok(`${product.name} added to compare.`);
    return true;
  },
  remove(id) {
    writeCompare(items.filter((x) => String(x.id) !== String(id)));
  },
  clear() {
    if (!items.length) return;
    writeCompare([]);
  },
};

export function useCompare() {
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

