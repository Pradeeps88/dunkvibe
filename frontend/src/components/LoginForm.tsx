'use client';
import { useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Role } from '@/lib/api';

const META: Record<Role, { title: string; sub: string; dest: string; email: string; pass: string; bg: string; tag: string }> = {
  CUSTOMER: { title: 'Welcome back', sub: 'Sign in to track orders, save your cart and check out faster.', dest: '/account', email: 'user@dunkvibe.com', pass: 'User@123', bg: 'from-[#2a2420] via-[#5c4632] to-[#a07a4f]', tag: 'Customer' },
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
    <div className="mx-auto grid min-h-[calc(100vh-120px)] max-w-6xl items-center gap-8 px-4 py-10 md:grid-cols-2 md:px-6">
      <div className={`relative hidden h-full min-h-[520px] overflow-hidden bg-gradient-to-br bg-[length:200%_200%] p-10 text-white animate-gradient md:flex md:flex-col md:justify-end ${m.bg}`}>
        <div className="absolute -right-16 -top-16 h-72 w-72 animate-float rounded-full bg-white/10" />
        <div className="absolute bottom-40 left-10 h-24 w-24 animate-float rounded-3xl bg-white/10 [--r:20deg] [animation-delay:2s]" />
        <span className="relative w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-bold tracking-widest backdrop-blur">{m.tag.toUpperCase()}</span>
        <img src="/brand/logo-white.png" alt="DUNK VIBES" className="relative mt-6 h-24 w-auto self-start" />
        <p className="relative mt-4 max-w-xs text-white/80">{m.sub}</p>
      </div>
      <div className="mx-auto w-full max-w-md animate-fade-up">
        <span className={`inline-block rounded-full bg-gradient-to-r px-3 py-1 text-[11px] font-bold tracking-widest text-white md:hidden ${m.bg}`}>{m.tag.toUpperCase()}</span>
        <h1 className="mt-3 font-display text-4xl">{m.title}</h1>
        <p className="mt-2 text-neutral-500">{m.sub}</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <div><label className="mb-1.5 block text-sm font-semibold">Email</label><input className="input" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold">Password</label>
            <div className="relative">
              <input className="input pr-16" type={show ? 'text' : 'password'} placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-neutral-500">{show ? 'HIDE' : 'SHOW'}</button>
            </div>
          </div>
          <div className="flex items-center justify-between text-sm">
            <label className="flex cursor-pointer select-none items-center gap-2">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-neutral-900" />
              Remember me
            </label>
            {portal === 'CUSTOMER' && <Link href="/forgot-password" className="font-medium text-brand-accent hover:underline">Forgot password?</Link>}
          </div>
          {error && <p className="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          <button className="btn w-full py-4" disabled={busy}>
            {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : 'Sign in'}
          </button>
        </form>
        {portal === 'CUSTOMER' && <p className="mt-6 text-center text-sm">New to DUNK VIBES? <Link href="/register" className="font-semibold text-brand-accent hover:underline">Create an account</Link></p>}
        <button type="button" onClick={() => { setEmail(m.email); setPassword(m.pass); }} className="mt-6 w-full rounded-xl border border-dashed border-neutral-300 p-3 text-xs text-neutral-500 transition hover:border-neutral-900 hover:text-neutral-900">
          Demo: {m.email} / {m.pass} — <b>click to autofill</b>
        </button>
        <div className="mt-6 flex justify-center gap-4 text-xs text-neutral-400">
          {portal !== 'CUSTOMER' && <Link href="/login" className="hover:text-black">Customer login</Link>}
          {portal !== 'ADMIN' && <Link href="/admin/login" className="hover:text-black">Admin login</Link>}
        </div>
      </div>
    </div>
  );
}
