import type { Metadata } from 'next';
import { SERVER_API, SITE } from '@/lib/site';

type P = { name: string; slug: string; description: string; price: number; mrp: number; imageUrl?: string | null; color: string; category: { name: string }; variants: { sku: string; stock: number }[] };

async function product(slug: string): Promise<P | null> {
  try {
    const r = await fetch(`${SERVER_API}/products/${encodeURIComponent(slug)}`, { next: { revalidate: 600 } });
    return r.ok ? r.json() : null;
  } catch { return null; }
}
const abs = (u?: string | null) => (!u ? undefined : /^https?:/.test(u) ? u : u.startsWith('/uploads/') ? `${SERVER_API.replace(/\/api$/, '')}${u}` : `${SITE}${u}`);

// Server-rendered title, description and link preview for each product (the page itself is interactive).
export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const p = await product(params.slug);
  if (!p) return { title: 'Product' };
  const description = `${p.description}`.slice(0, 155) || `${p.name} by DUNK VIBES.`;
  const image = abs(p.imageUrl);
  return {
    title: `${p.name} — ₹${p.price.toLocaleString('en-IN')}`,
    description,
    alternates: { canonical: `/product/${p.slug}` },
    openGraph: { type: 'website', title: p.name, description, url: `/product/${p.slug}`, images: image ? [{ url: image, alt: p.name }] : undefined },
    twitter: { card: 'summary_large_image', title: p.name, description, images: image ? [image] : undefined },
  };
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: { slug: string } }) {
  const p = await product(params.slug);
  // Structured product data so search engines can show price and stock. Only real catalogue values; no ratings.
  const ld = p && {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, image: abs(p.imageUrl),
    sku: p.variants[0]?.sku, brand: { '@type': 'Brand', name: 'DUNK VIBES' }, category: p.category.name, color: p.color,
    offers: { '@type': 'Offer', url: `${SITE}/product/${p.slug}`, priceCurrency: 'INR', price: p.price, itemCondition: 'https://schema.org/NewCondition',
      availability: p.variants.some((v) => v.stock > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
  };
  return <>{ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />}{children}</>;
}
