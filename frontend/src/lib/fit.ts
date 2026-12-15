// Size chart and fit advice. The chart holds BODY measurements in cm (not garment measurements): a size fits a body
// between its two numbers. Change the numbers here and both the size guide and the scan follow.
import type { Product } from './api';

export const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export type Size = (typeof SIZES)[number];
type Range = [number, number];
export const TEE_CHART: Record<Size, { chest: Range }> = {
  S: { chest: [86, 94] }, M: { chest: [94, 102] }, L: { chest: [102, 110] }, XL: { chest: [110, 118] }, XXL: { chest: [118, 126] },
};
export const JEANS_CHART: Record<Size, { waist: Range; hip: Range }> = {
  S: { waist: [71, 78], hip: [87, 94] }, M: { waist: [78, 85], hip: [94, 100] }, L: { waist: [85, 92], hip: [100, 106] },
  XL: { waist: [92, 100], hip: [106, 113] }, XXL: { waist: [100, 108], hip: [113, 120] },
};

export type Feel = 'fitted' | 'regular' | 'roomy';
export type Body = { chest: number; waist: number; hip: number };
export type FitProfile = Body & { height: number; weight?: number; feel: Feel; source: 'scan' | 'photos' | 'typed'; sure: boolean; at: number };

export type Pick = { size: Size | null; between?: Size; outside?: 'small' | 'large' };
/** Position on a chart: 0 = bottom of S, 1 = bottom of M ... 5 = top of XXL. */
function place(value: number, rows: Range[]) {
  if (value < rows[0][0]) return (value - rows[0][0]) / (rows[0][1] - rows[0][0]);
  for (let i = 0; i < rows.length; i++) if (value < rows[i][1]) return i + (value - rows[i][0]) / (rows[i][1] - rows[i][0]);
  const [a, b] = rows[rows.length - 1];
  return rows.length + (value - b) / (b - a);
}
function toPick(at: number, feel: Feel): Pick {
  if (at < -0.5) return { size: null, outside: 'small' };
  if (at > SIZES.length + 0.15) return { size: null, outside: 'large' };
  const i = Math.min(SIZES.length - 1, Math.max(0, Math.floor(at)));
  const frac = at - i;
  // Near the edge of a size either one works, so the shopper's preferred feel decides.
  if (frac > 0.8 && i < SIZES.length - 1) return feel === 'fitted' ? { size: SIZES[i], between: SIZES[i + 1] } : { size: SIZES[i + 1], between: SIZES[i] };
  if (frac < 0.2 && i > 0) return feel === 'fitted' ? { size: SIZES[i - 1], between: SIZES[i] } : { size: SIZES[i], between: SIZES[i - 1] };
  if (feel === 'roomy' && i < SIZES.length - 1 && frac > 0.5) return { size: SIZES[i + 1], between: SIZES[i] };
  return { size: SIZES[i] };
}
export const teeSize = (b: Body, feel: Feel) => toPick(place(b.chest, SIZES.map((s) => TEE_CHART[s].chest)), feel);
/** Straight jeans must clear both waist and hip. Baggy ones have room at the hip, so the waist decides. */
export function jeansSize(b: Body, feel: Feel, baggy: boolean) {
  const waist = place(b.waist, SIZES.map((s) => JEANS_CHART[s].waist));
  const hip = place(b.hip, SIZES.map((s) => JEANS_CHART[s].hip));
  return toPick(baggy ? Math.max(waist, hip - 1) : Math.max(waist, hip), feel === 'roomy' && baggy ? 'regular' : feel);
}

export type Advice = { product: Product; pick: Pick; reason: string; best: boolean; inStock: boolean };
const isJeans = (p: Product) => p.category.slug === 'jeans';
export const canAdvise = (p: Product) => p.category.slug === 't-shirts' || isJeans(p);
export function pickFor(p: Product, f: FitProfile): Pick {
  return isJeans(p) ? jeansSize(f, f.feel, /baggy/i.test(`${p.fit} ${p.name}`)) : teeSize(f, f.feel);
}
/** Which jeans cut suits the body and the feel they asked for. */
export function jeansStyle(f: FitProfile): { style: 'baggy' | 'straight'; why: string } {
  if (f.feel === 'roomy') return { style: 'baggy', why: 'You like a roomy feel, and this cut stays loose from hip to hem.' };
  const s = jeansSize(f, f.feel, false), b = jeansSize(f, f.feel, true);
  if (s.size !== b.size) return { style: 'baggy', why: 'Its extra room at the hip means you can choose by your waist, with no gap at the back.' };
  return { style: 'straight', why: 'A straight cut gives you enough room at the hip without extra volume.' };
}
export function advise(products: Product[], f: FitProfile): Advice[] {
  const jeans = jeansStyle(f);
  return products.filter(canAdvise).map((product) => {
    const pick = pickFor(product, f);
    const baggy = /baggy/i.test(`${product.fit} ${product.name}`);
    const best = !!pick.size && (!isJeans(product) || (jeans.style === 'baggy') === baggy);
    const inStock = product.variants.some((v) => v.size === pick.size && v.stock > 0);
    const reason = !pick.size ? `We don't have a size that fits your measurements in this style yet.`
      : isJeans(product) ? (best ? jeans.why : baggy ? 'Looser from hip to hem, if you want more room.' : 'A neater line through the leg, if you want less volume.')
      : 'Regular fit: sized to your chest, with normal ease through the body.';
    return { product, pick, reason, best, inStock };
  }).sort((a, b) => +b.best - +a.best || +b.inStock - +a.inStock);
}

// ---- measurements -------------------------------------------------------------------------------------------------
export const HEIGHT: Range = [140, 215];
export const WEIGHT: Range = [35, 200];
/** Typical adult measurements for a height and weight. Used to steady a scan, or on its own when there is no camera. */
export function typical(height: number, weight: number): Body {
  const bmi = weight / (height / 100) ** 2, k = height / 175;
  return { chest: (94 + 2.1 * (bmi - 22)) * k, waist: (81 + 2.8 * (bmi - 22)) * k, hip: (95 + 1.9 * (bmi - 22)) * k };
}
/** Body cross-section from its front width and side depth (ellipse perimeter, Ramanujan). */
export function girth(width: number, depth: number) {
  const a = width / 2, b = depth / 2, h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}
export const plausible = (b: Body) => b.chest > 65 && b.chest < 160 && b.waist > 52 && b.waist < 160 && b.hip > 70 && b.hip < 165;
const round = (b: Body): Body => ({ chest: Math.round(b.chest), waist: Math.round(b.waist), hip: Math.round(b.hip) });
export function buildProfile(base: { height: number; weight?: number; feel: Feel }, scan: Body | null, source: FitProfile['source']): FitProfile {
  const t = base.weight ? typical(base.height, base.weight) : null;
  if (!scan) return { ...base, ...round(t!), source, sure: false, at: Date.now() };
  if (!t) return { ...base, ...round(scan), source, sure: false, at: Date.now() };
  const keys = ['chest', 'waist', 'hip'] as const;
  const gap = Math.max(...keys.map((k) => Math.abs(scan[k] - t[k]) / t[k]));
  // Clothes and arms can only make a scan read too big, so the further it strays from height and weight the less it counts.
  const trust = gap < 0.1 ? 0.6 : Math.max(0.25, 0.6 - (gap - 0.1) * 2);
  const mix = (k: (typeof keys)[number]) => scan[k] * trust + t[k] * (1 - trust);
  return { ...base, ...round({ chest: mix('chest'), waist: mix('waist'), hip: mix('hip') }), source, sure: gap < 0.1, at: Date.now() };
}

// Saved on this device only: sizes and measurements, never pictures.
const KEY = 'dv_fit';
export function loadFit(): FitProfile | null {
  try { const f = JSON.parse(localStorage.getItem(KEY) || 'null'); return f && plausible(f) ? f : null; } catch { return null; }
}
export function saveFit(f: FitProfile) { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* storage blocked */ } }
export function clearFit() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
