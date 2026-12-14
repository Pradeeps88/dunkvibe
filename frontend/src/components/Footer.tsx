'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export default function Footer() {
  const path = usePathname();
  // Sign-in screens stay focused on the form, like most shopping sites.
  const AUTH = ['/login', '/register', '/forgot-password'];
  if (path.startsWith('/admin') || AUTH.includes(path)) return null;
  const col = (t: string, links: [string, string][]) => (
    <div><div className="mb-5 text-[11px] font-medium uppercase tracking-[0.25em] text-white">{t}</div>
      <ul className="space-y-2.5">{links.map(([l, h]) => <li key={l}><Link href={h} className="transition hover:pl-1 hover:text-white">{l}</Link></li>)}</ul></div>
  );
  return (
    <footer className="bg-neutral-950 text-sm text-neutral-400">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-5 md:px-6">
        <div className="md:col-span-2">
          <img src="/brand/logo-white.png" alt="DUNK VIBES — Wear your vibe" className="h-16 w-auto" />
          <p className="mt-3 max-w-xs">Wear your vibe. Premium everyday streetwear, designed and made in India.</p>
          <div className="mt-6 flex gap-3">{['IG', 'X', 'YT', 'FB'].map((s) => <span key={s} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-neutral-800 text-[10px] tracking-wider transition hover:border-white hover:text-white">{s}</span>)}</div>
        </div>
        {col('Shop', [['All products', '/shop'], ['T-Shirts', '/shop?category=t-shirts'], ['Jeans', '/shop?category=jeans'], ['Hoodies', '/shop?category=hoodies'], ['Jackets', '/shop?category=jackets']])}
        {col('Account', [['Login', '/login'], ['Create account', '/register'], ['My orders', '/account'], ['Cart', '/cart']])}
        {col('Company', [['Admin login', '/admin/login']])}
      </div>
      <div className="border-t border-neutral-900 py-6 text-center text-xs">© {new Date().getFullYear()} DUNK VIBES. All rights reserved.</div>
    </footer>
  );
}
