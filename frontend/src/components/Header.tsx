'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { BagIcon, CloseIcon, LogoutIcon, MenuIcon, SearchIcon } from './Icons';
import UserMenu from './account/UserMenu';
import SearchPanel from './SearchPanel';
import { ACCOUNT_NAV, initials } from './account/nav';
import { useScrollLock } from '@/hooks/useScrollLock';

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
  const [hidden, setHidden] = useState(false);
  const [search, setSearch] = useState(false);
  const [bump, setBump] = useState(false);
  const prev = useRef(cartCount);
  const closeSearch = useCallback(() => setSearch(false), []);

  // Flipkart-style header: one passive, rAF-throttled listener. Hides on scroll down past the bar, reveals on scroll up.
  useEffect(() => {
    let lastY = Math.max(0, window.scrollY), ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY); // ignore rubber-band overscroll
      setScrolled(y > 10);
      if (y <= 72) { setHidden(false); lastY = y; return; }
      const dy = y - lastY;
      if (Math.abs(dy) > 6) { setHidden(dy > 0); lastY = y; }
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { setOpen(false); setSearch(false); setHidden(false); }, [path]);
  useScrollLock(open || search);
  useEffect(() => {
    if (cartCount > prev.current) { prev.current = cartCount; setBump(true); const t = setTimeout(() => setBump(false), 400); return () => clearTimeout(t); }
    prev.current = cartCount;
  }, [cartCount]);

  const clear = path === '/' && !scrolled && !search;
  const hide = hidden && !open && !search && !clear;
  // Lets sticky elements (e.g. the shop filter bar) move up with the header.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-header-hidden', hide);
    return () => document.documentElement.removeAttribute('data-header-hidden');
  }, [hide]);
  if (path.startsWith('/admin') && path !== '/admin/login') return null;

  return (
    <>
      <div aria-hidden className="h-[calc(72px+env(safe-area-inset-top))]" />
      <header className={`fixed left-0 right-0 top-0 z-40 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] transition-[transform,background-color,color,border-color] duration-300 ease-out ${hide ? '-translate-y-[73px]' : 'translate-y-0'} ${clear ? 'bg-transparent text-white' : 'border-b border-neutral-200 bg-white text-neutral-900'}`}>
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
          <div className="flex items-center justify-end gap-3 sm:gap-5">
            <button onClick={() => setSearch((s) => !s)} aria-label="Search" className="transition hover:opacity-60"><SearchIcon strokeWidth="1.3" /></button>
            <UserMenu light={clear} />
            {(!user || user.role === 'CUSTOMER') && (
              <Link href="/cart" className="relative transition hover:opacity-60" aria-label="Cart">
                <BagIcon strokeWidth="1.3" />
                {cartCount > 0 && <span className={`absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-semibold ${clear ? 'bg-white text-black' : 'bg-brand text-white'} ${bump ? 'animate-pop' : ''}`}>{cartCount}</span>}
              </Link>
            )}
          </div>
        </div>
        <SearchPanel open={search} onClose={closeSearch} />
      </header>
      {/* Status-bar strip: stays solid while the bar above slides away, so nothing shows behind the notch. */}
      <div aria-hidden className={`pointer-events-none fixed left-0 right-0 top-0 z-[41] h-[env(safe-area-inset-top)] transition-colors duration-300 ${clear ? 'bg-transparent' : 'bg-white'}`} />

      {/* Mobile drawer */}
      <div aria-hidden={!open} className={`fixed inset-0 z-50 transition-[visibility] duration-300 lg:hidden ${open ? 'visible' : 'pointer-events-none invisible'}`}>
        <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} />
        <aside onClick={(e) => { if ((e.target as HTMLElement).closest("a,button")) setOpen(false); }} className={`absolute left-0 top-0 flex h-full w-[82%] max-w-sm flex-col overflow-y-auto overscroll-contain bg-white p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] shadow-2xl transition-transform duration-300 ease-out ${open ? 'translate-x-0' : '-translate-x-full'}`}>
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
          {user?.role === 'CUSTOMER' && (
            <div className="mt-8 border-t pt-6">
              <div className="mb-3 flex items-center gap-3 px-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-xs font-semibold text-white">{initials(user.name)}</span>
                <div className="min-w-0"><div className="truncate font-semibold">{user.name}</div><div className="truncate text-xs text-neutral-500">{user.email}</div></div>
              </div>
              {ACCOUNT_NAV.map(({ href, label, Icon }) => (
                <Link key={href} href={href} className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-neutral-100"><Icon className="text-neutral-500" />{label}</Link>
              ))}
            </div>
          )}
          <div className="mt-auto space-y-2 border-t pt-6 text-sm">
            {user ? <button className="btn w-full" onClick={() => { logout(); router.push('/'); }}><LogoutIcon /> Logout</button> : <Link href="/login" className="btn w-full">Login / Sign up</Link>}
            <div className="flex justify-end pt-2 text-neutral-500"><Link href="/admin/login">Admin login</Link></div>
          </div>
        </aside>
      </div>
    </>
  );
}
