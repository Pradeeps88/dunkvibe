// Garment pictures for the live try-on, from each product's own video: where the garment sits in its frame and its
// rows (widths by height), as made by scripts/build-tees.py and scripts/build-jeans.py.

type Span = [number, number] | null;

/** A shop photo of one tee colour: where it sits in its own picture, its rows, and where the print is. */
export type TeeRef = {
  x0: number; y0: number; w: number; h: number;
  tee: { top: number; arm: number; sleeveTop: number; sleeveHem: number; hem: number };
  print: [number, number] | null; printSize?: [number, number] | null; inside: [number, number, number];
  rows: [number, Span, Span, Span][];
};

let tees: Promise<Record<string, TeeRef>> | null = null;
export function loadTees(): Promise<Record<string, TeeRef>> {
  if (!tees) tees = fetch('/fit3d/tees.json').then((r) => { if (!r.ok) throw new Error('tees'); return r.json(); }).catch((e) => { tees = null; throw e; });
  return tees;
}

/** A jeans style's picture: where it sits in its frame, and its rows (whole span and each leg). */
export type JeansRef = {
  x0: number; y0: number; w: number; h: number;
  jeans: { top: number; crotch: number; hem: number };
  rows: [number, Span, Span, Span][];
};
/** Front and back views of one jeans style (its video shows both), and its denim colour. */
export type JeansSet = { front: JeansRef; back: JeansRef; denim: [number, number, number]; inside: [number, number, number] };

let jeansRefs: Promise<Record<string, JeansSet>> | null = null;
export function loadJeans(): Promise<Record<string, JeansSet>> {
  if (!jeansRefs) jeansRefs = fetch('/fit3d/jeans.json').then((r) => { if (!r.ok) throw new Error('jeans'); return r.json(); }).catch((e) => { jeansRefs = null; throw e; });
  return jeansRefs;
}

/**
 * Sides: the photo's edge has nothing to give side-on, so a strip of the same cloth fades in over it as the
 * cloth turns away (by the smooth normals, so there is no hard line). Returns the faces it covers, UVs and opacity.
 */
export function sideCover(p: Float32Array, faces: Uint16Array | Uint32Array, vn: Float32Array, tile = [12.5, 65], only?: (i: number) => boolean) {
  const n = p.length / 3, uv = new Float32Array(n * 2), alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = p[i * 3 + 2] / tile[0]; uv[i * 2 + 1] = p[i * 3 + 1] / tile[1];
    const x = Math.abs(vn[i * 3]) / (Math.hypot(vn[i * 3], vn[i * 3 + 2]) || 1), t = Math.max(0, Math.min(1, (x - 0.72) / 0.22));
    alpha[i] = only && !only(i) ? 0 : t * t * (3 - 2 * t);
  }
  const keep: number[] = [];
  for (let f = 0; f < faces.length; f += 3) if (alpha[faces[f]] + alpha[faces[f + 1]] + alpha[faces[f + 2]] > 0) keep.push(faces[f], faces[f + 1], faces[f + 2]);
  return { uv, alpha, faces: (n > 65535 ? Uint32Array : Uint16Array).from(keep) };
}
