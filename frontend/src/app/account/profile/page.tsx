'use client';
import { FormEvent, useEffect, useState } from 'react';
import { CheckIcon } from '@/components/Icons';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: user?.name ?? '', phone: '' });
  const [since, setSince] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ name: string; phone: string | null; createdAt: string }>('/me/profile').then((p) => {
      setF({ name: p.name, phone: p.phone ?? '' });
      setSince(new Date(p.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }));
    });
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await api('/me/profile', { method: 'PATCH', body: JSON.stringify({ name: f.name, ...(f.phone ? { phone: f.phone } : {}) }) });
      await refreshUser();
      toast('Profile updated');
    } catch (err: any) { toast(err.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <div>
      <h1 className="font-display text-3xl">My profile</h1>
      <p className="mt-1 text-sm text-neutral-500">Your name appears on your orders and in the menu.{since && ` Member since ${since}.`}</p>
      <form onSubmit={save} className="card mt-6 max-w-xl space-y-4">
        <label className="block"><span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-neutral-500">Full name</span>
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} minLength={2} maxLength={60} required /></label>
        <label className="block"><span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-neutral-500">Email</span>
          <input className="input cursor-not-allowed opacity-60" value={user?.email ?? ''} disabled />
          <span className="mt-1 block text-xs text-neutral-400">Email is your login ID and can&apos;t be changed.</span></label>
        <label className="block"><span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-neutral-500">Mobile number</span>
          <div className="flex"><span className="flex items-center rounded-l-xl border border-r-0 border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-500">+91</span>
            <input className="input rounded-l-none" inputMode="numeric" maxLength={10} pattern="[6-9][0-9]{9}" title="10-digit mobile number"
              value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} placeholder="9876543210" /></div></label>
        <button className="btn-pill" disabled={busy}><span className="btn-pill-icon"><CheckIcon /></span>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </div>
  );
}
