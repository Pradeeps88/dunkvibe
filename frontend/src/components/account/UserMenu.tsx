'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { ChevronIcon, LogoutIcon, UserIcon } from '@/components/Icons';
import { ACCOUNT_NAV, initials } from './nav';

/** Header account control: "Login" when signed out; the customer's name with a dropdown when signed in. */
export default function UserMenu({ light }: { light: boolean }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!user) {
    return (
      <Link href="/login" className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] transition hover:opacity-60" aria-label="Login">
        <UserIcon strokeWidth="1.3" /><span className="hidden md:inline">Login</span>
      </Link>
    );
  }
  if (user.role !== 'CUSTOMER') {
    return (
      <Link href="/admin" className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] transition hover:opacity-60">
        <UserIcon strokeWidth="1.3" /><span className="hidden md:inline">Admin panel</span>
      </Link>
    );
  }

  const first = user.name.split(' ')[0];
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu"
        className="flex items-center gap-2 transition hover:opacity-70">
        <span className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold ${light ? 'bg-white text-black' : 'bg-neutral-900 text-white'}`}>{initials(user.name)}</span>
        <span className="hidden max-w-[110px] truncate text-[11px] font-medium uppercase tracking-[0.15em] md:inline">Hi, {first}</span>
        <ChevronIcon className={`hidden transition-transform md:block ${open ? 'rotate-180' : ''}`} />
      </button>

      <div role="menu" className={`absolute right-0 top-full z-50 mt-3 w-72 origin-top-right overflow-hidden rounded-2xl border border-neutral-100 bg-white text-neutral-900 shadow-2xl transition-all duration-200 ${open ? 'visible scale-100 opacity-100' : 'invisible scale-95 opacity-0'}`}>
        <div className="flex items-center gap-3 bg-neutral-50 px-5 py-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white">{initials(user.name)}</span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{user.name}</div>
            <div className="truncate text-xs text-neutral-500">{user.email}</div>
          </div>
        </div>
        <nav className="py-2">
          {ACCOUNT_NAV.map(({ href, label, hint, Icon }) => (
            <Link key={href} href={href} role="menuitem" onClick={() => setOpen(false)}
              className={`flex items-center gap-3 px-5 py-2.5 transition hover:bg-neutral-50 ${path === href ? 'bg-neutral-50' : ''}`}>
              <Icon className="shrink-0 text-neutral-500" />
              <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-neutral-500">{hint}</span></span>
            </Link>
          ))}
        </nav>
        <button role="menuitem" onClick={() => { setOpen(false); logout(); router.push('/'); }}
          className="flex w-full items-center gap-3 border-t border-neutral-100 px-5 py-3.5 text-left text-sm font-medium text-red-600 transition hover:bg-red-50">
          <LogoutIcon /> Logout
        </button>
      </div>
    </div>
  );
}
