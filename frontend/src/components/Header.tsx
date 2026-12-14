'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { BagIcon, CloseIcon, MenuIcon, SearchIcon, UserIcon } from './Icons';

const NAV = [
  ['Shop All', '/shop'], ['Oversized Tees', '/shop?category=oversized-t-shirts'], ['Joggers', '/shop?category=joggers'],
  ['Hoodies', '/shop?category=hoodies'], ['Shirts', '/shop?category=shirts'],
];

export default function Header() {
  const { user, cartCount, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [search, setSearch] = useState(false);
  const [bump, setBump] = useState(false);
  const prev = useRef(cartCount);

  useEffect(() => { const f = () => setScrolled(window.scrollY > 10); f(); window.addEventListener('scroll', f); return () => window.removeEventListener('scroll', f); }, []);
  useEffect(() => { setOpen(false); setSearch(false); }, [path]);
  useEffect(() => { document.body.style.overflow = open ? 'hidden' : ''; }, [open]);
  useEffect(() => { if (cartCount > prev.current) { setBump(true); setTimeout(() => setBump(false), 400); } prev.current = cartCount; }, [cartCount]);

  const clear = path === '/' && !scrolled && !search;
  if (path.startsWith('/admin') && path !== '/admin/login') return null;
  const accountHref = user?.role === 'ADMIN' ? '/admin' : user ? '/account' : '/login';

  return (
    <>
      <header className={`sticky top-0 z-40 transition-colors duration-500 ${clear ? 'bg-transparent text-white' : 'border-b border-neutral-200/70 bg-white/90 text-neutral-900 backdrop-blur-xl'}`}>
        {/* Extends the header background upward forever, so overscroll/rubber-band never reveals a gap above it */}
        <div aria-hidden className={`pointer-events-none absolute inset-x-0 bottom-full h-[100vh] bg-white transition-opacity duration-500 ${clear ? 'opacity-0' : 'opacity-100'}`} />
        <div className="mx-auto grid h-[72px] max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 md:px-6">
          <div className="flex items-center">
            <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Menu"><MenuIcon strokeWidth="1.3" /></button>
            <nav className="hidden gap-7 text-[11px] font-medium uppercase tracking-[0.2em] lg:flex">
              {NAV.slice(0, 4).map(([l, h]) => <Link key={h} href={h} className="link-underline">{l}</Link>)}
            </nav>
          </div>
          <Link href="/" aria-label="DUNK VIBES home" className="block transition-opacity hover:opacity-80">
            <img src={clear ? '/brand/logo-white.png' : '/brand/logo-black.png'} alt="DUNK VIBES — Wear your vibe" className="h-11 w-auto md:h-[52px]" />
          </Link>
          <div className="flex items-center justify-end gap-5">
            <button onClick={() => setSearch((s) => !s)} aria-label="Search" className="transition hover:opacity-60"><SearchIcon strokeWidth="1.3" /></button>
            <Link href={accountHref} className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] transition hover:opacity-60" aria-label="Account">
              <UserIcon strokeWidth="1.3" /><span className="hidden xl:inline">{user ? (user.role === 'CUSTOMER' ? user.name.split(' ')[0] : `${user.role.toLowerCase()} panel`) : 'Account'}</span>
            </Link>
            {(!user || user.role === 'CUSTOMER') && (
              <Link href="/cart" className="relative transition hover:opacity-60" aria-label="Cart">
                <BagIcon strokeWidth="1.3" />
                {cartCount > 0 && <span className={`absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-semibold ${clear ? 'bg-white text-black' : 'bg-brand text-white'} ${bump ? 'animate-pop' : ''}`}>{cartCount}</span>}
              </Link>
            )}
            {user && <button onClick={() => { logout(); router.push('/'); }} className="hidden text-[11px] uppercase tracking-[0.2em] opacity-60 transition hover:opacity-100 md:block">Logout</button>}
          </div>
        </div>
        <div className={`overflow-hidden bg-white text-neutral-900 transition-all duration-500 ${search ? 'max-h-24 border-t border-neutral-100 opacity-100' : 'max-h-0 opacity-0'}`}>
          <form className="mx-auto max-w-2xl px-4 py-5" onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get('q'); router.push(`/shop?q=${encodeURIComponent(String(q))}`); }}>
            <input name="q" autoFocus={search} className="w-full border-b border-neutral-300 bg-transparent py-2 font-display text-2xl outline-none placeholder:text-neutral-400 focus:border-neutral-900" placeholder="Search the collection…" />
          </form>
        </div>
      </header>

      {/* Mobile drawer */}
      <div className={`fixed inset-0 z-50 lg:hidden ${open ? '' : 'pointer-events-none'}`}>
        <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} />
        <aside className={`absolute left-0 top-0 flex h-full w-[82%] max-w-sm flex-col bg-white p-6 shadow-2xl transition-transform duration-300 ease-out ${open ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex items-center justify-between">
            <img src="/brand/logo-black.png" alt="DUNK VIBES" className="h-10 w-auto" />
            <button onClick={() => setOpen(false)} aria-label="Close"><CloseIcon /></button>
          </div>
          <nav className="mt-10 flex flex-col gap-1">
            {NAV.map(([l, h], i) => (
              <Link key={h} href={h} style={{ transitionDelay: open ? `${i * 50 + 100}ms` : '0ms' }}
                className={`px-3 py-3 font-display text-2xl transition-all duration-300 hover:bg-neutral-100 ${open ? 'translate-x-0 opacity-100' : '-translate-x-4 opacity-0'}`}>{l}</Link>
            ))}
          </nav>
          <div className="mt-auto space-y-2 border-t pt-6 text-sm">
            {user ? <button className="btn w-full" onClick={() => { logout(); router.push('/'); }}>Logout</button> : <Link href="/login" className="btn w-full">Login / Sign up</Link>}
            <div className="flex justify-end pt-2 text-neutral-500"><Link href="/admin/login">Admin login</Link></div>
          </div>
        </aside>
      </div>
    </>
  );
}
