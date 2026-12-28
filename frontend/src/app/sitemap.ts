import type { MetadataRoute } from 'next';
import { SERVER_API, SITE } from '@/lib/site';

export const revalidate = 3600; // re-read the catalogue hourly

type Item = { slug: string; updatedAt?: string };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE}/shop`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE}/shop?category=t-shirts`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE}/shop?category=jeans`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE}/fit`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${SITE}/try-on`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
  ];
  try {
    const r = await fetch(`${SERVER_API}/products?limit=100`, { next: { revalidate } });
    if (!r.ok) return pages;
    const { items } = (await r.json()) as { items: Item[] };
    return [...pages, ...items.map((p) => ({ url: `${SITE}/product/${p.slug}`, lastModified: p.updatedAt ? new Date(p.updatedAt) : now, changeFrequency: 'weekly' as const, priority: 0.7 }))];
  } catch {
    return pages; // API unreachable at build: still publish the main pages
  }
}
