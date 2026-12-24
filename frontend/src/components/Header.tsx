'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { BagIcon, CloseIcon, HomeIcon, LogoutIcon, MenuIcon, ScanIcon, SearchIcon } from './Icons';
import UserMenu from './account/UserMenu';
import SearchPanel from './SearchPanel';
import { ACCOUNT_NAV, initials } from './account/nav';
import { SUBSECTIONS, slugFromHref, subCount, useCatalogue } from '@/lib/subsections';
import { useScrollLock } from '@/hooks/useScrollLock';

// Colour of the top edge of the homepage hero; the clear header fades from it into the photo.
const HERO_TOP = '#111111';
// Footer colour (Tailwind neutral-950).
const FOOTER_BG = '#0a0a0a';

const NAV = [
  ['Home', '/'], ['T-Shirts', '/shop?category=t-shirts'], ['Jeans', '/shop?category=jeans'], ['Find my size', '/fit'],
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
  const closeSearch = useCallback(() => setSearch(false), []);
  const catalogue = useCatalogue();
  // Desktop dropdown that was just used: kept closed until the pointer leaves it, so it doesn't hang open after navigating.
  const [closedMenu, setClosedMenu] = useState('');
  const pick = (h: string) => () => { setClosedMenu(h); (document.activeElement as HTMLElement | null)?.blur(); };

  // Header stays pinned and visible; only its look changes once the page scrolls.
  // nearEnd: the dark footer is on screen, so the colour revealed by pulling past the bottom should be dark too.
  const [nearEnd, setNearEnd] = useState(false);
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolled(y > 10);
      setNearEnd(y > 0 && y + window.innerHeight > document.documentElement.scrollHeight - 160);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [path]);
  useEffect(() => { setOpen(false); setSearch(false); }, [path]);
  useScrollLock(open || search);
  useEffect(() => {
    if (cartCount > prev.current) { prev.current = cartCount; setBump(true); const t = setTimeout(() => setBump(false), 400); return () => clearTimeout(t); }
    prev.current = cartCount;
  }, [cartCount]);

  const clear = path === '/' && !scrolled && !search;
  const top = clear ? HERO_TOP : '#ffffff';
  // Status bar / Dynamic Island strip: theme-color (Safari, Chrome and Samsung Internet on Android) and, on newer iOS,
  // the page background. Both follow the header: black over the homepage hero, white everywhere else.
  // The page background also shows when a page is pulled past its top or bottom (iOS rubber-band), so near the
  // end of the page it switches to the footer's black.
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.content = top;
    document.documentElement.style.backgroundColor = nearEnd ? FOOTER_BG : top;
  }, [top, nearEnd]);
  if (path.startsWith('/admin') && path !== '/admin/login') return null;

  return (
    <>
      {/* Solid bar. It reaches up behind the notch and out under the side insets in landscape, and a band of the same
          colour runs three screens above it (::before, overlapping by a pixel so no hairline shows), so pulling the page
          down on iPhone never opens a gap: white normally, black over the hero. The band changes colour in the same frame
          as the bar: a fade let a dark strip float above a white bar for half a second. */}
      <header className={`sticky top-0 z-40 -ml-[env(safe-area-inset-left)] -mr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-[calc(100%-1px)] before:h-[300vh] before:content-[''] ${clear ? 'bg-gradient-to-b from-[#111111] via-[#111111]/60 to-transparent text-white before:bg-[#111111]' : 'border-b border-neutral-200 bg-white text-neutral-900 before:bg-white'}`}>
        <div className="mx-auto grid h-[72px] max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 md:px-6">
          <div className="flex items-center">
            <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Menu"><MenuIcon strokeWidth="1.3" /></button>
            <nav className="hidden gap-7 text-[11px] font-medium uppercase tracking-[0.2em] lg:flex">
              {NAV.map(([l, h]) => {
                const subs = SUBSECTIONS[slugFromHref(h)];
                if (h === '/') return <Link key={h} href="/" aria-label="Home" title="Home" className="-my-1 transition hover:opacity-60"><HomeIcon strokeWidth="1.4" /></Link>;
                if (!subs) return <Link key={h} href={h} className="link-underline">{l}</Link>;
                return (
                  <div key={h} className="group/nav relative" onMouseLeave={() => setClosedMenu((c) => (c === h ? '' : c))}>
                    <Link href={h} onClick={pick(h)} className="link-underline">{l}</Link>
                    {/* hover menu: sub-sections, all coming soon */}
                    <div className={`invisible absolute left-1/2 top-full z-50 w-64 -translate-x-1/2 pt-5 opacity-0 transition-all duration-200 ${closedMenu === h ? '' : 'group-hover/nav:visible group-hover/nav:opacity-100 group-focus-within/nav:visible group-focus-within/nav:opacity-100'}`}>
                      <div className="rounded-2xl border border-neutral-200 bg-white p-2 text-neutral-900 shadow-xl">
                        <Link href={h} onClick={pick(h)} className="block rounded-lg px-3 py-2 text-[11px] font-semibold hover:bg-neutral-100">All {l}</Link>
                        {subs.map((s) => {
                          const n = subCount(catalogue, slugFromHref(h), s);
                          return n ? (
                            <Link key={s.slug} href={`${h}&sub=${s.slug}`} onClick={pick(h)} className="flex items-center justify-between rounded-lg px-3 py-2 text-[11px] hover:bg-neutral-100">
                              {s.name}<span className="text-[10px] tracking-normal text-neutral-400">{n}</span>
                            </Link>
                          ) : (
                            <span key={s.slug} className="flex items-center justify-between rounded-lg px-3 py-2 text-[11px] text-neutral-400">
                              {s.name}<span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[9px] font-semibold tracking-[0.1em] text-neutral-500">Coming soon</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </nav>
          </div>
          <Link href="/" aria-label="DUNK VIBES home" className="block shrink-0 justify-self-center transition-opacity hover:opacity-80">
            {/* fixed width and height (the artwork is 882×402): Safari can squash or drop a height-only image in a grid column */}
            <img src={clear ? '/brand/logo-white.png' : '/brand/logo-black.png'} alt="DUNK VIBES — Wear your vibe" width={882} height={402} decoding="async" className="block h-11 w-[97px] max-w-none object-contain md:h-[52px] md:w-[114px]" />
          </Link>
          <div className="flex items-center justify-end gap-3 sm:gap-5">
            {/* Shortcut to the AI fit scan, on every screen size */}
            <Link href="/fit" aria-label="Find my size with the AI fit scan" title="Find my size (AI fit scan)" className={`group/scan relative flex items-center gap-1.5 transition hover:opacity-60 ${path === '/fit' ? 'text-brand-accent' : ''}`}>
              <ScanIcon strokeWidth="1.3" />
              <span className="hidden text-[10px] font-semibold uppercase tracking-[0.18em] xl:inline">Fit AI</span>
              <span className={`absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full ${clear ? 'bg-white' : 'bg-brand-accent'} xl:hidden`} aria-hidden />
            </Link>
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
      {/* Mobile drawer */}
      <div aria-hidden={!open} className={`fixed inset-0 z-50 transition-[visibility] duration-300 lg:hidden ${open ? 'visible' : 'pointer-events-none invisible'}`}>
        <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} />
        <aside onClick={(e) => { if ((e.target as HTMLElement).closest("a,button")) setOpen(false); }} className={`absolute left-0 top-0 flex h-full w-[82%] max-w-sm flex-col overflow-y-auto overscroll-contain bg-white p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] shadow-2xl transition-transform duration-300 ease-out ${open ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex items-center justify-between">
            <img src="/brand/logo-black.png" alt="DUNK VIBES" width={882} height={402} className="block h-10 w-[88px] max-w-none object-contain" />
            <button onClick={() => setOpen(false)} aria-label="Close"><CloseIcon /></button>
          </div>
          <nav className="mt-10 flex flex-col gap-1">
            {NAV.map(([l, h], i) => (
              <div key={h} style={{ transitionDelay: open ? `${i * 50 + 100}ms` : '0ms' }}
                className={`px-3 py-3 transition-all duration-300 ${open ? 'translate-x-0 opacity-100' : '-translate-x-4 opacity-0'}`}>
                <Link href={h} className="flex items-center gap-3 font-display text-2xl hover:opacity-70">{h === '/' && <HomeIcon width="22" height="22" strokeWidth="1.4" />}{l}</Link>
                {SUBSECTIONS[slugFromHref(h)] && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SUBSECTIONS[slugFromHref(h)].map((s) => subCount(catalogue, slugFromHref(h), s) ? (
                      <Link key={s.slug} href={`${h}&sub=${s.slug}`} className="rounded-full border border-neutral-900 px-2.5 py-1 text-[11px] font-medium">{s.name}</Link>
                    ) : (
                      <span key={s.slug} className="rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] text-neutral-400">{s.name} · soon</span>
                    ))}
                  </div>
                )}
              </div>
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
