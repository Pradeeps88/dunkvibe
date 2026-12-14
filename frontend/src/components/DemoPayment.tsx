'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { inr } from '@/lib/api';
import { useScrollLock } from '@/hooks/useScrollLock';

type Tab = 'upi' | 'card' | 'netbanking';

/**
 * Simulated payment window used while the server runs in PAYMENT_DEMO mode (no Razorpay keys).
 * The order is real; the payment is not. Card/UPI details typed here are never sent anywhere.
 */
export default function DemoPayment({ amount, start, onPay, onClose }: { amount: number | null; start: Tab; onPay: () => Promise<void>; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(start);
  const [step, setStep] = useState<'form' | 'processing' | 'result'>('form');
  const [upi, setUpi] = useState('');
  const [card, setCard] = useState({ number: '', expiry: '', cvv: '', name: '' });
  const [bank, setBank] = useState('');
  const [error, setError] = useState('');
  useScrollLock(true);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setStep('processing'); setError('');
    setTimeout(() => onPay().catch((err) => { setError(err.message); setStep('result'); }), 1500);
  };

  const tabs: [Tab, string][] = [['upi', 'UPI'], ['card', 'Card'], ['netbanking', 'Netbanking']];
  const input = 'w-full rounded-md border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-[#111]';

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/60 p-4 backdrop-blur-sm">
      <div className="m-auto w-full max-w-[400px] animate-fade-up overflow-hidden rounded-xl bg-white text-neutral-900 shadow-2xl">
        {/* header */}
        <div className="flex items-center justify-between bg-[#111] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <img src="/brand/mark-white.png" alt="" className="h-8 w-8 object-contain" />
            <div>
              <div className="text-sm font-semibold">DUNK VIBES</div>
              <div className="text-[11px] text-neutral-400">Secure checkout</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-lg font-bold text-[#e8cd8a]">{amount !== null ? inr(amount) : '…'}</div>
            <button onClick={onClose} className="text-[11px] text-neutral-400 hover:text-white">✕ Close</button>
          </div>
        </div>
        <div className="bg-amber-100 px-5 py-2 text-center text-[11px] font-semibold text-amber-900">
          TEST MODE · no money will be charged and nothing you enter is sent
        </div>

        {step === 'form' && (
          <form onSubmit={submit} className="p-5">
            <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-neutral-100 p-1 text-xs font-semibold">
              {tabs.map(([t, l]) => (
                <button key={t} type="button" onClick={() => setTab(t)}
                  className={`rounded-md py-2 transition ${tab === t ? 'bg-white shadow' : 'text-neutral-500'}`}>{l}</button>
              ))}
            </div>

            {tab === 'upi' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-semibold">
                  {['GPay', 'PhonePe', 'Paytm', 'BHIM'].map((a) => (
                    <button key={a} type="button" onClick={() => setUpi(`yourname@${a.toLowerCase()}`)}
                      className="rounded-md border border-neutral-200 py-3 transition hover:border-[#111]">{a}</button>
                  ))}
                </div>
                <label className="block text-xs font-semibold text-neutral-500">Or enter UPI ID</label>
                <input className={input} placeholder="example@upi" value={upi} onChange={(e) => setUpi(e.target.value)}
                  pattern="[\w.\-]{2,}@[a-zA-Z]{2,}" title="Enter a UPI ID like name@bank" required />
              </div>
            )}

            {tab === 'card' && (
              <div className="space-y-3">
                <input className={input} placeholder="Card number" inputMode="numeric" maxLength={19} value={card.number}
                  onChange={(e) => setCard({ ...card, number: e.target.value.replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ') })} required />
                <div className="grid grid-cols-2 gap-3">
                  <input className={input} placeholder="MM / YY" maxLength={5} value={card.expiry}
                    onChange={(e) => setCard({ ...card, expiry: e.target.value.replace(/\D/g, '').replace(/^(\d{2})(\d)/, '$1/$2') })} required />
                  <input className={input} placeholder="CVV" type="password" inputMode="numeric" maxLength={4} value={card.cvv}
                    onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} required />
                </div>
                <input className={input} placeholder="Name on card" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} required />
              </div>
            )}

            {tab === 'netbanking' && (
              <div className="grid grid-cols-2 gap-2 text-sm">
                {['SBI', 'HDFC', 'ICICI', 'Axis', 'Kotak', 'Other banks'].map((b) => (
                  <label key={b} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 transition ${bank === b ? 'border-[#111] bg-neutral-50' : 'border-neutral-200'}`}>
                    <input type="radio" name="bank" checked={bank === b} onChange={() => setBank(b)} required /> {b}
                  </label>
                ))}
              </div>
            )}

            <button className="mt-5 w-full rounded-full bg-[#111] py-3.5 text-sm font-bold text-white transition hover:bg-[#c8a15a] hover:text-[#111]">
              Pay {amount !== null ? inr(amount) : ''}
            </button>
            <p className="mt-3 text-center text-[11px] text-neutral-400">🔒 Secured by Razorpay</p>
          </form>
        )}

        {step === 'processing' && (
          <div className="flex flex-col items-center gap-4 p-12">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-[#c8a15a]" />
            <p className="text-sm font-semibold">Processing payment…</p>
          </div>
        )}

        {step === 'result' && (
          <div className="p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-2xl text-red-600">!</div>
            <h3 className="mt-4 font-semibold">Payment failed</h3>
            <p className="mt-2 text-sm text-neutral-500">{error}</p>
            <button onClick={() => setStep('form')} className="mt-6 w-full rounded-full bg-[#111] py-3 text-sm font-bold text-white transition hover:bg-[#c8a15a] hover:text-[#111]">Try again</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
