'use client';
<<<<<<< HEAD
import { useEffect, useState, FormEvent } from 'react';
=======
import { useEffect, useState } from 'react';
import Link from 'next/link';
>>>>>>> origin/main
import { useRouter } from 'next/navigation';
import Guard from '@/components/Guard';
import { Address, api, imgUrl, inr, Order, PaymentMethod } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import DemoPayment from '@/components/DemoPayment';
import AddressForm from '@/components/account/AddressForm';
import { CloseIcon, ShieldIcon } from '@/components/Icons';

const FREE_SHIPPING_ABOVE = 999, SHIPPING_FEE = 79; // keep in step with backend orders.controller.ts

declare global { interface Window { Razorpay: any } }
type PendingOrder = Order & { payment?: { demo?: boolean; key: string; gatewayOrderId: string; amount: number; currency: string } };
type CartLine = { id: string; quantity: number; variant: { size: string; product: { name: string; price: number; mrp: number; imageUrl?: string | null; color: string } } };
type Method = 'UPI' | 'ONLINE' | 'COD';

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((ok) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => ok(true); s.onerror = () => ok(false);
    document.body.appendChild(s);
  });
}
const oneLine = (a: Address) => [a.line1, a.line2, a.landmark && `near ${a.landmark}`, `${a.city}, ${a.state} – ${a.pincode}`].filter(Boolean).join(', ');

function Steps({ at }: { at: number }) {
  return (
    <ol className="flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] sm:gap-4">
      {['Bag', 'Address', 'Payment'].map((s, i) => (
        <li key={s} className="flex items-center gap-2 sm:gap-4">
          <span className={`flex items-center gap-2 ${i <= at ? 'text-neutral-900' : 'text-neutral-400'}`}>
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] ${i < at ? 'bg-emerald-600 text-white' : i === at ? 'bg-neutral-900 text-white' : 'border border-neutral-300'}`}>{i < at ? '✓' : i + 1}</span>{s}
          </span>
          {i < 2 && <span className={`h-px w-6 sm:w-14 ${i < at ? 'bg-emerald-600' : 'bg-neutral-300'}`} />}
        </li>
      ))}
    </ol>
  );
}

function Checkout() {
  const router = useRouter();
  const { refreshCart } = useAuth();
  const [cart, setCart] = useState<CartLine[] | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [upis, setUpis] = useState<PaymentMethod[]>([]);
  const [selId, setSelId] = useState('');
  const [picker, setPicker] = useState<'list' | 'add' | null>(null);
  const [tempSel, setTempSel] = useState('');
  const [method, setMethod] = useState<Method>('UPI');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
<<<<<<< HEAD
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
=======
  const [done, setDone] = useState<Order | null>(null);
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const [demo, setDemo] = useState<'upi' | 'card' | null>(null);
>>>>>>> origin/main

  useEffect(() => {
    api<CartLine[]>('/cart').then(setCart).catch(() => setCart([]));
    api<Address[]>('/me/addresses').then((l) => { setAddresses(l); setSelId((l.find((a) => a.isDefault) ?? l[0])?.id ?? ''); }).catch(() => setAddresses([]));
    api<PaymentMethod[]>('/me/payment-methods').then((l) => {
      setUpis(l.filter((p) => p.type === 'UPI'));
      const d = l.find((p) => p.isDefault); if (d) setMethod(d.type === 'UPI' ? 'UPI' : 'ONLINE');
    }).catch(() => {});
  }, []);

  const addr = addresses?.find((a) => a.id === selId) ?? null;
  const items = cart ?? [];
  const mrp = items.reduce((t, c) => t + Math.max(c.variant.product.mrp, c.variant.product.price) * c.quantity, 0);
  const subtotal = items.reduce((t, c) => t + c.variant.product.price * c.quantity, 0);
  const shipping = subtotal >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE;
  const total = subtotal + shipping;
  const count = items.reduce((t, c) => t + c.quantity, 0);

  const onAdded = (a: Address) => {
    setAddresses((l) => [a, ...(l ?? []).map((x) => (a.isDefault ? { ...x, isDefault: false } : x))]);
    dropPending(); setSelId(a.id); setPicker(null);
  };
  // An unpaid online order is tied to its address: cancel it if the address changes.
  function dropPending() {
    if (pending) api(`/orders/mine/${pending.id}/cancel`, { method: 'PATCH' }).catch(() => {});
    setPending(null);
  }

  async function createOrder(paymentMode: 'COD' | 'PREPAID') {
    const body = { address: `${addr!.fullName}, ${[addr!.line1, addr!.line2, addr!.landmark && `near ${addr!.landmark}`, addr!.state].filter(Boolean).join(', ')}`, city: addr!.city, pincode: addr!.pincode, phone: addr!.phone, paymentMode };
    return api<PendingOrder>('/orders', { method: 'POST', body: JSON.stringify(body) });
  }

  async function placeOrder() {
    setErr('');
    if (!addr) { setErr('Please add a delivery address first.'); return; }
    setBusy(true);
    try {
<<<<<<< HEAD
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
=======
      if (method === 'COD') {
        if (pending) { await api(`/orders/mine/${pending.id}/cancel`, { method: 'PATCH' }).catch(() => {}); setPending(null); }
        const o = await createOrder('COD'); setDone(o); refreshCart(); return;
      }
      let o = pending;
      if (!o) { o = await createOrder('PREPAID'); setPending(o); }
      if (!o.payment) { setErr('Online payment is not available right now. Please choose Cash on delivery.'); return; }
      if (o.payment.demo) { setDemo(method === 'UPI' ? 'upi' : 'card'); return; }
      if (!(await loadRazorpay())) { setErr('Could not load the payment window. Check your connection and try again.'); return; }
      const order = o;
      const rzp = new window.Razorpay({
        key: order.payment!.key, order_id: order.payment!.gatewayOrderId, amount: order.payment!.amount, currency: order.payment!.currency,
        name: 'DUNK VIBES', description: `Order #${order.orderNo}`, image: '/brand/mark-black.png',
        prefill: { contact: addr.phone, name: addr.fullName, ...(method === 'UPI' && upis[0]?.upiId ? { vpa: upis[0].upiId, method: 'upi' } : {}) },
        theme: { color: '#111111' },
        ...(method === 'UPI' && { config: { display: {
          blocks: { upi: { name: 'Pay via UPI', instruments: [{ method: 'upi' }] } }, sequence: ['block.upi'], preferences: { show_default_blocks: false },
        } } }),
        handler: async (r: any) => {
          try {
            const paid = await api<Order>(`/orders/mine/${order.id}/verify-payment`, { method: 'POST', body: JSON.stringify(r) });
            setDone(paid); setPending(null); refreshCart();
          } catch (e: any) { setErr(`${e.message}. If money was deducted, contact us with order #${order.orderNo}.`); }
        },
        modal: { ondismiss: () => setErr('Payment was not completed. Your order is saved — choose a method and try again.') },
      });
      rzp.on('payment.failed', (r: any) => setErr(r?.error?.description || 'Payment failed. Please try again.'));
      rzp.open();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function completeDemo() {
    const paid = await api<Order>(`/orders/mine/${pending!.id}/demo-pay`, { method: 'POST' });
    setDemo(null); setDone(paid); setPending(null); refreshCart();
>>>>>>> origin/main
  }

  if (done) return (
    <div className="mx-auto flex max-w-lg animate-fade-up flex-col items-center px-4 py-24 text-center">
      <span className="flex h-20 w-20 animate-pop items-center justify-center rounded-full bg-emerald-600 text-4xl font-bold text-white">✓</span>
      <p className="eyebrow mt-8">Order confirmed</p>
      <h1 className="mt-3 font-display text-4xl md:text-6xl">You&apos;re all <em>set.</em></h1>
      <p className="mt-4 text-neutral-600">Order <b>#{done.orderNo}</b> · {inr(done.total)} · {done.paymentMode === 'COD' ? 'Cash on delivery' : 'Paid online'}</p>
      {addr && <p className="mt-1 text-sm text-neutral-500">Delivering to {addr.fullName}, {addr.city} – {addr.pincode}</p>}
      <p className="mt-1 text-sm text-neutral-500">We&apos;ll dispatch within 24 hours. Delivery in 3–6 business days.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button className="btn px-8 py-4" onClick={() => router.push('/account')}>View my orders</button>
        <Link href="/shop" className="btn-outline px-8 py-4">Keep shopping</Link>
      </div>
    </div>
  );

  if (cart && cart.length === 0) return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="font-display text-4xl">Your bag is empty</h1>
      <p className="mt-3 text-neutral-500">Add something you love, then come back to check out.</p>
      <Link href="/shop" className="btn mt-8">Shop now</Link>
    </div>
  );

  const payLabel = method === 'COD' ? `Place order · ${inr(total)}` : `Pay ${inr(total)}`;
  const METHODS: { id: Method; title: string; sub: string; logos: string[] }[] = [
    { id: 'UPI', title: 'UPI', sub: 'Google Pay, PhonePe, Paytm, BHIM or any UPI app', logos: ['GPay', 'PhonePe', 'Paytm'] },
    { id: 'ONLINE', title: 'Cards, net banking & wallets', sub: 'Visa, Mastercard, RuPay, Amex, all major banks and wallets', logos: ['VISA', 'MC', 'RuPay'] },
    { id: 'COD', title: 'Cash on delivery', sub: 'Pay in cash or UPI when your order arrives', logos: [] },
  ];

  return (
<<<<<<< HEAD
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
=======
    <div className="bg-neutral-50 pb-16">
      {demo && pending && <DemoPayment amount={pending.total} start={demo} onPay={completeDemo} onClose={() => setDemo(null)} />}
      <div className="border-b border-neutral-200 bg-white py-5"><Steps at={addr ? 2 : 1} /></div>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pt-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          {/* 1. Address */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-3 text-lg font-semibold"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-900 text-xs text-white">1</span>Delivery address</h2>
              {addr && <button onClick={() => { setTempSel(selId); setPicker('list'); }} className="rounded-full border border-neutral-900 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider transition hover:bg-neutral-900 hover:text-white">Change</button>}
            </div>
            {addresses === null ? <p className="mt-4 text-sm text-neutral-500">Loading your addresses…</p> : addr ? (
              <div className="mt-4 rounded-xl bg-neutral-50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{addr.fullName}</span>
                  <span className="rounded bg-neutral-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">{addr.label}</span>
                  {addr.isDefault && <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Default</span>}
                </div>
                <p className="mt-1.5 break-words text-sm leading-relaxed text-neutral-600 [overflow-wrap:anywhere]">{oneLine(addr)}</p>
                <p className="mt-1 text-sm text-neutral-600">Mobile: <b className="text-neutral-900">{addr.phone}</b></p>
                <button onClick={() => setPicker('add')} className="mt-3 text-sm font-semibold text-neutral-900 underline-offset-4 hover:underline">+ Add a new address</button>
              </div>
            ) : (
              <div className="mt-4">
                <p className="mb-4 text-sm text-neutral-500">Where should we deliver? We&apos;ll save this address to your account for next time.</p>
                <AddressForm makeDefault onSaved={onAdded} />
              </div>
            )}
          </section>

          {/* 2. Payment */}
          <section className={`rounded-2xl border border-neutral-200 bg-white p-5 md:p-6 ${addr ? '' : 'pointer-events-none opacity-50'}`}>
            <h2 className="flex items-center gap-3 text-lg font-semibold"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-900 text-xs text-white">2</span>Payment method</h2>
            <div className="mt-4 space-y-3">
              {METHODS.map((m) => (
                <label key={m.id} className={`flex cursor-pointer gap-4 rounded-xl border-2 p-4 transition ${method === m.id ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 hover:border-neutral-400'}`}>
                  <input type="radio" name="pay" className="mt-1 h-4 w-4 accent-neutral-900" checked={method === m.id} onChange={() => setMethod(m.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{m.title}{m.id === 'UPI' && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">Fastest</span>}</span>
                      <span className="flex gap-1">{m.logos.map((l) => <span key={l} className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-neutral-600">{l}</span>)}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-neutral-500">{m.sub}</span>
                    {m.id === 'UPI' && method === 'UPI' && upis.length > 0 && (
                      <span className="mt-2 block text-xs text-neutral-600">Your saved UPI ID: <b>{upis[0].upiId}</b> <Link href="/account/payments" className="ml-1 underline">Manage</Link></span>
                    )}
                    {m.id === 'COD' && method === 'COD' && <span className="mt-2 block text-xs text-amber-700">Please keep exact change ready, or pay by UPI to the delivery partner.</span>}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs text-neutral-500"><ShieldIcon width="16" height="16" />Online payments open in Razorpay&apos;s secure window. We never see or store your card details.</p>
          </section>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 md:p-6">
            <h2 className="text-lg font-semibold">Order summary <span className="text-sm font-normal text-neutral-500">({count} item{count === 1 ? '' : 's'})</span></h2>
            <ul className="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
              {cart === null ? <li className="text-sm text-neutral-500">Loading…</li> : items.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <span className="h-16 w-14 shrink-0 overflow-hidden rounded-lg" style={{ background: c.variant.product.color }}>
                    {c.variant.product.imageUrl && <img src={imgUrl(c.variant.product.imageUrl)} alt="" className="h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="line-clamp-1 font-medium">{c.variant.product.name}</span>
                    <span className="block text-xs text-neutral-500">Size {c.variant.size} · Qty {c.quantity}</span>
                    <span className="font-semibold">{inr(c.variant.product.price * c.quantity)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <dl className="mt-5 space-y-2 border-t border-neutral-100 pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-neutral-500">Price (MRP)</dt><dd>{inr(mrp)}</dd></div>
              {mrp > subtotal && <div className="flex justify-between"><dt className="text-neutral-500">Discount</dt><dd className="text-emerald-700">−{inr(mrp - subtotal)}</dd></div>}
              <div className="flex justify-between"><dt className="text-neutral-500">Delivery</dt><dd>{shipping ? inr(shipping) : <span className="text-emerald-700">FREE</span>}</dd></div>
              {shipping > 0 && <p className="text-xs text-neutral-500">Add {inr(FREE_SHIPPING_ABOVE - subtotal)} more for free delivery.</p>}
              <div className="flex justify-between border-t border-dashed border-neutral-200 pt-3 text-base font-bold"><dt>Total</dt><dd>{inr(total)}</dd></div>
            </dl>
            {mrp - subtotal + (shipping ? 0 : SHIPPING_FEE) > 0 && (
              <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800">You save {inr(mrp - subtotal + (shipping ? 0 : SHIPPING_FEE))} on this order</p>
            )}
            {err && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
            <button onClick={placeOrder} disabled={busy || !addr || !cart} className="btn mt-5 w-full py-4">{busy ? 'Please wait…' : payLabel}</button>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[10px] font-medium uppercase tracking-wider text-neutral-500">
              <span>🔒<br />Secure payment</span><span>↩️<br />Easy returns</span><span>🚚<br />Fast delivery</span>
            </div>
          </div>
        </aside>
>>>>>>> origin/main
      </div>

      {picker && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setPicker(null)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl">{picker === 'list' ? 'Select delivery address' : 'Add a new address'}</h2>
              <button onClick={() => setPicker(null)} aria-label="Close"><CloseIcon /></button>
            </div>
            {picker === 'list' ? (<>
              <div className="space-y-3">
                {addresses?.map((a) => (
                  <label key={a.id} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-4 transition ${tempSel === a.id ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 hover:border-neutral-400'}`}>
                    <input type="radio" name="addr" className="mt-1 h-4 w-4 accent-neutral-900" checked={tempSel === a.id} onChange={() => setTempSel(a.id)} />
                    <span className="min-w-0 text-sm">
                      <span className="font-semibold">{a.fullName}</span> <span className="ml-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase">{a.label}</span>
                      <span className="mt-1 block break-words text-neutral-600 [overflow-wrap:anywhere]">{oneLine(a)}</span>
                      <span className="block text-neutral-600">Mobile: {a.phone}</span>
                    </span>
                  </label>
                ))}
              </div>
              <button onClick={() => setPicker('add')} className="mt-4 w-full rounded-xl border-2 border-dashed border-neutral-300 py-3 text-sm font-semibold transition hover:border-neutral-900">+ Add a new address</button>
              <button onClick={() => { if (tempSel !== selId) dropPending(); setSelId(tempSel); setPicker(null); }} className="btn mt-4 w-full">Deliver here</button>
            </>) : (
              <AddressForm onSaved={onAdded} onCancel={() => setPicker(addresses?.length ? 'list' : null)} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export default function Page() { return <Guard role="CUSTOMER"><Checkout /></Guard>; }
