'use client';
import EyeToggle from '@/components/EyeToggle';
import { useEffect, useRef, useState, FormEvent, KeyboardEvent, ClipboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function Register() {
  const { register } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [showPw, setShowPw] = useState(false);
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [otp, setOtp] = useState<string[]>(Array(6).fill(''));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [devOtp, setDevOtp] = useState('');
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => { if (resendIn <= 0) return; const t = setTimeout(() => setResendIn(resendIn - 1), 1000); return () => clearTimeout(t); }, [resendIn]);

  const strength = [/.{8,}/, /[A-Za-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(f.password)).length;
  const phoneOk = /^[6-9]\d{9}$/.test(f.phone);

  async function sendOtp() {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ resendIn: number; devOtp?: string }>('/auth/otp/send', { method: 'POST', body: JSON.stringify({ email: f.email }) });
      setResendIn(r.resendIn); setDevOtp(r.devOtp ?? ''); setOtp(Array(6).fill('')); setStep(2);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  function details(e: FormEvent) {
    e.preventDefault();
    if (!phoneOk) return setErr('Enter a valid 10-digit mobile number');
    if (strength < 3) return setErr('Password must be 8+ characters with letters and numbers');
    sendOtp();
  }

  function setDigit(i: number, v: string) {
    const d = v.replace(/\D/g, '').slice(-1);
    const n = [...otp]; n[i] = d; setOtp(n);
    if (d && i < 5) boxes.current[i + 1]?.focus();
  }
  function onKey(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !otp[i] && i > 0) boxes.current[i - 1]?.focus();
    if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < 5) boxes.current[i + 1]?.focus();
  }
  function onPaste(e: ClipboardEvent) {
    const d = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (d.length) { e.preventDefault(); setOtp([...d.padEnd(6, ' ')].map((c) => c.trim())); boxes.current[Math.min(d.length, 5)]?.focus(); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    const code = otp.join('');
    if (code.length !== 6) return setErr('Enter the 6-digit code');
    setErr(''); setBusy(true);
    try { await register({ ...f, otp: code }); router.push('/shop'); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="mb-8 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.2em]">
        {['Your details', 'Verify email'].map((t, i) => (
          <div key={t} className="flex flex-1 items-center gap-3">
            <span className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs transition ${step > i ? 'border-black bg-black text-white' : 'border-neutral-300 text-neutral-400'}`}>{step > i + 1 ? '✓' : i + 1}</span>
            <span className={step > i ? '' : 'text-neutral-400'}>{t}</span>
            {i === 0 && <span className={`h-px flex-1 transition-colors ${step === 2 ? 'bg-black' : 'bg-neutral-200'}`} />}
          </div>
        ))}
      </div>

      {step === 1 ? (
        <form key="s1" onSubmit={details} className="animate-fade-up space-y-4">
          <h1 className="font-display text-4xl">Create account</h1>
          <p className="text-neutral-500">Join the club and get 10% off your first order.</p>
          <input className="input" placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          <input className="input" type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
          <div className="flex">
            <span className="flex items-center rounded-l-xl border border-r-0 border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-600">🇮🇳 +91</span>
            <input className="input rounded-l-none" inputMode="numeric" placeholder="10-digit mobile number" maxLength={10}
              value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} required />
          </div>
          <div>
            <div className="relative"><input className="input pr-12" type={showPw ? 'text' : 'password'} autoComplete="new-password" placeholder="Password (8+ chars, letters & numbers)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /><EyeToggle shown={showPw} onToggle={() => setShowPw(!showPw)} /></div>
            <div className="mt-2 flex gap-1">{[0, 1, 2, 3].map((i) => <div key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i < strength ? ['bg-red-400', 'bg-amber-400', 'bg-yellow-400', 'bg-green-500'][strength - 1] : 'bg-neutral-200'}`} />)}</div>
          </div>
          {err && <p className="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
          <button className="btn w-full py-4" disabled={busy}>{busy ? 'Sending code…' : 'Continue — email me a code'}</button>
          <p className="text-center text-sm">Already have an account? <Link href="/login" className="font-semibold text-brand-accent hover:underline">Login</Link></p>
        </form>
      ) : (
        <form key="s2" onSubmit={verify} className="animate-fade-up space-y-6">
          <div>
            <h1 className="font-display text-4xl">Verify your email</h1>
            <p className="mt-2 text-neutral-500">Enter the 6-digit code we emailed to <b className="text-neutral-900">{f.email}</b>. Check your spam folder if you don’t see it.
              <button type="button" onClick={() => { setStep(1); setErr(''); }} className="ml-2 text-sm text-brand-accent underline">Change</button></p>
          </div>
          <div className="flex justify-between gap-2" onPaste={onPaste}>
            {otp.map((d, i) => (
              <input key={i} ref={(el) => { boxes.current[i] = el; }} value={d} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1}
                onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => onKey(i, e)}
                className={`h-14 w-12 border-2 text-center text-xl font-semibold outline-none transition focus:border-black sm:w-14 ${d ? 'border-neutral-900' : 'border-neutral-200'}`} />
            ))}
          </div>
          {devOtp && (
            <p className="border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              <b>Development mode:</b> no email is sent. Your OTP is <button type="button" className="font-mono text-sm font-bold underline" onClick={() => setOtp(devOtp.split(''))}>{devOtp}</button> (click to fill).
            </p>
          )}
          {err && <p className="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
          <button className="btn w-full py-4" disabled={busy || otp.join('').length !== 6}>{busy ? 'Verifying…' : 'Verify & create account'}</button>
          <p className="text-center text-sm text-neutral-500">
            Didn’t get it? {resendIn > 0 ? <span>Resend in <b className="tabular-nums text-neutral-900">0:{String(resendIn).padStart(2, '0')}</b></span>
              : <button type="button" onClick={sendOtp} disabled={busy} className="font-semibold text-brand-accent underline">Resend code</button>}
          </p>
        </form>
      )}
    </div>
  );
}
