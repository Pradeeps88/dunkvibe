'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import StatusBadge from '@/components/StatusBadge';
import ProductImage from '@/components/ProductImage';
import { api, inr, Order } from '@/lib/api';

function Account() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [recoveryPhone, setRecoveryPhone] = useState('');
  const [recoveryCallEnabled, setRecoveryCallEnabled] = useState(false);
  const [recoveryCallBusy, setRecoveryCallBusy] = useState(false);
  const [recoveryCallError, setRecoveryCallError] = useState('');
  const [paymentCalls, setPaymentCalls] = useState<boolean | null>(null);
  const [accountPhone, setAccountPhone] = useState<string | null>(null);
  const load = () => api<Order[]>('/orders/mine').then(setOrders);
  useEffect(() => {
    load();
    api<{ enabled: boolean; phone: string | null; paymentCalls: boolean; accountPhone: string | null }>('/recovery/consent').then((consent) => {
      setRecoveryCallEnabled(consent.enabled);
      setRecoveryPhone(consent.phone ?? '');
      setPaymentCalls(consent.paymentCalls);
      setAccountPhone(consent.accountPhone);
    }).catch((e: Error) => setRecoveryCallError(e.message));
  }, []);
  async function saveRecoveryCallPreference(enabled: boolean) {
    setRecoveryCallError('');
    setRecoveryCallBusy(true);
    try {
      const phone = recoveryPhone.trim().replace(/[\s()-]/g, '');
      await api('/recovery/consent', {
        method: 'POST',
        body: JSON.stringify({ enabled, ...(enabled ? { phone } : {}) }),
      });
      setRecoveryCallEnabled(enabled);
      if (!enabled) setRecoveryPhone('');
    } catch (e: any) {
      setRecoveryCallError(e.message);
    } finally {
      setRecoveryCallBusy(false);
    }
  }
  async function togglePaymentCalls(enabled: boolean) {
    setRecoveryCallError(''); setRecoveryCallBusy(true);
    try { await api('/recovery/payment-calls', { method: 'POST', body: JSON.stringify({ enabled }) }); setPaymentCalls(enabled); }
    catch (e: any) { setRecoveryCallError(e.message); }
    finally { setRecoveryCallBusy(false); }
  }
  async function cancel(id: string) {
    if (!confirm('Cancel this order?')) return;
    try { await api(`/orders/mine/${id}/cancel`, { method: 'PATCH' }); load(); } catch (e: any) { alert(e.message); }
  }
  return (
    <div>
      <h1 className="font-display text-3xl">My orders</h1>
      <p className="mt-1 text-sm text-neutral-500">Track, cancel or review everything you&apos;ve ordered.</p>
      {orders.length === 0 && <p className="mt-4 text-neutral-500">No orders yet.</p>}
      <div className="mt-4 space-y-4">
        {orders.map((o) => (
          <div key={o.id} className="card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><span className="font-semibold">#{o.orderNo}</span> <span className="text-sm text-neutral-500">{new Date(o.createdAt).toLocaleString()}</span></div>
              <StatusBadge s={o.status} />
            </div>
            <ul className="mt-4 space-y-3">{o.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3">
                <div className="w-14 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/5">
                  <ProductImage p={i.variant?.product ?? { name: i.productName, color: '#cccccc', imageUrl: null }} />
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  {i.variant ? <Link href={`/product/${i.variant.product.slug}`} className="line-clamp-1 font-medium hover:text-brand-accent">{i.productName}</Link> : <div className="line-clamp-1 font-medium">{i.productName}</div>}
                  <div className="text-neutral-500">Size {i.size} · Qty {i.quantity}</div>
                </div>
                <div className="text-sm font-semibold">{inr(i.price * i.quantity)}</div>
              </li>
            ))}</ul>
            <div className="mt-3 flex items-center justify-between">
              <span className="font-bold">Total {inr(o.total)} · {o.paymentMode}</span>
              {['PLACED', 'CONFIRMED'].includes(o.status) && <button onClick={() => cancel(o.id)} className="text-sm text-red-600 underline">Cancel order</button>}
            </div>
          </div>
        ))}
      </div>
      <section className="card mt-8 space-y-3">
        <h2 className="font-semibold">AI follow-up calls</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-50 p-4">
          <div className="min-w-0 text-sm">
            <div className="font-medium">Payment help calls</div>
            <p className="text-neutral-600">If an online payment fails and the items are still in your bag after 10 minutes, our assistant calls {accountPhone ? <b>{accountPhone}</b> : 'your registered mobile number'} once, in Hinglish.</p>
          </div>
          {paymentCalls !== null && (
            <button className={paymentCalls ? 'btn-outline' : 'btn'} disabled={recoveryCallBusy} onClick={() => togglePaymentCalls(!paymentCalls)}>
              {paymentCalls ? 'Turn off' : 'Turn on'}
            </button>
          )}
        </div>
        <div className="pt-2 text-sm font-medium">Cart reminder calls (optional)</div>
        <p className="text-sm text-neutral-600">
          One Hindi/Hinglish call if items sit in your bag for a day. Off unless you opt in.
        </p>
        {recoveryCallEnabled ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">Enabled for {recoveryPhone}</span>
            <button className="btn" disabled={recoveryCallBusy} onClick={() => saveRecoveryCallPreference(false)}>
              {recoveryCallBusy ? 'Saving…' : 'Turn off future calls'}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            <input className="input min-w-48 flex-1" placeholder="Indian mobile number" value={recoveryPhone} onChange={(e) => setRecoveryPhone(e.target.value)} />
            <button className="btn" disabled={recoveryCallBusy} onClick={() => saveRecoveryCallPreference(true)}>
              {recoveryCallBusy ? 'Saving…' : 'Opt in'}
            </button>
          </div>
        )}
        {recoveryCallError && <p className="text-sm text-red-600">{recoveryCallError}</p>}
      </section>
    </div>
  );
}
export default function Page() { return <Account />; }
