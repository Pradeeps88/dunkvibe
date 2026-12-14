/**
 * Smart product search: matches every word of the query against a product's name, category,
 * colour, fabric, fit and description. It understands synonyms (tee = t-shirt, pants = joggers),
 * plurals and small typos, and scores products so the best matches come first.
 *
 * The catalogue is small, so this runs in memory. It behaves the same on SQLite (dev) and
 * PostgreSQL (production), unlike a database `contains`, which is case-sensitive on PostgreSQL.
 */

/** Words that mean the same thing for shoppers; each group is mapped to its first word. */
const SYNONYMS: string[][] = [
  ['tshirt', 'tee', 'tees', 'tshirts', 'top', 'tops'],
  ['hoodie', 'hoody', 'hood', 'hooded', 'sweatshirt', 'sweat', 'pullover', 'hoodies'],
  ['jeans', 'jean', 'denim', 'denims', 'pant', 'pants', 'trouser', 'trousers', 'bottom', 'bottoms'],
  ['jacket', 'jackets', 'bomber', 'biker', 'coat', 'coats', 'outerwear'],
  ['jogger', 'joggers', 'trackpant', 'trackpants', 'track', 'cargo', 'cargos'],
  ['shirt', 'shirts', 'formal', 'buttondown'],
  ['grey', 'gray', 'ash', 'charcoal'],
  ['black', 'jet'],
  ['white', 'offwhite', 'ivory'],
  ['navy', 'blue', 'indigo'],
  ['olive', 'green', 'khaki', 'army'],
  ['rust', 'brown', 'orange', 'tan', 'copper'],
  ['cotton', 'combed', 'gsm', 'heavyweight'],
];
const CANON = new Map<string, string>();
SYNONYMS.forEach((g) => g.forEach((w) => CANON.set(w, g[0])));

const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/t[\s-]?shirts?/g, 'tshirt') // "t-shirt", "t shirt", "tshirts" → tshirt
    .replace(/[^a-z0-9]+/g, ' ').trim();

/** Light stemming: hoodies → hoodie, shirts → shirt, boxes → box. */
const stem = (w: string) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ies') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const canon = (w: string) => CANON.get(w) ?? CANON.get(stem(w)) ?? stem(w);
const words = (s: string) => norm(s).split(' ').filter(Boolean).map(canon);

/** Edit distance, capped: only used to allow one or two typos. */
function within(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** How well one query word matches one field word: exact 1, prefix 0.7, typo 0.5, none 0. */
const KNOWN = new Set(SYNONYMS.map((g) => g[0]));
function wordScore(q: string, w: string) {
  if (q === w) return 1;
  // Two different known words (e.g. "shirt" and "tshirt") are different things, not a typo or prefix.
  if (KNOWN.has(q) && KNOWN.has(w)) return 0;
  if (q.length >= 3 && w.startsWith(q)) return 0.7;
  if (q.length >= 4 && w.length >= 4 && within(q, w, q.length >= 7 ? 2 : 1)) return 0.5;
  return 0;
}

export interface Searchable {
  name: string; description: string; fabric?: string | null; fit?: string | null;
  category?: { name: string } | null;
}

/** Field weights: a hit in the name matters most, the description least. */
const FIELDS: [keyof Searchable | 'category', number][] = [['name', 5], ['category', 4], ['fabric', 2], ['fit', 2], ['description', 1]];

/** Score a product for a query. 0 means "not a match". Every query word must match somewhere. */
export function scoreProduct(p: Searchable, query: string): number {
  const qWords = words(query);
  if (!qWords.length) return 0;
  const fieldWords = FIELDS.map(([f, weight]) => {
    const raw = f === 'category' ? p.category?.name ?? '' : String(p[f] ?? '');
    return { weight, list: words(raw) };
  });
  let total = 0;
  for (const q of qWords) {
    let best = 0;
    for (const { weight, list } of fieldWords) for (const w of list) best = Math.max(best, wordScore(q, w) * weight);
    if (best === 0) return 0; // all words must match (e.g. "black hoodie" excludes white hoodies)
    total += best;
  }
  // Bonus when the whole query appears in the name as typed.
  if (norm(p.name).includes(norm(query))) total += 3;
  return total;
}
