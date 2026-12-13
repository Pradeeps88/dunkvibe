'use client';
import { useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Role } from '@/lib/api';

const META: Record<Role, { title: string; sub: string; dest: string; email: string; pass: string; bg: string; tag: string }> = {
  CUSTOMER: { title: 'Welcome back', sub: 'Sign in to track orders, save your cart and check out faster.', dest: '/account', email: 'user@dunkvibe.com', pass: 'User@123', bg: 'from-[#0a0a0a] via-[#1f1a12] to-[#8a6a38]', tag: 'Customer' },
  ADMIN: { title: 'Admin console', sub: 'Manage orders, products, stock, website images and users.', dest: '/admin', email: 'admin@dunkvibe.com', pass: 'Admin@123', bg: 'from-neutral-800 via-neutral-900 to-black', tag: 'Internal · Admin' },
};

export default function LoginForm({ portal }: { portal: Role }) {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const m = META[portal];

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await login(email, password, portal, remember); router.push(m.dest); }
    catch (err: any) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto grid min-h-[calc(100vh-120px)] max-w-6xl items-stretch gap-8 px-4 py-10 md:grid-cols-2 md:gap-12 md:px-6 md:py-14">
      {/* Brand panel */}
      <div className="relative hidden min-h-[560px] overflow-hidden rounded-3xl bg-neutral-900 text-white md:block">
        {portal === 'CUSTOMER'
          ? <img src="/editorial/hero.jpg" alt="" className="kenburns absolute inset-0 h-full w-full object-cover" />
          : <div className={`absolute inset-0 animate-gradient bg-gradient-to-br bg-[length:200%_200%] ${m.bg}`} />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/20" />
        <div className="relative flex h-full flex-col justify-between p-10">
          <span className="w-fit rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.25em] backdrop-blur">{m.tag}</span>
          <div>
            <img src="/brand/logo-white.png" alt="DUNK VIBES" className="h-20 w-auto" />
            <p className="mt-5 max-w-xs leading-relaxed text-white/80">{m.sub}</p>
            {portal === 'CUSTOMER' && (
              <ul className="mt-8 space-y-3 text-sm text-white/85">
                {['Track every order in one place', 'Save addresses for faster checkout', 'Early access to new drops'].map((t) => (
                  <li key={t} className="flex items-center gap-3"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-accent text-xs">✓</span>{t}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="flex items-center">
        <div className="mx-auto w-full max-w-md animate-fade-up">
          <span className={`inline-block rounded-full bg-gradient-to-r px-3 py-1 text-[10px] font-bold uppercase tracking-[0.25em] text-white md:hidden ${m.bg}`}>{m.tag}</span>
          <h1 className="mt-3 font-display text-4xl md:text-5xl">{m.title}</h1>
          <p className="mt-2 text-neutral-500">{portal === 'CUSTOMER' ? 'Sign in to your DUNK VIBES account.' : 'Sign in with your admin credentials.'}</p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            <div>
              <label className="field-label" htmlFor="login-email">Email</label>
              <div className="relative">
                <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>
                <input id="login-email" className="input pl-11" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="login-password">Password</label>
              <div className="relative">
                <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                <input id="login-password" className="input pl-11 pr-16" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900">{show ? 'Hide' : 'Show'}</button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <label className="flex w-fit cursor-pointer select-none items-center gap-2 text-sm text-neutral-600">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4" />
                Keep me signed in
              </label>
              {portal === 'CUSTOMER' && <Link href="/forgot-password" className="text-sm font-semibold text-brand-accent hover:underline">Forgot password?</Link>}
            </div>
            {error && <p className="animate-fade-in rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <button className="btn w-full py-4" disabled={busy}>
              {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : 'Sign in'}
            </button>
          </form>
          {portal === 'CUSTOMER' && (
            <>
              <div className="my-8 flex items-center gap-4 text-xs uppercase tracking-[0.2em] text-neutral-400"><span className="h-px flex-1 bg-neutral-200" />New here?<span className="h-px flex-1 bg-neutral-200" /></div>
              <Link href="/register" className="btn-outline w-full py-4 text-neutral-900 hover:bg-neutral-900 hover:text-white">Create an account</Link>
            </>
          )}
          {/* Demo autofill and portal switch are shown only on the admin login page, never to customers. */}
          {portal === 'ADMIN' && <>
            <button type="button" onClick={() => { setEmail(m.email); setPassword(m.pass); }} className="mt-6 w-full rounded-xl border border-dashed border-neutral-300 p-3 text-xs text-neutral-500 transition hover:border-neutral-900 hover:text-neutral-900">
              Demo: {m.email} / {m.pass} — <b>click to autofill</b>
            </button>
            <div className="mt-6 flex justify-center text-xs text-neutral-400">
              <Link href="/login" className="hover:text-black">Customer login</Link>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
