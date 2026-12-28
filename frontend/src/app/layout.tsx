import type { Metadata, Viewport } from 'next';
import { Inter, Cormorant_Garamond } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/Toast';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { Analytics } from "@vercel/analytics/next";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { SpeedInsights } from '@vercel/speed-insights/next';
import { SITE } from '@/lib/site';

const DESCRIPTION = 'DUNK VIBES — premium heavyweight T-shirts and jeans, designed in India. Straight, baggy and bootcut fits, AI size finder and live 3D try-on. Free shipping above ₹999, 7-day returns, cash on delivery.';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans' });
const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600'], style: ['normal', 'italic'], variable: '--font-display' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'DUNK VIBES | Wear Your Vibe — Premium Tees & Jeans', template: '%s | DUNK VIBES' },
  description: DESCRIPTION,
  applicationName: 'DUNK VIBES',
  keywords: ['DUNK VIBES', 'streetwear India', 'oversized t-shirts', 'heavyweight tees', 'baggy jeans', 'straight fit jeans', 'buy t-shirts online India', 'virtual try-on'],
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: 'DUNK VIBES', url: '/', title: 'DUNK VIBES | Wear Your Vibe', description: DESCRIPTION, locale: 'en_IN', images: [{ url: '/editorial/hero.jpg', alt: 'DUNK VIBES' }] },
  twitter: { card: 'summary_large_image', title: 'DUNK VIBES | Wear Your Vibe', description: DESCRIPTION, images: ['/editorial/hero.jpg'] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large' } },
  // Search Console / Bing Webmaster verification codes, set in Vercel's environment settings when available.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } : undefined,
  },
};
// Who the shop is and its site search, for search engines.
const ORG_LD = JSON.stringify([
  { '@context': 'https://schema.org', '@type': 'Organization', name: 'DUNK VIBES', url: SITE, logo: `${SITE}/brand/logo-black.png` },
  { '@context': 'https://schema.org', '@type': 'WebSite', name: 'DUNK VIBES', url: SITE,
    potentialAction: { '@type': 'SearchAction', target: `${SITE}/shop?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
]);
// viewport-fit=cover lets the header paint behind the iPhone notch / Dynamic Island (safe-area insets become real);
// colorScheme 'light' stops Android/Samsung forced dark mode from inverting the black-and-white design.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', colorScheme: 'light', themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body><AuthProvider><ToastProvider><Header /><main className="min-h-[60vh]">{children}</main><Footer /></ToastProvider></AuthProvider><Analytics /><SpeedInsights /><GoogleAnalytics />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ORG_LD }} />
      </body>
    </html>
  );
}
