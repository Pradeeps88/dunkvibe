'use client';
import { useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import OtpInput from '@/components/auth/OtpInput';

export default function ForgotPassword() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState<string[]>(Array(6).fill(''));
  const [pw, setPw] = useState({ a: '', b: '' });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [devOtp, setDevOtp] = useState('');
  useEffect(() => { if (resendIn <= 0) return; const t = setTimeout(() => setResendIn(resendIn - 1), 1000); return () => clearTimeout(t); }, [resendIn]);

  const strength = [/.{8,}/, /[A-Za-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw.a)).length;

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter a valid email address');
    setErr(''); setBusy(true);
    try {
      const r = await api<{ resendIn: number; devOtp?: string }>('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) });
      setResendIn(r.resendIn); setDevOtp(r.devOtp ?? ''); setOtp(Array(6).fill('')); setStep(2);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    if (otp.join('').length !== 6) return setErr('Enter the 6-digit code');
    if (strength < 3) return setErr('Password must be 8+ characters with letters and numbers');
    if (pw.a !== pw.b) return setErr('Passwords do not match');
    setErr(''); setBusy(true);
    try { await api('/auth/password/reset', { method: 'POST', body: JSON.stringify({ email, otp: otp.join(''), password: pw.a }) }); setStep(3); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const Err = () => err ? <p className="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p> : null;

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      {step === 1 && (
        <form key="1" onSubmit={send} className="animate-fade-up space-y-5">
          <div>
            <h1 className="font-display text-4xl">Forgot password?</h1>
            <p className="mt-2 text-neutral-500">Enter the email linked to your account and we’ll email you a code to reset your password.</p>
          </div>
          <input autoFocus type="email" className="input" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value.trim())} required />
          <Err />
          <button className="btn w-full py-4" disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
          <p className="text-center text-sm"><Link href="/login" className="text-neutral-500 hover:text-black">← Back to login</Link></p>
        </form>
      )}

      {step === 2 && (
        <form key="2" onSubmit={reset} className="animate-fade-up space-y-5">
          <div>
            <h1 className="font-display text-4xl">Reset password</h1>
            <p className="mt-2 text-sm text-neutral-500">If <b className="text-neutral-900">{email}</b> is registered, you’ll receive a 6-digit code by email. Check spam too.
              <button type="button" onClick={() => { setStep(1); setErr(''); }} className="ml-2 text-brand-accent underline">Change</button></p>
          </div>
          <OtpInput value={otp} onChange={setOtp} autoFocus />
          {devOtp && <p className="border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800"><b>Development mode:</b> no email is sent. Your OTP is <button type="button" className="font-mono text-sm font-bold underline" onClick={() => setOtp(devOtp.split(''))}>{devOtp}</button> (click to fill).</p>}
          <div>
            <div className="relative">
              <input className="input pr-16" type={show ? 'text' : 'password'} placeholder="New password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} required />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-neutral-500">{show ? 'HIDE' : 'SHOW'}</button>
            </div>
            <div className="mt-2 flex gap-1">{[0, 1, 2, 3].map((i) => <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i < strength ? ['bg-red-400', 'bg-amber-400', 'bg-yellow-400', 'bg-green-500'][strength - 1] : 'bg-neutral-200'}`} />)}</div>
          </div>
          <input className="input" type={show ? 'text' : 'password'} placeholder="Confirm new password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} required />
          {pw.b && pw.a !== pw.b && <p className="-mt-3 text-xs text-red-600">Passwords do not match</p>}
          <Err />
          <button className="btn w-full py-4" disabled={busy}>{busy ? 'Updating…' : 'Reset password'}</button>
          <p className="text-center text-sm text-neutral-500">Didn’t get it? {resendIn > 0 ? <span>Resend in <b className="tabular-nums text-neutral-900">0:{String(resendIn).padStart(2, '0')}</b></span>
            : <button type="button" onClick={() => send()} disabled={busy} className="font-semibold text-brand-accent underline">Resend code</button>}</p>
        </form>
      )}

      {step === 3 && (
        <div key="3" className="animate-fade-up py-8 text-center">
          <div className="mx-auto flex h-16 w-16 animate-[pop_.5s] items-center justify-center rounded-full bg-green-100 text-3xl text-green-700">✓</div>
          <h1 className="mt-6 font-display text-4xl">Password updated</h1>
          <p className="mt-2 text-neutral-500">You’ve been signed out of all other devices. Sign in with your new password.</p>
          <Link href="/login" className="btn mt-8">Go to login</Link>
        </div>
      )}
    </div>
  );
}
