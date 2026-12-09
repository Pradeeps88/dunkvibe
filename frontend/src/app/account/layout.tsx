'use client';
import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Guard from '@/components/Guard';
import { useAuth } from '@/lib/auth';
import { LogoutIcon } from '@/components/Icons';
import { ACCOUNT_NAV, initials } from '@/components/account/nav';

function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const path = usePathname();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:py-14">
      <div className="grid gap-8 md:grid-cols-[260px_1fr]">
        <aside className="md:sticky md:top-24 md:self-start">
          <div className="flex items-center gap-3 rounded-2xl bg-neutral-900 p-5 text-white">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-black">{initials(user?.name)}</span>
            <div className="min-w-0"><div className="text-xs text-neutral-400">Hello,</div><div className="truncate font-semibold">{user?.name}</div></div>
          </div>
          <nav className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-col md:gap-0 md:overflow-visible md:rounded-2xl md:border md:border-neutral-200 md:px-0 md:py-2">
            {ACCOUNT_NAV.map(({ href, label, Icon }) => {
              const active = path === href;
              return (
                <Link key={href} href={href}
                  className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition md:rounded-none md:border-0 md:border-l-2 md:px-5 md:py-3 ${active ? 'border-neutral-900 bg-neutral-900 text-white md:bg-neutral-50 md:text-neutral-900' : 'border-neutral-200 text-neutral-600 hover:text-neutral-900 md:border-transparent'}`}>
                  <Icon className="hidden md:block" />{label}
                </Link>
              );
            })}
            <button onClick={() => { logout(); router.push('/'); }}
              className="flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full border border-red-200 px-4 py-2 text-sm text-red-600 transition hover:bg-red-50 md:mt-2 md:rounded-none md:border-0 md:border-t md:border-neutral-100 md:px-5 md:py-3">
              <LogoutIcon className="hidden md:block" />Logout
            </button>
          </nav>
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <Guard role="CUSTOMER"><Shell>{children}</Shell></Guard>;
}
