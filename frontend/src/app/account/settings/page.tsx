'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';
import { CheckIcon, LogoutIcon, ShieldIcon } from '@/components/Icons';

type Key = 'currentPassword' | 'newPassword' | 'confirm';

function strength(pw: string) {
  let n = 0;
  if (pw.length >= 8) n++;
  if (pw.length >= 12) n++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) n++;
  if (/\d/.test(pw)) n++;
  if (/[^A-Za-z0-9]/.test(pw)) n++;
  return Math.min(4, n);
}
const LEVELS = [
  ['Too short', 'bg-red-500'], ['Weak', 'bg-red-500'], ['Fair', 'bg-amber-500'], ['Good', 'bg-lime-500'], ['Strong', 'bg-emerald-500'],
] as const;

export default function SettingsPage() {
  const { logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [f, setF] = useState<Record<Key, string>>({ currentPassword: '', newPassword: '', confirm: '' });
  const [show, setShow] = useState<Record<Key, boolean>>({ currentPassword: false, newPassword: false, confirm: false });
  const [busy, setBusy] = useState(false);

  const level = f.newPassword ? (f.newPassword.length < 8 ? 0 : strength(f.newPassword)) : -1;
  const mismatch = f.confirm.length > 0 && f.confirm !== f.newPassword;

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

  const pw = (k: Key, label: string, auto: string) => (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.15em] text-neutral-500">{label}</span>
      <div className="relative">
        <input type={show[k] ? 'text' : 'password'} autoComplete={auto} value={f[k]} required minLength={k === 'currentPassword' ? 1 : 8}
          onChange={(e) => setF({ ...f, [k]: e.target.value })}
          className={`input pr-16 transition focus:border-[#c8a15a] focus:ring-2 focus:ring-[#c8a15a]/20 ${k === 'confirm' && mismatch ? '!border-red-400' : ''}`} />
        <button type="button" onClick={() => setShow({ ...show, [k]: !show[k] })}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 transition hover:text-neutral-900">
          {show[k] ? 'Hide' : 'Show'}
        </button>
      </div>
    </label>
  );

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.35em] text-[#a8843f]">My account</p>
      <h1 className="mt-2 font-display text-4xl md:text-5xl">Settings</h1>
      <p className="mt-2 text-sm text-neutral-500">Manage your password and sign-in.</p>

      <div className="mt-8 grid max-w-3xl gap-6">
        <form onSubmit={change} className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
          <div className="flex items-center gap-4 border-b border-neutral-100 bg-gradient-to-r from-[#c8a15a]/10 to-transparent px-6 py-5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b0b0b] text-[#e8cd8a]"><ShieldIcon width="20" height="20" /></span>
            <div>
              <h2 className="font-semibold">Change password</h2>
              <p className="text-xs text-neutral-500">Use at least 8 characters, mixing letters, numbers and symbols.</p>
            </div>
          </div>
          <div className="space-y-5 p-6">
            {pw('currentPassword', 'Current password', 'current-password')}
            <div>
              {pw('newPassword', 'New password', 'new-password')}
              {level >= 0 && (
                <div className="mt-2 flex items-center gap-3">
                  <div className="grid flex-1 grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((i) => (
                      <span key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i <= Math.max(level, 1) ? LEVELS[level][1] : 'bg-neutral-200'}`} />
                    ))}
                  </div>
                  <span className="w-16 text-right text-[11px] font-semibold text-neutral-500">{LEVELS[level][0]}</span>
                </div>
              )}
            </div>
            <div>
              {pw('confirm', 'Confirm new password', 'new-password')}
              {mismatch && <p className="mt-1.5 text-xs text-red-500">Passwords don&apos;t match yet</p>}
              {!mismatch && f.confirm && <p className="mt-1.5 text-xs text-emerald-600">✓ Passwords match</p>}
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button className="btn-pill" disabled={busy || mismatch}><span className="btn-pill-icon"><CheckIcon /></span>{busy ? 'Updating…' : 'Update password'}</button>
              <p className="text-xs text-neutral-500">Changing your password signs you out on all devices.</p>
            </div>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600"><LogoutIcon width="20" height="20" /></span>
            <div><h2 className="font-semibold">Sign out</h2><p className="text-sm text-neutral-500">Log out of DUNK VIBES on this device.</p></div>
          </div>
          <button className="btn-outline text-red-600 hover:!border-red-600 hover:!bg-red-600 hover:!text-white" onClick={() => { logout(); router.push('/'); }}>Logout</button>
        </div>
      </div>
    </div>
  );
}
