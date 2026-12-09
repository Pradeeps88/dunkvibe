'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, PaymentMethod } from '@/lib/api';
import { useToast } from '@/components/Toast';
import { CardIcon, CloseIcon, ShieldIcon } from '@/components/Icons';

const BRANDS = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'];
const EMPTY = { type: 'UPI' as 'UPI' | 'CARD', upiId: '', cardBrand: 'Visa', cardLast4: '', cardExpiry: '', nameOnCard: '', isDefault: false };

export default function PaymentsPage() {
  const toast = useToast();
  const [list, setList] = useState<PaymentMethod[] | null>(null);
  const [f, setF] = useState<typeof EMPTY | null>(null);
  const [busy, setBusy] = useState(false);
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
  const expiry = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 4); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="font-display text-3xl">Payment methods</h1>
          <p className="mt-1 text-sm text-neutral-500">Save your UPI IDs and cards so you can pick them quickly when you pay.</p></div>
        <button className="btn" onClick={() => setF({ ...EMPTY })}>+ Add payment method</button>
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
        <ShieldIcon width="22" height="22" className="shrink-0" />
        <p>We never store your full card number or CVV. Only the card type, last 4 digits and expiry are saved, so you can recognise it. Payments are processed securely by Razorpay.</p>
      </div>

      {list === null ? <p className="mt-8 text-neutral-500">Loading…</p> : list.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center py-12 text-center">
          <CardIcon width="36" height="36" className="text-neutral-300" />
          <p className="mt-3 font-medium">No saved payment methods</p>
          <p className="text-sm text-neutral-500">Cash on delivery is always available at checkout.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {list.map((p) => (
            <div key={p.id} className={`relative flex min-h-[170px] flex-col justify-between overflow-hidden rounded-2xl p-5 text-white shadow-lg ${p.type === 'UPI' ? 'bg-gradient-to-br from-emerald-700 to-teal-900' : 'bg-gradient-to-br from-neutral-800 to-black'}`}>
              <div className="flex items-start justify-between">
                <span className="text-xs font-semibold uppercase tracking-[0.25em] opacity-80">{p.type === 'UPI' ? 'UPI' : p.cardBrand}</span>
                {p.isDefault && <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">Default</span>}
              </div>
              <div>
                {p.type === 'UPI' ? <div className="text-lg font-semibold">{p.upiId}</div> : (<>
                  <div className="font-mono text-lg tracking-[0.2em]">•••• •••• •••• {p.cardLast4}</div>
                  <div className="mt-1 flex justify-between text-xs opacity-80"><span>{p.nameOnCard || ' '}</span><span>Exp {p.cardExpiry}</span></div>
                </>)}
              </div>
              <div className="flex gap-4 border-t border-white/15 pt-3 text-xs font-semibold uppercase tracking-wider">
                {!p.isDefault && <button className="hover:underline" onClick={() => act(() => api(`/me/payment-methods/${p.id}/default`, { method: 'POST' }), 'Default payment method changed')}>Set default</button>}
                <button className="ml-auto text-red-300 hover:underline" onClick={() => confirm('Remove this payment method?') && act(() => api(`/me/payment-methods/${p.id}`, { method: 'DELETE' }), 'Payment method removed')}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {f && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setF(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Add payment method</h2>
              <button type="button" onClick={() => setF(null)} aria-label="Close"><CloseIcon /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-full bg-neutral-100 p-1">
              {(['UPI', 'CARD'] as const).map((t) => (
                <button type="button" key={t} onClick={() => setF({ ...f, type: t })}
                  className={`rounded-full py-2 text-sm font-medium transition ${f.type === t ? 'bg-white shadow' : 'text-neutral-500'}`}>{t === 'UPI' ? 'UPI ID' : 'Debit / Credit card'}</button>
              ))}
            </div>
            {f.type === 'UPI' ? (
              <input className="input" placeholder="yourname@okaxis" value={f.upiId} onChange={(e) => setF({ ...f, upiId: e.target.value })} required pattern="[\w.\-]{2,}@[a-zA-Z]{2,}" title="UPI ID like name@bank" />
            ) : (<>
              <select className="input" value={f.cardBrand} onChange={(e) => setF({ ...f, cardBrand: e.target.value })}>{BRANDS.map((b) => <option key={b}>{b}</option>)}</select>
              <div className="grid grid-cols-2 gap-3">
                <input className="input" placeholder="Last 4 digits" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" required value={f.cardLast4} onChange={(e) => setF({ ...f, cardLast4: e.target.value.replace(/\D/g, '') })} />
                <input className="input" placeholder="Expiry MM/YY" inputMode="numeric" pattern="(0[1-9]|1[0-2])/[0-9]{2}" required value={f.cardExpiry} onChange={(e) => setF({ ...f, cardExpiry: expiry(e.target.value) })} />
              </div>
              <input className="input" placeholder="Name on card (optional)" value={f.nameOnCard} onChange={(e) => setF({ ...f, nameOnCard: e.target.value })} />
              <p className="text-xs text-neutral-500">Enter only the last 4 digits. Never share your full card number or CVV with anyone.</p>
            </>)}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Make this my default</label>
            <button className="btn w-full" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
