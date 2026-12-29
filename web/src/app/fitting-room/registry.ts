// Which catalogue products have a 3D garment, and where its asset and rig data are. Read from
// public/garments/manifest.json, which scripts/build-garments.mjs writes from the live catalogue: a product appears
// here only if the API listed it and its cut has a garment model. Nothing is guessed from names or paths.
import type { Product } from '@/lib/api';

export type Vec3 = [number, number, number];
export type Measure = { chest: number; length: number; shoulder: number; sleeve: number }; // centimetres
export type CutInfo = {
  label: string; template: string; baseSize: string; measurementSource: string;
  measurements: Record<string, Measure>;
  rig: { bones: string[]; bind: { shoulderL: Vec3; shoulderR: Vec3; hipL: Vec3; hipR: Vec3; armDirL: Vec3; armDirR: Vec3 } };
  deformation: { morphs: Record<string, string>; sway: { stiffness: number; damping: number } };
};
export type GarmentEntry = {
  productId: string; slug: string; name: string; cut: string; colour: string; glb: string; sizes: string[];
  print: { artwork: string } | null;
};
export type Manifest = { generated: string; cuts: Record<string, CutInfo>; products: Record<string, GarmentEntry>; unsupported: Record<string, string> };

let manifest: Promise<Manifest> | null = null;
export function loadManifest(): Promise<Manifest> {
  manifest ??= fetch('/garments/manifest.json').then((r) => { if (!r.ok) throw new Error('manifest'); return r.json() as Promise<Manifest>; })
    .catch((e) => { manifest = null; throw e; });
  return manifest;
}

export type Resolved =
  | { ok: true; entry: GarmentEntry; cut: CutInfo }
  | { ok: false; reason: string; needed: string };

/** The garment for a product, or why there is none and which asset would be needed. */
export function resolveGarment(m: Manifest, p: Product): Resolved {
  const entry = m.products[p.slug];
  if (entry && entry.productId !== p.id) {
    // the manifest was built from another database (e.g. local seed vs live): same slug, different id
    console.warn(`[fitting room] ${p.slug}: manifest id ${entry.productId} differs from catalogue id ${p.id}; matched by slug`);
  }
  if (entry && m.cuts[entry.cut]) return { ok: true, entry, cut: m.cuts[entry.cut] };
  const why = m.unsupported[p.slug];
  return {
    ok: false,
    reason: why ? `This product’s ${why}.` : p.category?.slug === 't-shirts' ? 'This tee has no 3D garment built yet.' : `${p.category?.name ?? 'This product'} can’t be tried on in 3D yet.`,
    needed: `public/garments/${p.slug}.glb (run scripts/build-garments.mjs once the product is live${p.category?.slug === 't-shirts' ? '' : ', after a garment model for this category is added'})`,
  };
}

/** Other colours of the same style that also have a garment (same name before the colour, same cut). */
export function colourSiblings(m: Manifest, p: Product, all: Product[]): Product[] {
  const base = (n: string) => n.split(/\s+[—–-]\s+/)[0].trim().toLowerCase();
  const cut = m.products[p.slug]?.cut;
  return all.filter((q) => q.isActive !== false && m.products[q.slug] && m.products[q.slug].cut === cut && base(q.name) === base(p.name));
}
