'use client';
import { useEffect, useState } from 'react';
import StatusBadge from '@/components/StatusBadge';
import { api, inr, Order } from '@/lib/api';

function Account() {
  const [orders, setOrders] = useState<Order[]>([]);
  const load = () => api<Order[]>('/orders/mine').then(setOrders);
  useEffect(() => { load(); }, []);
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
            <ul className="mt-3 text-sm text-neutral-600">{o.items.map((i) => <li key={i.id}>{i.productName} ({i.size}) × {i.quantity} — {inr(i.price * i.quantity)}</li>)}</ul>
            <div className="mt-3 flex items-center justify-between">
              <span className="font-bold">Total {inr(o.total)} · {o.paymentMode}</span>
              {['PLACED', 'CONFIRMED'].includes(o.status) && <button onClick={() => cancel(o.id)} className="text-sm text-red-600 underline">Cancel order</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
export default function Page() { return <Account />; }
