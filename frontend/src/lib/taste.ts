// Shopper taste profile, kept on this device only (localStorage). It learns from searches, product views,
// category visits and bag adds, then ranks products for the "Picked for you" rows. Prices are never changed:
// the profile only decides which products are shown first.
import { Product } from './api';

type Taste = {
  cats: Record<string, number>;   // category slug -> weight
  colors: Record<string, number>; // hex colour -> weight
  words: Record<string, number>;  // search / product words -> weight
  prices: number[];               // prices of products looked at (most recent last)
  seen: string[];                 // product ids viewed, most recent last
  updated: number;
};
const KEY = 'dv_taste';
const empty = (): Taste => ({ cats: {}, colors: {}, words: {}, prices: [], seen: [], updated: 0 });
const STOP = new Set(['the', 'and', 'for', 'with', 'tee', 'dv', 'a', 'in', 'of', 'men', 'mens']);

function load(): Taste {
  if (typeof window === 'undefined') return empty();
  try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return empty(); }
}
function save(t: Taste) {
  // Old signals fade so the profile follows changing taste.
  const fade = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v * 0.97] as const).filter(([, v]) => v > 0.05).slice(-60));
  t.cats = fade(t.cats); t.colors = fade(t.colors); t.words = fade(t.words);
  t.prices = t.prices.slice(-30); t.seen = t.seen.slice(-40); t.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage full or blocked */ }
}
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w));
const bump = (m: Record<string, number>, k: string | undefined, by: number) => { if (k) m[k] = (m[k] ?? 0) + by; };

export const taste = {
  search(q: string) { const t = load(); words(q).forEach((w) => bump(t.words, w, 3)); save(t); },
  category(slug: string) { if (!slug) return; const t = load(); bump(t.cats, slug, 1); save(t); },
  view(p: Product) {
    const t = load();
    bump(t.cats, p.category?.slug, 2); bump(t.colors, p.color?.toLowerCase(), 1.5);
    words(p.name).forEach((w) => bump(t.words, w, 0.5));
    t.prices.push(p.price); t.seen = [...t.seen.filter((x) => x !== p.id), p.id];
    save(t);
  },
  addToBag(p: Product) {
    const t = load();
    bump(t.cats, p.category?.slug, 4); bump(t.colors, p.color?.toLowerCase(), 3); t.prices.push(p.price, p.price);
    save(t);
  },
  hasSignal() { const t = load(); return t.updated > 0 && (Object.keys(t.cats).length > 0 || Object.keys(t.words).length > 0); },
  recentlyViewed(all: Product[]) { const t = load(); const by = new Map(all.map((p) => [p.id, p])); return [...t.seen].reverse().map((id) => by.get(id)).filter(Boolean) as Product[]; },
};

const hex = (c: string) => { const n = parseInt(c.replace('#', ''), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const colorNear = (a: string, b: string) => { try { const [x, y] = [hex(a), hex(b)]; return Math.max(0, 1 - Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 200); } catch { return 0; } };
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/** Rank products for this shopper. `newest` is the list in newest-first order; newer items get a small lift. */
export function rankForShopper(products: Product[], opts: { freshness?: number } = {}) {
  const t = load();
  const catMax = Math.max(1, ...Object.values(t.cats));
  const colMax = Math.max(1, ...Object.values(t.colors));
  const wordMax = Math.max(1, ...Object.values(t.words));
  const centre = median(t.prices);
  const seen = new Set(t.seen.slice(-6)); // just-viewed items are shown in their own row, not here
  return products
    .map((p, i) => {
      const cat = (t.cats[p.category?.slug] ?? 0) / catMax;
      const col = Object.entries(t.colors).reduce((best, [c, w]) => Math.max(best, colorNear(c, p.color) * (w / colMax)), 0);
      const text = words(`${p.name} ${p.description} ${p.category?.name} ${p.fabric ?? ''} ${p.fit ?? ''}`);
      const word = Math.min(1, text.reduce((s, w) => s + (t.words[w] ?? 0), 0) / wordMax);
      // Price comfort: products near the price this shopper usually looks at score higher.
      const price = centre ? Math.exp(-(((p.price - centre) / Math.max(400, centre * 0.45)) ** 2)) : 0.5;
      const fresh = 1 - i / Math.max(1, products.length);
      const score = cat * 3 + word * 2.5 + col * 1.2 + price * 1.5 + fresh * (opts.freshness ?? 0.5) - (seen.has(p.id) ? 1.5 : 0);
      return { p, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p);
}
