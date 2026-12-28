import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Shop T-shirts and Jeans',
  description: 'Shop DUNK VIBES premium heavyweight tees and jeans — straight, baggy and bootcut fits. Free shipping above ₹999, 7-day returns, cash on delivery.',
  alternates: { canonical: '/shop' },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
