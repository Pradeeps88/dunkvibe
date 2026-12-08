'use client';
import { useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Role } from '@/lib/api';

const LOGIN: Record<Role, string> = { CUSTOMER: '/login', ADMIN: '/admin/login' };

export default function Guard({ role, children }: { role: Role; children: ReactNode }) {
  const { user, ready } = useAuth();
  const router = useRouter();
  useEffect(() => { if (ready && user?.role !== role) router.replace(LOGIN[role]); }, [ready, user, role, router]);
  if (!ready || user?.role !== role) return <div className="p-10 text-center text-neutral-500">Loading…</div>;
  return <>{children}</>;
}
