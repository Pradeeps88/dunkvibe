'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';

export default function SettingsPage() {
  const { logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);

  async function change(e: FormEvent) {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return toast('New passwords do not match', 'err');
    setBusy(true);
    try {
      await api('/me/password', { method: 'POST', body: JSON.stringify({ currentPassword: f.currentPassword, newPassword: f.newPassword }) });
      toast('Password changed. Please sign in again.');
      logout(); router.push('/login');
    } catch (err: any) { toast(err.message, 'err'); } finally { setBusy(false); }
  }
  const pw = (k: keyof typeof f, label: string, auto: string) => (
    <label className="block"><span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-neutral-500">{label}</span>
      <input type="password" className="input" autoComplete={auto} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required minLength={k === 'currentPassword' ? 1 : 8} /></label>
  );

  return (
    <div>
      <h1 className="font-display text-3xl">Settings</h1>
      <p className="mt-1 text-sm text-neutral-500">Manage your password and sign-in.</p>
      <form onSubmit={change} className="card mt-6 max-w-xl space-y-4">
        <h2 className="font-semibold">Change password</h2>
        {pw('currentPassword', 'Current password', 'current-password')}
        {pw('newPassword', 'New password (min 8 characters)', 'new-password')}
        {pw('confirm', 'Confirm new password', 'new-password')}
        <button className="btn" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
        <p className="text-xs text-neutral-500">Changing your password signs you out on all devices.</p>
      </form>
      <div className="card mt-6 flex max-w-xl flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">Sign out</h2><p className="text-sm text-neutral-500">Log out of DUNK VIBES on this device.</p></div>
        <button className="btn-outline text-red-600 hover:!bg-red-600 hover:!text-white" onClick={() => { logout(); router.push('/'); }}>Logout</button>
      </div>
    </div>
  );
}
