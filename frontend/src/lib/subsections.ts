'use client';
// Sub-sections inside each category. A sub-section is live (clickable, filters the shop) as soon as at least one
// product matches it; until then it shows as "Coming soon". Products match on their fit or on words in their name.
import { useEffect, useState } from 'react';
import { api, Product } from './api';

export type Sub = { name: string; slug: string; fits?: string[]; words?: string[] };
const sub = (name: string, m: { fits?: string[]; words?: string[] } = {}): Sub => ({ name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), ...m });

export const SUBSECTIONS: Record<string, Sub[]> = {
  't-shirts': [
    sub('Oversized T-Shirts', { fits: ['oversized'], words: ['oversized'] }), sub('Straight fit', { fits: ['regular', 'straight'] }),
    sub('Graphic', { words: ['graphic', 'print'] }), sub('Polo', { words: ['polo'] }), sub('Henley', { words: ['henley'] }),
    sub('Full sleeve', { words: ['full sleeve', 'long sleeve'] }), sub('Acid wash', { words: ['acid'] }),
  ],
  jeans: [
    sub('Slim fit', { fits: ['slim'] }), sub('Straight fit', { fits: ['straight', 'regular'] }), sub('Relaxed fit', { fits: ['relaxed'] }),
    sub('Distressed', { words: ['distressed', 'ripped'] }), sub('Baggy', { fits: ['baggy'], words: ['baggy'] }),
    sub('Bootcut', { words: ['bootcut'] }), sub('Cargo denim', { words: ['cargo'] }),
  ],
  hoodies: [
    sub('Pullover', { words: ['pullover'] }), sub('Zip-up', { words: ['zip-up', 'zip up', 'zip hoodie', 'zipper hoodie'] }),
    sub('Oversized', { fits: ['oversized'] }), sub('Sweatshirts', { words: ['sweatshirt'] }),
  ],
  jackets: [
    sub('Bomber', { words: ['bomber'] }), sub('Leather', { words: ['leather', 'biker'] }), sub('Denim', { words: ['denim jacket'] }),
    sub('Puffer', { words: ['puffer'] }), sub('Varsity', { words: ['varsity'] }), sub('Windcheater', { words: ['windcheater'] }),
    sub('Overshirt', { words: ['overshirt'] }),
  ],
};

export function matchesSub(p: Product, s: Sub) {
  const fit = (p.fit ?? '').toLowerCase();
  if (s.fits?.some((f) => fit === f)) return true;
  const name = p.name.toLowerCase();
  return !!s.words?.some((w) => name.includes(w));
}
export const slugFromHref = (href: string) => new URL(href, 'http://x').searchParams.get('category') ?? '';

// One shared fetch of the catalogue so menus know which sub-sections have products.
let catalogue: Promise<Product[]> | null = null;
export function useCatalogue() {
  const [items, setItems] = useState<Product[] | null>(null);
  useEffect(() => {
    catalogue ??= api('/products?limit=100').then((r) => r.items as Product[]).catch(() => { catalogue = null; return []; });
    catalogue.then(setItems);
  }, []);
  return items;
}
/** Count of products in a category's sub-section (0 = coming soon). */
export const subCount = (items: Product[] | null, category: string, s: Sub) =>
  (items ?? []).filter((p) => p.category?.slug === category && matchesSub(p, s)).length;
