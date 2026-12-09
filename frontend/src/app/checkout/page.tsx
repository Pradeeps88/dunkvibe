'use client';
import { useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Guard from '@/components/Guard';
import { Address, api, inr, Order } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import DemoPayment from '@/components/DemoPayment';

const FREE_SHIPPING_ABOVE = 999, SHIPPING_FEE = 79; // keep in step with backend orders.controller.ts

declare global { interface Window { Razorpay: any } }
type PendingOrder = Order & { payment?: { demo?: boolean; key: string; gatewayOrderId: string; amount: number; currency: string } };

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((ok) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => ok(true); s.onerror = () => ok(false);
    document.body.appendChild(s);
  });
}

function Checkout() {
  const router = useRouter();
  const { refreshCart } = useAuth();
  const [f, setF] = useState({ address: '', city: '', pincode: '', phone: '', paymentMode: 'COD' });
  const [err, setErr] = useState('');
  const [done, setDone] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [payScreen, setPayScreen] = useState(false);
  const [estTotal, setEstTotal] = useState<number | null>(null);
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const [saved, setSaved] = useState<Address[]>([]);
  const [picked, setPicked] = useState<string>('');
  const pickAddress = (a: Address) => {
    setPicked(a.id);
    setF((cur) => ({ ...cur, address: [a.line1, a.line2, a.landmark && `near ${a.landmark}`, a.state].filter(Boolean).join(', '), city: a.city, pincode: a.pincode, phone: a.phone }));
  };
  useEffect(() => {
    api<Address[]>('/me/addresses').then((l) => { setSaved(l); const d = l.find((a) => a.isDefault) ?? l[0]; if (d) pickAddress(d); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [demo, setDemo] = useState<'upi' | 'card' | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    if (f.paymentMode === 'PREPAID') {
      // Show the payment screen right away; the order and Razorpay connect when a method is chosen.
      setPayScreen(true);
      api<any[]>('/cart').then((items) => {
        const sub = items.reduce((t, c) => t + c.variant.product.price * c.quantity, 0);
        setEstTotal(sub + (sub >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE));
      }).catch(() => {});
      return;
    }
    setBusy(true);
    try {
      const o = await api<PendingOrder>('/orders', { method: 'POST', body: JSON.stringify(f) });
      setDone(o); refreshCart();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function pay(upiOnly = false) {
    setErr(''); setBusy(true);
    let o = pending;
    if (!o) {
      try {
        o = await api<PendingOrder>('/orders', { method: 'POST', body: JSON.stringify(f) });
        setPending(o);
      } catch (e: any) { setErr(e.message); setBusy(false); return; }
    }
    if (!o.payment) { setErr('Online payment is not available right now. Please go back and choose Cash on delivery.'); setBusy(false); return; }
    // Demo gateway (server has PAYMENT_DEMO on and no Razorpay keys): simulated window, real order.
    if (o.payment.demo) { setDemo(upiOnly ? 'upi' : 'card'); setBusy(false); return; }
    if (!(await loadRazorpay())) { setErr('Could not load the payment window. Check your connection.'); setBusy(false); return; }
    const rzp = new window.Razorpay({
      key: o.payment!.key, order_id: o.payment!.gatewayOrderId, amount: o.payment!.amount, currency: o.payment!.currency,
      name: 'DUNK VIBES', description: `Order #${o.orderNo}`,
      prefill: { contact: f.phone },
      theme: { color: '#111111' },
      ...(upiOnly && {
        config: { display: {
          blocks: { upi: { name: 'Pay via UPI', instruments: [{ method: 'upi' }] } },
          sequence: ['block.upi'], preferences: { show_default_blocks: false },
        } },
      }),
      handler: async (r: any) => {
        try {
          const paid = await api<Order>(`/orders/mine/${o!.id}/verify-payment`, { method: 'POST', body: JSON.stringify(r) });
          setDone(paid); setPending(null); setPayScreen(false); refreshCart();
        } catch (e: any) { setErr(`${e.message}. If money was deducted, contact us with order #${o!.orderNo}.`); }
        finally { setBusy(false); }
      },
      modal: { ondismiss: () => { setErr('Payment not completed. Choose a method to try again.'); setBusy(false); } },
    });
    rzp.on('payment.failed', (r: any) => setErr(r?.error?.description || 'Payment failed. Please try again.'));
    rzp.open();
  }

  async function completeDemo() {
    const paid = await api<Order>(`/orders/mine/${pending!.id}/demo-pay`, { method: 'POST' });
    setDemo(null); setDone(paid); setPending(null); setPayScreen(false); refreshCart();
  }

  async function cancelPending() {
    if (pending) await api(`/orders/mine/${pending.id}/cancel`, { method: 'PATCH' }).catch(() => {});
    setPending(null); setPayScreen(false); setErr(pending ? 'Payment cancelled. Your cart is still saved.' : '');
  }
  if (done) return (
    <div className="mx-auto flex max-w-lg animate-fade-up flex-col items-center px-4 py-24 text-center">
      <span className="flex h-20 w-20 animate-pop items-center justify-center bg-brand-gold text-4xl font-bold text-black">✓</span>
      <p className="eyebrow mt-8">Order confirmed</p>
      <h1 className="mt-3 font-display text-4xl md:text-6xl">You&apos;re all <em>set.</em></h1>
      <p className="mt-4 text-neutral-600">Order <b>#{done.orderNo}</b> · {inr(done.total)}</p>
      <p className="mt-1 text-sm text-neutral-500">We&apos;ll dispatch within 24 hours. Delivery in 3–6 business days.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button className="btn px-8 py-4" onClick={() => router.push('/account')}>View my orders</button>
        <Link href="/shop" className="btn-outline px-8 py-4">Keep shopping</Link>
      </div>
    </div>
  );
  if (payScreen) return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 py-10">
      {demo && pending && <DemoPayment amount={pending.total} start={demo} onPay={completeDemo} onClose={() => setDemo(null)} />}
      <div className="w-full max-w-[440px] animate-fade-up rounded-2xl bg-[#111] px-7 py-10 text-center text-white shadow-[0_15px_40px_rgba(0,0,0,0.18)] md:px-8">
        <button type="button" onClick={cancelPending} aria-label="Back to shipping details"
          className="group -mt-4 mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-400 transition hover:text-white">
          <span className="inline-block rotate-180 transition group-hover:-translate-x-1">→</span> Back
        </button>
        <img src="/brand/logo-white.png" alt="DUNK VIBES" className="mx-auto h-16 w-auto" />
        <p className="mt-3 text-[11px] uppercase tracking-[0.3em] text-neutral-400">Style that speaks.</p>
        <h1 className="mt-8 text-xl font-semibold">Complete your payment</h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-400">
          You&apos;re one step away from your next favourite fit. Choose your preferred payment method.
        </p>
        <div className="mt-5 text-3xl font-bold text-[#e8cd8a]">{pending ? inr(pending.total) : estTotal !== null ? inr(estTotal) : '…'}</div>
        {pending && <p className="text-xs text-neutral-500">Order #{pending.orderNo}</p>}
        <div className="mt-7 flex flex-col gap-4">
          <button type="button" disabled={busy} onClick={() => pay(true)}
            className="flex items-center justify-center gap-3 rounded-full bg-[#c8a15a] p-4 text-[15px] font-bold text-[#111] transition duration-300 hover:-translate-y-1 hover:bg-white disabled:opacity-60">
            <UpiIcon /> Pay with UPI
          </button>
          <button type="button" disabled={busy} onClick={() => pay()}
            className="flex items-center justify-center gap-3 rounded-full border border-neutral-700 p-4 text-[15px] font-bold transition duration-300 hover:-translate-y-1 hover:border-[#c8a15a] hover:bg-[#252525] disabled:opacity-60">
            <CardIcon /> Cards, netbanking &amp; wallets
          </button>
        </div>
        <p className="mt-3 text-[11px] text-neutral-500">UPI works with GPay, PhonePe, Paytm, BHIM and any UPI app.</p>
        {err && <p className="mt-4 text-sm text-red-400">{err}</p>}
        <p className="mt-6 text-xs text-neutral-500"><span className="mr-1 text-[#c8a15a]">🔒</span>100% secure payments powered by Razorpay</p>
        <button type="button" onClick={cancelPending} className="mt-5 text-xs text-neutral-500 underline-offset-4 hover:text-white hover:underline">Cancel and go back</button>
        <p className="mt-6 text-[11px] tracking-wider text-neutral-600">© DUNK VIBES</p>
      </div>
    </div>
  );
  const field = (k: keyof typeof f, ph: string) => (
    <input className="input" placeholder={ph} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required />
  );
  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-4 px-4 py-10 md:py-14">
      <p className="eyebrow">Checkout · Step 2 of 2</p>
      <h1 className="font-display text-4xl md:text-5xl">Shipping details</h1>
      {saved.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm"><span className="font-semibold">Deliver to a saved address</span><Link href="/account/addresses" className="text-neutral-500 underline">Manage</Link></div>
          {saved.map((a) => (
            <button type="button" key={a.id} onClick={() => pickAddress(a)}
              className={`w-full border-2 p-3 text-left text-sm transition ${picked === a.id ? 'border-neutral-900 bg-neutral-50 ring-1 ring-neutral-900' : 'border-neutral-200 hover:border-neutral-400'}`}>
              <span className="font-semibold">{a.fullName}</span> <span className="ml-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase">{a.label}</span>
              <span className="mt-0.5 block text-neutral-600">{a.line1}, {a.city} – {a.pincode} · {a.phone}</span>
            </button>
          ))}
          <p className="pt-1 text-xs text-neutral-500">Or edit the details below for a different address.</p>
        </div>
      )}
      {field('address', 'House no, street, area')}
      <div className="grid grid-cols-2 gap-3">{field('city', 'City')}{field('pincode', 'Pincode')}</div>
      {field('phone', 'Mobile number')}
      <div className="space-y-2 pt-2">
        <div className="text-xs font-bold uppercase tracking-[0.2em]">Payment method</div>
        {[['PREPAID', 'Pay online', 'UPI, cards, netbanking & wallets'], ['COD', 'Cash on delivery', 'Pay when your order arrives']].map(([v, l, d]) => (
          <label key={v} className={`flex cursor-pointer items-center gap-3 border-2 p-4 text-sm transition ${f.paymentMode === v ? 'border-neutral-900 bg-brand-cream' : 'border-neutral-200 hover:border-neutral-400'}`}>
            <input type="radio" className="h-4 w-4 accent-neutral-900" checked={f.paymentMode === v} onChange={() => setF({ ...f, paymentMode: v })} />
            <span><span className="block font-bold">{l}</span><span className="text-xs text-neutral-500">{d}</span></span>
          </label>
        ))}
      </div>
      {err && <p className="bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
      <button className="btn w-full py-4" disabled={busy}>{busy ? 'Placing order…' : 'Place order'}</button>
    </form>
  );
}
export default function Page() { return <Guard role="CUSTOMER"><Checkout /></Guard>; }

function UpiIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M12 18h.01" /><path d="M9 8l3 3 3-3" /></svg>;
}
function CardIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>;
}
