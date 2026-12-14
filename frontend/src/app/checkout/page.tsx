'use client';
import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Guard from '@/components/Guard';
import { api, inr, Order } from '@/lib/api';
import { useAuth } from '@/lib/auth';

declare global { interface Window { Razorpay: any } }
type PendingOrder = Order & { payment?: { key: string; gatewayOrderId: string; amount: number; currency: string } };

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
  const [recoveryCallConsent, setRecoveryCallConsent] = useState(false);
  const [consentLoaded, setConsentLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ enabled: boolean; phone: string | null }>('/recovery/consent')
      .then((consent) => {
        if (!active) return;
        setRecoveryCallConsent(consent.enabled);
        const savedPhone = consent.phone;
        if (savedPhone) setF((current) => current.phone ? current : { ...current, phone: savedPhone });
        setConsentLoaded(true);
      })
      .catch((e: Error) => { if (active) setErr(e.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!consentLoaded) return;
    const timer = setTimeout(() => {
      const phone = f.phone.trim().replace(/[\s()-]/g, '');
      const validPhone = /^(?:\+?91)?[6-9]\d{9}$/.test(phone);
      api('/recovery/consent', {
        method: 'POST',
        body: JSON.stringify({
          enabled: recoveryCallConsent && validPhone,
          ...(recoveryCallConsent && validPhone ? { phone } : {}),
        }),
      }).catch((e: Error) => setErr(`Could not save your call preference: ${e.message}`));
    }, 500);
    return () => clearTimeout(timer);
  }, [consentLoaded, recoveryCallConsent, f.phone]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const phone = f.phone.trim().replace(/[\s()-]/g, '');
      await api('/recovery/consent', {
        method: 'POST',
        body: JSON.stringify({
          enabled: recoveryCallConsent,
          ...(recoveryCallConsent ? { phone } : {}),
        }),
      });
      const o = await api<PendingOrder>('/orders', { method: 'POST', body: JSON.stringify({ ...f, phone }) });
      if (!o.payment) { setDone(o); refreshCart(); setBusy(false); return; }
      await pay(o);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  async function pay(o: PendingOrder) {
    if (!(await loadRazorpay())) throw new Error('Could not load the payment window. Check your connection.');
    const cancel = () => api(`/orders/mine/${o.id}/cancel`, { method: 'PATCH' }).catch(() => {});
    let paymentFailed = false;
    const rzp = new window.Razorpay({
      key: o.payment!.key, order_id: o.payment!.gatewayOrderId, amount: o.payment!.amount, currency: o.payment!.currency,
      name: 'DUNK VIBES', description: `Order #${o.orderNo}`,
      prefill: { contact: f.phone },
      theme: { color: '#111111' },
      handler: async (r: any) => {
        try {
          const paid = await api<Order>(`/orders/mine/${o.id}/verify-payment`, { method: 'POST', body: JSON.stringify(r) });
          setDone(paid); refreshCart();
        } catch (e: any) { setErr(`${e.message}. If money was deducted, contact us with order #${o.orderNo}.`); }
        finally { setBusy(false); }
      },
      modal: {
        ondismiss: () => {
          if (!paymentFailed) {
            cancel();
            setErr('Payment cancelled. Your cart is still saved.');
          }
          setBusy(false);
        },
      },
    });
    rzp.on('payment.failed', async (r: any) => {
      paymentFailed = true;
      const failure = r?.error?.description || 'Payment failed. Please try again.';
      try {
        await api(`/orders/mine/${o.id}/payment-failed`, { method: 'POST' });
        setErr(failure);
      } catch (e: any) {
        setErr(`${failure} We could not save the payment follow-up: ${e.message}`);
      } finally {
        setBusy(false);
      }
    });
    rzp.open();
  }
  if (done) return (
    <div className="mx-auto max-w-lg p-16 text-center">
      <div className="text-5xl">✓</div>
      <h1 className="mt-4 text-2xl font-bold">Order placed!</h1>
      <p className="mt-2 text-neutral-600">Order #{done.orderNo} · {inr(done.total)}</p>
      <button className="btn mt-6" onClick={() => router.push('/account')}>View my orders</button>
    </div>
  );
  const field = (k: keyof typeof f, ph: string) => (
    <input className="input" placeholder={ph} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required />
  );
  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Shipping details</h1>
      {field('address', 'House no, street, area')}
      <div className="grid grid-cols-2 gap-3">{field('city', 'City')}{field('pincode', 'Pincode')}</div>
      {field('phone', 'Mobile number')}
      <label className="flex items-start gap-2 text-sm text-neutral-600">
        <input
          type="checkbox"
          className="mt-1"
          checked={recoveryCallConsent}
          onChange={(e) => setRecoveryCallConsent(e.target.checked)}
        />
        <span>
          Optional: I agree to one automated Hindi/Hinglish follow-up call if this cart is still unpurchased after 1 day or an online payment is still pending after 10 minutes.
        </span>
      </label>
      <div className="space-y-2">
        <div className="text-sm font-semibold">Payment</div>
        {[['COD', 'Cash on delivery'], ['PREPAID', 'Pay online — UPI, cards, netbanking, wallets']].map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 text-sm">
            <input type="radio" checked={f.paymentMode === v} onChange={() => setF({ ...f, paymentMode: v })} /> {l}
          </label>
        ))}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="btn w-full py-4" disabled={busy}>{busy ? 'Placing order…' : 'Place order'}</button>
    </form>
  );
}
export default function Page() { return <Guard role="CUSTOMER"><Checkout /></Guard>; }
