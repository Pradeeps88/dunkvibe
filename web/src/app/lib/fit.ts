// Size chart and fit advice. The chart holds BODY measurements in cm (not garment measurements): a size fits a body
// between its two numbers. Change the numbers here and both the size guide and the scan follow.
import type { Product } from './api';
import { trusted, type Front, type Side, type Trusted } from './bodyscan';
export type Girths = { chest?: number; waist?: number; hip?: number };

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
export type FitProfile = Body & { height: number; weight: number; feel: Feel; shape: Shape; source: 'scan' | 'photos' | 'typed'; sure: boolean; err: number; at: number; build?: Trusted };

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
export type Shape = 'men' | 'women' | '';

// Fitted on the ANSUR II survey (6,068 adults measured by hand), with the scan's own reading errors simulated so the
// formulas lean on height and weight exactly as much as a camera reading deserves. Rows give chest, waist and hip girth.
// Inputs: 1, height, weight, sqrt(weight/height)*100, then (scan) waist width, hip width, chest depth, waist depth,
// hip depth in cm, then (full turn only) chest, waist and hip girth, then (when known) 1 for women.
const MODEL: Record<string, number[][]> = {"hw": [[-2.17609, 0.0547, 0.13296, 1.23952], [23.82469, -0.22214, 0.28336, 1.22681], [31.12227, -0.11956, -0.10921, 1.48793]], "hw+sex": [[24.96404, -0.06441, 0.15978, 1.12909, -3.28767], [13.25793, -0.17577, 0.27292, 1.26981, 1.28002], [-42.59751, 0.20398, -0.18205, 1.7879, 8.93019]], "scan": [[-3.97478, 0.10879, 0.06668, 0.99144, 0.39393, -0.48839, 1.0035, 0.15238, -0.39589], [11.42707, -0.07452, 0.10463, 0.28344, 1.03712, 0.03757, 0.11878, 1.2206, -0.00075], [18.29225, -0.07291, -0.00083, 0.60653, 0.00165, 1.18835, 0.07936, -0.18987, 0.6778]], "scan+sex": [[29.65831, -0.03982, 0.14074, 0.56653, 0.31124, -0.14066, 1.21454, 0.09454, -0.2694, -4.63987], [5.81562, -0.04973, 0.09227, 0.35433, 1.05092, -0.02045, 0.08357, 1.23026, -0.02186, 0.77413], [-24.38879, 0.11569, -0.09481, 1.14575, 0.10658, 0.74708, -0.18845, -0.11646, 0.51728, 5.88808]], "all": [[-0.73678, 0.07916, 0.05499, 0.8957, 0.27781, -0.32651, 0.83377, 0.02825, -0.25141, 0.15526, 0.05165, -0.09484], [5.32888, -0.05066, 0.05287, 0.31567, 0.71743, 0.03151, 0.06495, 0.88944, -0.04307, -0.0029, 0.27959, -0.01065], [13.86896, -0.05166, -0.00522, 0.56056, 0.00183, 0.87026, 0.0895, -0.12879, 0.46126, -0.05436, 0.00682, 0.23229]], "all+sex": [[22.16577, -0.02398, 0.09857, 0.59648, 0.21651, -0.12275, 1.02227, 0.00239, -0.20571, 0.13191, 0.05116, -0.04596, -3.62376], [-0.25098, -0.02553, 0.04225, 0.38857, 0.73236, -0.01813, 0.01903, 0.89574, -0.0542, 0.00279, 0.27971, -0.02256, 0.88287], [-18.05869, 0.09213, -0.06598, 0.9777, 0.08728, 0.58621, -0.17328, -0.09275, 0.39756, -0.02181, 0.00751, 0.16416, 5.05176]]};
/** Girths typical for a height, weight and body type, and how much people vary around them. */
const GEXPECT = [[5.25159, -0.02155, 0.04174, 1.45015, -3.10022], [3.59005, -0.16468, 0.21522, 1.45229, 1.38221], [-36.93816, 0.18319, -0.14831, 1.7172, 8.89932]], GEXPECT_SD = [3.553, 4.52, 2.694];
const EXPECT = [[-5.82786, -0.00302, 0.02376, 0.53168, 0.5224], [-15.75826, 0.09855, -0.07865, 0.57169, 3.67523], [-13.1516, 0.01531, -0.0496, 0.57656, 1.69896], [8.64067, -0.09736, 0.11306, 0.32453, -0.0043], [-2.02443, -0.02205, 0.02281, 0.41033, 0.98689]], EXPECT_SD = [1.66, 1.355, 1.329, 1.661, 1.112];
/** How close 4 in 5 people land, in cm, for each way of measuring. */
export const ERR80: Record<string, Record<'chest' | 'waist' | 'hip', { m: number; f: number }>> = {"hw": {"chest": {"m": 4.6, "f": 5.8}, "waist": {"m": 5.9, "f": 6.4}, "hip": {"m": 5.6, "f": 5.5}}, "hw+sex": {"chest": {"m": 4.2, "f": 5.6}, "waist": {"m": 5.8, "f": 6.3}, "hip": {"m": 3.5, "f": 4.1}}, "scan": {"chest": {"m": 4.1, "f": 4.2}, "waist": {"m": 3.4, "f": 3.4}, "hip": {"m": 3.5, "f": 3.4}}, "scan+sex": {"chest": {"m": 3.7, "f": 3.9}, "waist": {"m": 3.4, "f": 3.4}, "hip": {"m": 2.8, "f": 3.0}}, "turn": {"chest": {"m": 4.0, "f": 4.8}, "waist": {"m": 3.9, "f": 3.7}, "hip": {"m": 3.8, "f": 4.0}}, "turn+sex": {"chest": {"m": 3.9, "f": 4.7}, "waist": {"m": 3.9, "f": 3.7}, "hip": {"m": 3.0, "f": 3.4}}, "all": {"chest": {"m": 3.7, "f": 4.0}, "waist": {"m": 3.1, "f": 2.9}, "hip": {"m": 3.0, "f": 3.1}}, "all+sex": {"chest": {"m": 3.5, "f": 3.7}, "waist": {"m": 3.0, "f": 2.9}, "hip": {"m": 2.5, "f": 2.7}}};

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
const women = (s: Shape) => (s === 'women' ? 1 : s === 'men' ? 0 : 0.5);
const baseRow = (h: number, w: number) => [1, h, w, Math.sqrt(w / h) * 100];
/** Typical measurements for a height and weight (and body type, when given). */
export function typical(height: number, weight: number, shape: Shape = ''): Body {
  const x = shape ? [...baseRow(height, weight), women(shape)] : baseRow(height, weight), M = MODEL[shape ? 'hw+sex' : 'hw'];
  return { chest: dot(M[0], x), waist: dot(M[1], x), hip: dot(M[2], x) };
}
export const plausible = (b: Body) => b.chest > 65 && b.chest < 160 && b.waist > 52 && b.waist < 160 && b.hip > 70 && b.hip < 165;
const round = (b: Body): Body => ({ chest: Math.round(b.chest), waist: Math.round(b.waist), hip: Math.round(b.hip) });
/** Sizes as shares of height. A full turn also gives girths; a reading it couldn't take is left out. */
export type Scan = { front: Partial<Front>; side: Partial<Side>; girth?: Girths; build?: Trusted };

/**
 * Turns a scan into chest, waist and hip girths. A reading far from what's normal for the person's height and weight is
 * pulled back to the edge of normal (loose clothes and stray arms only ever make a reading too big), and the result
 * counts as sure only when every reading was within normal range.
 */
export function buildProfile(base: { height: number; weight: number; feel: Feel; shape: Shape }, scan: Scan | null, source: FitProfile['source']): FitProfile {
  const { height: h, weight: w, shape } = base;
  if (!scan) return { ...base, ...round(typical(h, w, shape)), source, sure: false, err: err('hw', shape), at: Date.now() };
  const ex = [...baseRow(h, w), women(shape)], wide = shape ? 1 : 1.3;
  let odd = 0;
  // Each reading is compared with what's typical for this height and weight; a missing one is replaced by the typical value.
  const steady = (v: number | undefined, mid: number, sd: number) => {
    if (!v) return mid;
    const z = (v - mid) / (sd * wide);
    if (Math.abs(z) > 3) odd++;
    return mid + Math.max(-3, Math.min(3, z)) * sd * wide;
  };
  const read = [scan.front.waistW, scan.front.hipW, scan.side.chestD, scan.side.waistD, scan.side.hipD];
  const f = read.map((v, i) => steady(v && v * h, dot(EXPECT[i], ex), EXPECT_SD[i]));
  const turn = scan.girth && (['chest', 'waist', 'hip'] as const).map((k, i) => steady(scan.girth![k] && scan.girth![k]! * h, dot(GEXPECT[i], ex), GEXPECT_SD[i]));
  const key = (turn ? 'all' : 'scan') + (shape ? '+sex' : '');
  const x = [...baseRow(h, w), ...f, ...(turn ?? []), ...(shape ? [women(shape)] : [])], M = MODEL[key];
  // Shoulder width and leg length shape the 3D figure only; sizes come from the girths above.
  const build = scan.build ?? (scan.front.shoulder || scan.front.leg ? trusted({ shoulder: scan.front.shoulder, leg: scan.front.leg }, 'front') : undefined);
  return { ...base, ...round({ chest: dot(M[0], x), waist: dot(M[1], x), hip: dot(M[2], x) }), source, sure: odd === 0, err: err(key, shape), at: Date.now(), build };
}
const err = (key: string, shape: Shape) => {
  const e = ERR80[key] ?? ERR80[key.replace('+sex', '')], pick = (k: 'chest' | 'waist' | 'hip') => (shape === 'women' ? e[k].f : shape === 'men' ? e[k].m : Math.max(e[k].m, e[k].f));
  return Math.round(Math.max(pick('chest'), pick('waist'), pick('hip')));
};

// Saved on this device only: sizes and measurements, never pictures.
const KEY = 'dv_fit', LOOK = 'dv_look';
/** Measurements and the 3D look are kept on this device for 30 days, then forgotten. */
export const KEEP_DAYS = 30;
const fresh = (at?: number) => !!at && Date.now() - at < KEEP_DAYS * 864e5;
export function loadFit(): FitProfile | null {
  try { const f = JSON.parse(localStorage.getItem(KEY) || 'null'); return f && plausible(f) && f.weight && f.err && fresh(f.at) ? { shape: '', ...f } : null; } catch { return null; }
}
export function saveFit(f: FitProfile) { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* storage blocked */ } }
export function clearFit() { try { localStorage.removeItem(KEY); localStorage.removeItem(LOOK); } catch { /* storage blocked */ } }
/** The outfit last tried on in 3D. Rebuilt from the saved measurements; no picture of the person is ever kept. */
export function loadLook<T>(): T | null { try { const l = JSON.parse(localStorage.getItem(LOOK) || 'null'); return l && fresh(l.at) ? l.look : null; } catch { return null; } }
export function saveLook<T>(look: T) { try { localStorage.setItem(LOOK, JSON.stringify({ look, at: Date.now() })); } catch { /* storage blocked */ } }

/** Removes what the retired try-on kept on this device: the saved face and the scan's pictures and results. */
export function forgetOldTryOn() {
  try { localStorage.removeItem('dv_face'); } catch { /* storage off */ }
  try { if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase('dv_tryon'); } catch { /* storage off */ }
}
