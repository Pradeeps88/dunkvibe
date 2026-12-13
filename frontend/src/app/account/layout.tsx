'use client';
import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Guard from '@/components/Guard';
import { useAuth } from '@/lib/auth';
import { ArrowIcon, ChevronIcon, LogoutIcon } from '@/components/Icons';
import { ACCOUNT_NAV, initials } from '@/components/account/nav';

function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const current = ACCOUNT_NAV.find((n) => n.href === path);
  return (
    <div className="relative">
      {/* soft gold wash behind the page */}
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 bg-gradient-to-b from-[#c8a15a]/10 to-transparent" />
      <div className="mx-auto max-w-6xl px-4 pb-14 pt-4 md:pb-20">
        {/* breadcrumb with home + back */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-400">
            <Link href="/" className="group flex items-center gap-1.5 transition hover:text-neutral-900">
              <HomeIcon /> Home
            </Link>
            <ChevronIcon width="12" height="12" className="-rotate-90" />
            <Link href="/account" className="transition hover:text-neutral-900">My account</Link>
            {current && current.href !== '/account' && <><ChevronIcon width="12" height="12" className="-rotate-90" /><span className="text-neutral-900">{current.label}</span></>}
          </nav>
          <Link href="/shop" className="group flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a8843f] transition hover:text-neutral-900">
            Continue shopping <ArrowIcon width="14" height="14" className="transition group-hover:translate-x-1" />
          </Link>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="min-w-0 md:sticky md:top-24 md:self-start">
            {/* member card */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#161310] via-[#0b0b0b] to-[#0b0b0b] p-5 text-white shadow-[0_20px_40px_-20px_rgba(0,0,0,0.5)]">
              <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#c8a15a]/25 blur-2xl" />
              <img src="/brand/mark-white.png" alt="" className="pointer-events-none absolute -bottom-4 -right-4 h-24 w-24 object-contain opacity-[0.06]" />
              <div className="relative flex items-center gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#e8cd8a] to-[#a8843f] p-[2px] shadow-[0_0_0_4px_rgba(200,161,90,0.12)]">
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-[#0b0b0b] font-display text-lg font-semibold text-[#e8cd8a]">{initials(user?.name)}</span>
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-[0.2em] text-neutral-400">Hello,</div>
                  <div className="truncate text-lg font-semibold leading-tight">{user?.name}</div>
                  {user?.email && <div className="truncate text-xs text-neutral-400">{user.email}</div>}
                </div>
              </div>
              <div className="relative mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c8a15a]/40 bg-[#c8a15a]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e8cd8a]">✦ Vibe member</span>
                <Link href="/account/profile" className="text-[11px] font-semibold uppercase tracking-[0.15em] text-neutral-400 transition hover:text-[#e8cd8a]">Edit</Link>
              </div>
            </div>

            <nav className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:rounded-2xl md:border md:border-neutral-200/80 md:bg-white md:p-2 md:shadow-sm">
              {ACCOUNT_NAV.map(({ href, label, hint, Icon }) => {
                const active = path === href;
                return (
                  <Link key={href} href={href}
                    className={`group relative flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition md:rounded-xl md:border-0 md:px-3 md:py-2.5 ${active ? 'border-neutral-900 bg-neutral-900 text-white md:bg-[#c8a15a]/10 md:text-neutral-900 md:before:absolute md:before:inset-y-3 md:before:left-0 md:before:w-[3px] md:before:rounded-full md:before:bg-[#a8843f]' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'}`}>
                    <span className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg transition md:flex ${active ? 'bg-[#a8843f] text-white shadow-sm' : 'bg-neutral-100 text-neutral-500 group-hover:bg-white group-hover:text-neutral-900 group-hover:shadow-sm'}`}><Icon width="18" height="18" /></span>
                    <span className="md:flex-1">
                      <span className="block font-medium">{label}</span>
                      <span className={`hidden text-[11px] md:block ${active ? 'text-[#8a6a33]' : 'text-neutral-400'}`}>{hint}</span>
                    </span>
                    <ChevronIcon width="14" height="14" className={`hidden -rotate-90 transition md:block ${active ? 'text-[#a8843f]' : 'opacity-0 group-hover:translate-x-0.5 group-hover:opacity-100'}`} />
                  </Link>
                );
              })}
              <button onClick={() => { logout(); router.push('/'); }}
                className="group flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full border border-red-200 px-4 py-2 text-sm text-red-600 transition hover:bg-red-50 md:mt-2 md:rounded-xl md:border-0 md:px-3 md:before:absolute md:before:-top-1 md:before:inset-x-3 md:before:h-px md:before:bg-neutral-100 relative md:py-2.5">
                <span className="hidden h-9 w-9 items-center justify-center rounded-lg bg-red-50 transition group-hover:bg-red-100 md:flex"><LogoutIcon width="18" height="18" /></span>Logout
              </button>
            </nav>
          </aside>
          <main key={path} className="min-w-0 animate-fade-up">{children}</main>
        </div>
      </div>
    </div>
  );
}

const HomeIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></svg>
);

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <Guard role="CUSTOMER"><Shell>{children}</Shell></Guard>;
}
