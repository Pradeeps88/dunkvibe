'use client';
import { ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Guard from '@/components/Guard';
import { useAuth } from '@/lib/auth';
import { CloseIcon, MenuIcon } from '@/components/Icons';
import { useScrollLock } from '@/hooks/useScrollLock';

const I = (d: string) => { const Icon = (p: any) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" {...p}><path d={d} /></svg>; Icon.displayName = 'Icon'; return Icon; };
const Icons = {
  dash: I('M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z'),
  orders: I('M6 7h12l1 14H5L6 7zM9 7a3 3 0 0 1 6 0'),
  products: I('M20 7l-8-4-8 4v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10'),
  masters: I('M4 6h16M4 12h16M4 18h10'),
  website: I('M3 5h18v14H3zM3 9h18M8 13h3v3H8z'),
  users: I('M16 19a4 4 0 0 0-8 0M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 19a3 3 0 0 0-3-3M17 5a3 3 0 0 1 0 6'),
  audit: I('M9 5h10M9 12h10M9 19h10M5 5h.01M5 12h.01M5 19h.01'),
  store: I('M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4M14 4h6v6M10 14L20 4'),
};

type Item = { label: string; href: string; icon?: keyof typeof Icons; children?: { label: string; href: string }[] };
const MENU: { section: string; items: Item[] }[] = [
  { section: 'Overview', items: [{ label: 'Dashboard', href: '/admin', icon: 'dash' }] },
  { section: 'Sales', items: [{ label: 'Orders', href: '/admin/orders', icon: 'orders' }] },
  { section: 'Catalogue', items: [
    { label: 'Products', href: '/admin/products', icon: 'products', children: [{ label: 'All products', href: '/admin/products' }, { label: 'Add product', href: '/admin/products/new' }] },
    { label: 'Masters', href: '/admin/masters', icon: 'masters', children: [
      { label: 'Categories', href: '/admin/masters/categories' }, { label: 'Sizes', href: '/admin/masters/sizes' },
      { label: 'Colours', href: '/admin/masters/colors' }, { label: 'Fabrics', href: '/admin/masters/fabrics' }, { label: 'Fits', href: '/admin/masters/fits' },
    ] },
  ] },
  { section: 'Content', items: [{ label: 'Website images', href: '/admin/website', icon: 'website' }] },
  { section: 'Settings', items: [{ label: 'Users', href: '/admin/users', icon: 'users' }, { label: 'Audit log', href: '/admin/audit', icon: 'audit' }] },
];

function Nav({ path, onNav }: { path: string; onNav?: () => void }) {
  const isActive = (h: string) => (h === '/admin' ? path === '/admin' : path === h || path.startsWith(h + '/'));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => { MENU.forEach((s) => s.items.forEach((i) => i.children && isActive(i.href) && setOpen((o) => ({ ...o, [i.href]: true })))); }, [path]); // eslint-disable-line
  return (
    <nav className="space-y-6">
      {MENU.map((s) => (
        <div key={s.section}>
          <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.25em] text-neutral-500">{s.section}</div>
          <ul className="space-y-0.5">
            {s.items.map((i) => {
              const Icon = Icons[i.icon!]; const active = isActive(i.href); const expanded = open[i.href];
              return (
                <li key={i.href}>
                  {i.children ? (
                    <button onClick={() => setOpen((o) => ({ ...o, [i.href]: !o[i.href] }))}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-sm transition ${active ? 'text-white' : 'text-neutral-400 hover:bg-white/5 hover:text-white'}`}>
                      <Icon /> <span className="flex-1 text-left">{i.label}</span>
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" className={`transition-transform duration-300 ${expanded ? 'rotate-90' : ''}`}><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  ) : (
                    <Link href={i.href} onClick={onNav} className={`relative flex items-center gap-3 px-3 py-2.5 text-sm transition ${active ? 'bg-white/10 text-white' : 'text-neutral-400 hover:bg-white/5 hover:text-white'}`}>
                      {active && <span className="absolute inset-y-0 left-0 w-0.5 bg-brand-accent" />}<Icon /> {i.label}
                    </Link>
                  )}
                  {i.children && (
                    <ul className={`overflow-hidden transition-all duration-300 ${expanded ? 'max-h-80 opacity-100' : 'max-h-0 opacity-0'}`}>
                      {i.children.map((c) => (
                        <li key={c.href}>
                          <Link href={c.href} onClick={onNav} className={`relative flex items-center py-2 pl-11 pr-3 text-[13px] transition ${path === c.href ? 'text-white' : 'text-neutral-500 hover:text-white'}`}>
                            <span className={`absolute left-[21px] h-1.5 w-1.5 rounded-full ${path === c.href ? 'bg-brand-accent' : 'bg-neutral-700'}`} />{c.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobile, setMobile] = useState(false);
  const [menu, setMenu] = useState(false);
  useScrollLock(mobile);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setMobile(false); setMenu(false); }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, []);

  const crumbs = path.split('/').filter(Boolean).slice(1);
  const title = crumbs.length ? crumbs[crumbs.length - 1].replace(/-/g, ' ') : 'dashboard';

  const sidebar = (
    <div className="flex h-full flex-col bg-neutral-950 px-3 py-6">
      <Link href="/admin" className="mb-8 block px-3"><img src="/brand/logo-white.png" alt="DUNK VIBES" className="h-12 w-auto" /></Link>
      <div className="flex-1 overflow-y-auto overscroll-contain"><Nav path={path} onNav={() => setMobile(false)} /></div>
    </div>
  );

  return (
    <Guard role="ADMIN">
      <div className="min-h-screen bg-neutral-50">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>
        <div aria-hidden={!mobile} className={`fixed inset-0 z-50 transition-[visibility] duration-300 lg:hidden ${mobile ? 'visible' : 'pointer-events-none invisible'}`}>
          <div onClick={() => setMobile(false)} className={`absolute inset-0 bg-black/50 transition-opacity ${mobile ? 'opacity-100' : 'opacity-0'}`} />
          <aside className={`absolute inset-y-0 left-0 w-72 bg-neutral-950 pt-[env(safe-area-inset-top)] transition-transform duration-300 ${mobile ? 'translate-x-0' : '-translate-x-full'}`}>
            <button onClick={() => setMobile(false)} className="absolute right-3 top-6 z-10 text-white"><CloseIcon /></button>{sidebar}
          </aside>
        </div>
        <div className="lg:pl-64">
          <header className="sticky top-0 z-30 box-content flex h-16 pt-[env(safe-area-inset-top)] items-center gap-4 border-b border-neutral-200 bg-white px-4 md:px-8">
            <button className="lg:hidden" onClick={() => setMobile(true)}><MenuIcon /></button>
            <div>
              <div className="text-[11px] text-neutral-400">Admin{crumbs.map((c) => <span key={c}> / {c.replace(/-/g, ' ')}</span>)}</div>
              <h1 className="font-display text-xl capitalize leading-tight md:text-2xl">{title}</h1>
            </div>
            <div className="ml-auto flex items-center gap-2 md:gap-4">
              <Link href="/" target="_blank" className="hidden items-center gap-2 px-3 py-2 text-xs font-medium uppercase tracking-[0.15em] text-neutral-500 transition hover:text-black sm:flex"><Icons.store /> View store</Link>
              <div ref={menuRef} className="relative">
                <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-3 py-1.5 pl-1.5 pr-2 transition hover:bg-neutral-100" aria-haspopup="menu" aria-expanded={menu}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-accent text-sm font-semibold text-white">{user?.name?.[0]}</span>
                  <span className="hidden text-left md:block"><span className="block text-sm font-medium leading-tight">{user?.name}</span><span className="block text-[11px] text-neutral-500">Administrator</span></span>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" className={`text-neutral-400 transition-transform ${menu ? 'rotate-180' : ''}`}><path d="M6 9l6 6 6-6" /></svg>
                </button>
                <div className={`absolute right-0 top-full mt-2 w-64 origin-top-right border border-neutral-200 bg-white shadow-xl transition-all duration-200 ${menu ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'}`} role="menu">
                  <div className="border-b px-4 py-3"><div className="text-sm font-semibold">{user?.name}</div><div className="truncate text-xs text-neutral-500">{user?.email}</div></div>
                  <Link href="/" target="_blank" className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-neutral-50 sm:hidden"><Icons.store /> View store</Link>
                  <Link href="/admin/users" className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-neutral-50"><Icons.users /> Manage users</Link>
                  <button onClick={() => { logout(); router.push('/admin/login'); }} className="flex w-full items-center gap-3 border-t px-4 py-2.5 text-left text-sm text-red-600 hover:bg-red-50">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" /></svg> Logout
                  </button>
                </div>
              </div>
            </div>
          </header>
          <main key={path} className="animate-fade-in p-4 md:p-8">{children}</main>
        </div>
      </div>
    </Guard>
  );
}
