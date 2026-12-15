'use client';
import { FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, PaymentMethod } from '@/lib/api';
import { useToast } from '@/components/Toast';
import { CheckIcon, CloseIcon, ShieldIcon } from '@/components/Icons';
import { useScrollLock } from '@/hooks/useScrollLock';

const BRANDS = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'] as const;
const SKIN: Record<string, string> = {
  Visa: 'from-[#1a1f71] via-[#2a3a9e] to-[#0e1240]',
  Mastercard: 'from-[#1c1c1c] via-[#3a2a1a] to-[#0a0a0a]',
  RuPay: 'from-[#0b5d4b] via-[#127a5f] to-[#06392e]',
  Amex: 'from-[#2e77bb] via-[#4a94d4] to-[#1b4f80]',
  Other: 'from-neutral-700 via-neutral-800 to-black',
};
const UPI_APPS: [RegExp, string][] = [[/@ok(axis|hdfcbank|icici|sbi)$/, 'Google Pay'], [/@ybl$|@ibl$|@axl$/, 'PhonePe'], [/@paytm$|@pt(yes|axis|hdfc|sbi)$/, 'Paytm'], [/@apl$|@yapl$/, 'Amazon Pay']];
const upiApp = (id = '') => UPI_APPS.find(([r]) => r.test(id))?.[1] ?? 'UPI';
const EMPTY = { type: 'UPI' as 'UPI' | 'CARD', upiId: '', cardBrand: 'Visa', cardLast4: '', cardExpiry: '', nameOnCard: '', isDefault: false };

function BrandMark({ brand }: { brand: string }) {
  if (brand === 'Mastercard') return <span className="flex"><span className="h-7 w-7 rounded-full bg-[#eb001b]" /><span className="-ml-3 h-7 w-7 rounded-full bg-[#f79e1b]/90" /></span>;
  if (brand === 'Visa') return <span className="text-2xl font-black italic tracking-tight">VISA</span>;
  if (brand === 'RuPay') return <span className="text-xl font-black italic">Ru<span className="text-orange-400">Pay</span></span>;
  if (brand === 'Amex') return <span className="border border-white/80 px-1.5 text-sm font-black tracking-widest">AMEX</span>;
  return <span className="text-sm font-semibold uppercase tracking-widest">Card</span>;
}

function CardFace({ brand, last4, expiry, name, badge }: { brand: string; last4?: string | null; expiry?: string | null; name?: string | null; badge?: React.ReactNode }) {
  return (
    <div className={`relative aspect-[1.586] w-full overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-xl ${SKIN[brand] ?? SKIN.Other}`}>
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-white/5" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <div className="h-8 w-11 rounded-md bg-gradient-to-br from-yellow-200 via-yellow-400 to-yellow-600 shadow-inner">
            <div className="m-1.5 h-5 rounded-sm border border-yellow-700/40" />
          </div>
          {badge}
        </div>
        <div className="font-mono text-lg tracking-[0.18em] sm:text-xl">•••• •••• •••• {last4 || '••••'}</div>
        <div className="flex items-end justify-between">
          <div className="min-w-0">
            <div className="text-[9px] uppercase tracking-widest opacity-60">Card holder</div>
            <div className="truncate text-sm font-medium uppercase tracking-wide">{name || 'Your name'}</div>
          </div>
          <div className="mx-3 shrink-0">
            <div className="text-[9px] uppercase tracking-widest opacity-60">Expires</div>
            <div className="text-sm font-medium">{expiry || 'MM/YY'}</div>
          </div>
          <BrandMark brand={brand} />
        </div>
      </div>
    </div>
  );
}

const Badge = () => <span className="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider backdrop-blur">★ Default</span>;

export default function PaymentsPage() {
  const toast = useToast();
  const [list, setList] = useState<PaymentMethod[] | null>(null);
  const [f, setF] = useState<typeof EMPTY | null>(null);
  const [busy, setBusy] = useState(false);
  useScrollLock(!!f);
  const load = () => api<PaymentMethod[]>('/me/payment-methods').then(setList);
  useEffect(() => { load(); }, []);

  async function save(e: FormEvent) {
    e.preventDefault(); if (!f) return; setBusy(true);
    const body = f.type === 'UPI' ? { type: 'UPI', upiId: f.upiId.trim(), isDefault: f.isDefault }
      : { type: 'CARD', cardBrand: f.cardBrand, cardLast4: f.cardLast4, cardExpiry: f.cardExpiry, nameOnCard: f.nameOnCard || undefined, isDefault: f.isDefault };
    try { await api('/me/payment-methods', { method: 'POST', body: JSON.stringify(body) }); toast('Payment method saved'); setF(null); load(); }
    catch (err: any) { toast(err.message, 'err'); } finally { setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); toast(msg); load(); } catch (err: any) { toast(err.message, 'err'); }
  }
  const makeDefault = (id: string) => act(() => api(`/me/payment-methods/${id}/default`, { method: 'POST' }), 'Default payment method updated');
  const remove = (id: string) => confirm('Remove this payment method?') && act(() => api(`/me/payment-methods/${id}`, { method: 'DELETE' }), 'Payment method removed');
  const expiry = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 4); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };

  const upis = list?.filter((p) => p.type === 'UPI') ?? [];
  const cards = list?.filter((p) => p.type === 'CARD') ?? [];
  const addTile = (type: 'UPI' | 'CARD', label: string, sub: string) => (
    <button onClick={() => setF({ ...EMPTY, type })}
      className="group flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-neutral-300 p-5 text-center transition hover:border-neutral-900 hover:bg-neutral-50">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-neutral-900 text-2xl leading-none text-white transition group-hover:scale-110">+</span>
      <span className="font-semibold">{label}</span><span className="text-xs text-neutral-500">{sub}</span>
    </button>
  );
  const Actions = ({ p }: { p: PaymentMethod }) => (
    <div className="mt-3 flex items-center justify-between px-1 text-sm">
      {p.isDefault ? <span className="flex items-center gap-1.5 font-medium text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500" />Used first at checkout</span>
        : <button className="font-medium underline-offset-4 hover:underline" onClick={() => makeDefault(p.id)}>Make default</button>}
      <button className="text-neutral-500 transition hover:text-red-600" onClick={() => remove(p.id)}>Remove</button>
    </div>
  );

  return (
    <div>
      <h1 className="font-display text-3xl">Payment methods</h1>
      <p className="mt-1 text-sm text-neutral-500">Save your favourite ways to pay for a faster, one-tap checkout.</p>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[['🔒', '100% secure', 'Encrypted by Razorpay'], ['⚡', 'Faster checkout', 'Pick a saved method'], ['🛡️', 'No card data stored', 'Only last 4 digits']].map(([i, t, s]) => (
          <div key={t} className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-lg">{i}</span>
            <div><div className="text-sm font-semibold">{t}</div><div className="text-xs text-neutral-500">{s}</div></div>
          </div>
        ))}
      </div>

      {list === null ? <p className="mt-10 text-neutral-500">Loading…</p> : (<>
        <section className="mt-10">
          <div className="mb-4 flex items-baseline justify-between"><h2 className="text-lg font-semibold">UPI</h2><span className="text-xs text-neutral-500">{upis.length} saved</span></div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {upis.map((p) => (
              <div key={p.id}>
                <div className="relative flex min-h-[150px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-700 to-cyan-900 p-5 text-white shadow-xl">
                  <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10" />
                  <div className="relative flex items-start justify-between">
                    <span className="rounded-lg bg-white px-2 py-1 text-xs font-black italic tracking-tight text-emerald-800">UPI<span className="text-orange-500">▶</span></span>
                    {p.isDefault && <Badge />}
                  </div>
                  <div className="relative">
                    <div className="text-[10px] uppercase tracking-widest opacity-70">{upiApp(p.upiId ?? '')}</div>
                    <div className="truncate text-lg font-semibold">{p.upiId}</div>
                  </div>
                </div>
                <Actions p={p} />
              </div>
            ))}
            {addTile('UPI', 'Add UPI ID', 'Google Pay, PhonePe, Paytm & more')}
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Saved cards</h2><span className="text-xs text-neutral-500">{cards.length} saved</span></div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((p) => (
              <div key={p.id}>
                <CardFace brand={p.cardBrand ?? 'Other'} last4={p.cardLast4} expiry={p.cardExpiry} name={p.nameOnCard} badge={p.isDefault ? <Badge /> : null} />
                <Actions p={p} />
              </div>
            ))}
            {addTile('CARD', 'Add debit / credit card', 'Visa, Mastercard, RuPay, Amex')}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-lg font-semibold">Other ways to pay at checkout</h2>
          <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            {[['💵', 'Cash on delivery', 'Pay in cash or UPI when your order arrives'], ['🏦', 'Net banking', 'All major Indian banks supported'], ['👛', 'Wallets', 'Paytm, PhonePe, Amazon Pay, Mobikwik'], ['🗓️', 'EMI & Pay later', 'On eligible cards and apps, chosen at payment']].map(([i, t, s]) => (
              <div key={t} className="flex items-center gap-4 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-lg">{i}</span>
                <div className="flex-1"><div className="text-sm font-semibold">{t}</div><div className="text-xs text-neutral-500">{s}</div></div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Available</span>
              </div>
            ))}
          </div>
        </section>
      </>)}

      <p className="mt-8 flex items-center gap-2 text-xs text-neutral-500"><ShieldIcon width="16" height="16" />We never store your full card number or CVV. Payments are processed securely by Razorpay.</p>

      {f && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setF(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[94vh] supports-[height:100dvh]:max-h-[94dvh] [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))] sm:[padding-bottom:1.5rem] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">{f.type === 'UPI' ? 'Add UPI ID' : 'Add a card'}</h2>
              <button type="button" onClick={() => setF(null)} aria-label="Close"><CloseIcon /></button>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-full bg-neutral-100 p-1">
              {(['UPI', 'CARD'] as const).map((t) => (
                <button type="button" key={t} onClick={() => setF({ ...f, type: t })}
                  className={`rounded-full py-2 text-sm font-medium transition ${f.type === t ? 'bg-white shadow' : 'text-neutral-500'}`}>{t === 'UPI' ? 'UPI ID' : 'Debit / Credit card'}</button>
              ))}
            </div>
            {f.type === 'UPI' ? (<>
              <input className="input" placeholder="yourname@okaxis" value={f.upiId} autoFocus onChange={(e) => setF({ ...f, upiId: e.target.value })} required pattern="[\w.\-]{2,}@[a-zA-Z]{2,}" title="UPI ID like name@bank" />
              <p className="text-xs text-neutral-500">Find your UPI ID in your Google Pay, PhonePe or Paytm app under your profile.{f.upiId.includes('@') && <> Detected: <b>{upiApp(f.upiId.toLowerCase())}</b></>}</p>
            </>) : (<>
              <CardFace brand={f.cardBrand} last4={f.cardLast4} expiry={f.cardExpiry} name={f.nameOnCard} />
              <div className="flex flex-wrap gap-2">
                {BRANDS.map((b) => <button type="button" key={b} onClick={() => setF({ ...f, cardBrand: b })} className={`chip ${f.cardBrand === b ? 'chip-active' : ''}`}>{b}</button>)}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input className="input" placeholder="Last 4 digits" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" required value={f.cardLast4} onChange={(e) => setF({ ...f, cardLast4: e.target.value.replace(/\D/g, '') })} />
                <input className="input" placeholder="Expiry MM/YY" inputMode="numeric" pattern="(0[1-9]|1[0-2])/[0-9]{2}" required value={f.cardExpiry} onChange={(e) => setF({ ...f, cardExpiry: expiry(e.target.value) })} />
              </div>
              <input className="input" placeholder="Name on card (optional)" value={f.nameOnCard} onChange={(e) => setF({ ...f, nameOnCard: e.target.value })} />
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Enter only the last 4 digits. DUNK VIBES will never ask for your full card number, CVV or OTP.</p>
            </>)}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Use this first at checkout</label>
            <button className="btn-pill w-full" disabled={busy}><span className="btn-pill-icon"><CheckIcon /></span>{busy ? 'Saving…' : 'Save securely'}</button>
          </form>
        </div>,
        document.body,
      )}
    </div>
  );
}
