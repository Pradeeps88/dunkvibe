// Runs after `ng build`. The site is a single-page app, so search engines and link previews (WhatsApp, Facebook, X) would
// otherwise see one generic <head> for every address. This writes, into the static build:
//  - the shared <head> tags: description, link preview, verification codes, analytics, organisation data
//  - a copy of index.html per public page and per product, each with its own title, description, canonical link,
//    preview image and (products) price and stock data, so they are in the HTML before any script runs
//  - sitemap.xml and robots.txt
// The page body is still drawn by the app in the browser. Catalogue data is read from the API at build time; if the
// API can't be reached, the product pages and their sitemap entries are skipped and everything else is still written.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath keeps the path valid on Windows too (URL.pathname gives /C:/... with %20 for spaces).
const OUT = fileURLToPath(new URL('../dist/web/browser/', import.meta.url));
const SITE = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.dunkvibes.com').replace(/\/$/, '');
const API = (process.env.DV_API_URL || process.env.NEXT_PUBLIC_API_URL || (process.env.VERCEL ? 'https://dunkvibe-api.vercel.app/api' : 'http://localhost:4101/api')).replace(/\/$/, '');
const GA = process.env.GA_ID || process.env.NEXT_PUBLIC_GA_ID || 'G-5Q9DVTCM9Q'; // public ID, as on the previous site
const GOOGLE = process.env.GOOGLE_SITE_VERIFICATION, BING = process.env.BING_SITE_VERIFICATION;
const onVercel = !!process.env.VERCEL;

const DESCRIPTION = 'DUNK VIBES — premium heavyweight T-shirts and jeans, designed in India. Straight, baggy and bootcut fits, AI size finder and live 3D try-on. Free shipping above ₹999, 7-day returns, cash on delivery.';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const abs = (u) => (!u ? `${SITE}/editorial/hero.jpg` : /^https?:/.test(u) ? u : u.startsWith('/uploads/') ? `${API.replace(/\/api$/, '')}${u}` : `${SITE}${u}`);

const shell = readFileSync(join(OUT, 'index.html'), 'utf8');

// Tags every page gets once.
const shared = [
  GOOGLE && `<meta name="google-site-verification" content="${esc(GOOGLE)}">`,
  BING && `<meta name="msvalidate.01" content="${esc(BING)}">`,
  `<meta property="og:site_name" content="DUNK VIBES"><meta property="og:locale" content="en_IN"><meta property="og:type" content="website">`,
  `<meta name="twitter:card" content="summary_large_image">`,
  ld([
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'DUNK VIBES', url: SITE, logo: `${SITE}/brand/logo-black.png` },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'DUNK VIBES', url: SITE, potentialAction: { '@type': 'SearchAction', target: `${SITE}/shop?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
  ]),
  // Google Analytics 4: page changes inside the app are counted by GA4's enhanced measurement (browser history events)
  /^G-[A-Z0-9]+$/.test(GA) && `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA}');</script>`,
  // Vercel Web Analytics and Speed Insights (served by Vercel itself once switched on in the project settings)
  onVercel && `<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments)};</script><script defer src="/_vercel/insights/script.js"></script><script defer src="/_vercel/speed-insights/script.js"></script>`,
].filter(Boolean).join('\n  ');

function page({ path, title, description = DESCRIPTION, image, extra = '', canonical = true }) {
  const url = `${SITE}${path}`;
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    canonical && `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(abs(image))}">`,
    `<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(abs(image))}">`,
    shared, extra,
  ].filter(Boolean).join('\n  ');
  return shell
    .replace(/<title>[\s\S]*?<\/title>\s*/, '')
    .replace(/<meta name="description"[^>]*>\s*/, '')
    .replace('</head>', `  ${head}\n</head>`);
}
function write(file, html) { const f = join(OUT, file); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); }

const PAGES = [
  { path: '/', file: 'index.html', title: 'DUNK VIBES | Wear Your Vibe' },
  { path: '/shop', file: 'shop.html', title: 'Shop T-shirts and Jeans · DUNK VIBES', description: 'Shop DUNK VIBES premium heavyweight tees and jeans — straight, baggy and bootcut fits. Free shipping above ₹999, 7-day returns, cash on delivery.' },
  { path: '/try-on', file: 'try-on.html', title: 'Fitting room · DUNK VIBES', description: 'Try DUNK VIBES tees on with your camera, live and in 3D. Everything runs on your device; nothing is uploaded.' },
  { path: '/fit', file: 'fit.html', title: 'Find my size · DUNK VIBES', description: 'Scan yourself with your camera and see which DUNK VIBES size and cut fits you. Nothing is uploaded.' },
  { path: '/privacy', file: 'privacy.html', title: 'Privacy · DUNK VIBES', description: 'How DUNK VIBES handles your data, your camera and your orders.' },
];
for (const p of PAGES) write(p.file, page(p));
// Fallback for every other address: private areas (kept out of search by robots.txt) and products added since the last build.
write('app.html', page({ path: '/', title: 'DUNK VIBES | Wear Your Vibe', canonical: false }));

let products = [];
try {
  const r = await fetch(`${API}/products?limit=100`, { signal: AbortSignal.timeout(15000) });
  if (r.ok) products = (await r.json()).items ?? [];
  else console.warn(`seo: catalogue request failed (${r.status}); product pages skipped`);
} catch (e) { console.warn(`seo: API unreachable (${e.message}); product pages skipped`); }

for (const p of products) {
  const description = `${p.description ?? ''}`.slice(0, 155) || `${p.name} by DUNK VIBES.`;
  const data = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, image: abs(p.imageUrl),
    sku: p.variants?.[0]?.sku, brand: { '@type': 'Brand', name: 'DUNK VIBES' }, category: p.category?.name, color: p.color,
    offers: { '@type': 'Offer', url: `${SITE}/product/${p.slug}`, priceCurrency: 'INR', price: p.price, itemCondition: 'https://schema.org/NewCondition',
      availability: p.variants?.some((v) => v.stock > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
  };
  write(`product/${p.slug}.html`, page({ path: `/product/${p.slug}`, title: `${p.name} — ₹${Number(p.price).toLocaleString('en-IN')} · DUNK VIBES`, description, image: p.imageUrl, extra: ld(data) }));
}

const today = new Date().toISOString();
const urls = [
  ['/', 'daily', 1], ['/shop', 'daily', 0.9], ['/shop?category=t-shirts', 'weekly', 0.8], ['/shop?category=jeans', 'weekly', 0.8],
  ['/fit', 'monthly', 0.6], ['/try-on', 'monthly', 0.6],
  ...products.map((p) => [`/product/${p.slug}`, 'weekly', 0.7, p.updatedAt]),
];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, f, pr, at]) =>
  `  <url><loc>${esc(SITE + u)}</loc><lastmod>${at ?? today}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-Agent: *\nAllow: /\n${['/admin', '/account', '/cart', '/checkout', '/login', '/register', '/forgot-password'].map((d) => `Disallow: ${d}`).join('\n')}\n\nHost: ${SITE}\nSitemap: ${SITE}/sitemap.xml\n`);

console.log(`seo: ${PAGES.length} pages, ${products.length} products, sitemap with ${urls.length} addresses (site ${SITE}, API ${API})`);
