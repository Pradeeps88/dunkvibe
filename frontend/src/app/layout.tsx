import type { Metadata, Viewport } from 'next';
import { Inter, Cormorant_Garamond } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/Toast';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { Analytics } from "@vercel/analytics/next";
import GoogleAnalytics from "@/components/GoogleAnalytics";

const sans = Inter({ subsets: ['latin'], variable: '--font-sans' });
const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600'], style: ['normal', 'italic'], variable: '--font-display' });

export const metadata: Metadata = { title: 'DUNK VIBES | Wear Your Vibe', description: 'T-shirts and jeans.' };
// viewport-fit=cover lets the header paint behind the iPhone notch / Dynamic Island (safe-area insets become real);
// colorScheme 'light' stops Android/Samsung forced dark mode from inverting the black-and-white design.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', colorScheme: 'light', themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body><AuthProvider><ToastProvider><Header /><main className="min-h-[60vh]">{children}</main><Footer /></ToastProvider></AuthProvider><Analytics /><GoogleAnalytics /></body>
    </html>
  );
}
