// Which shop products can be tried on in AR, and how they map to their 3D assets. A tee is AR-ready when the
// shop's own photos of that colour have been turned into garment textures (public/fit3d/tee-<colour>*.jpg,
// listed in tees.json by scripts/build-tees.py). Nothing here invents a product or a file: both come from the shop.
import type { Product } from '@/lib/api';
import type { TeeRef } from '@/lib/ghost';

/** The colour key a tee's assets are filed under: the last word of its slug (dv-essential-tee-black → black). */
export const teeKey = (p: Product) => p.slug.split('-').pop() ?? '';

export const isTee = (p: Product) => p.category?.slug === 't-shirts';

/** Products that have a 3D garment, in shop order. */
export function arProducts(products: Product[], tees: Record<string, TeeRef>): Product[] {
  return products.filter((p) => p.isActive !== false && isTee(p) && !!tees[teeKey(p)]);
}

/** The asset paths for a product's garment (front, clean back, side knit) and the shared print artwork. */
export function teeAssets(p: Product) {
  const c = teeKey(p);
  return { front: `/fit3d/tee-${c}.jpg`, back: `/fit3d/tee-${c}-back.jpg`, side: `/fit3d/tee-${c}-side.jpg`, print: '/fit3d/tee-print.png' };
}

/** Jeans that have a 3D garment: their own video frames turned into textures (jeans.json, by scripts/build-jeans.py). */
export function arJeans(products: Product[], jeans: Record<string, unknown>): Product[] {
  return products.filter((p) => p.isActive !== false && !!jeans[p.slug]);
}

/** Baggy or straight: the shop's own fit label, else the slug. */
export const jeansCut = (p: Product): 'baggy' | 'straight' => (/baggy/i.test(`${p.fit ?? ''} ${p.slug}`) ? 'baggy' : 'straight');

export function jeansAssets(p: Product) {
  return { front: `/fit3d/jeans-${p.slug}.jpg`, back: `/fit3d/jeans-${p.slug}-back.jpg`, side: `/fit3d/jeans-${p.slug}-side.jpg` };
}
