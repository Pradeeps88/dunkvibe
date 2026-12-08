'use client';
import { useEffect, useState } from 'react';
import Guard from '@/components/Guard';
import StatusBadge from '@/components/StatusBadge';
import { api, inr, Order } from '@/lib/api';
import { useAuth } from '@/lib/auth';

function Account() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const load = () => api<Order[]>('/orders/mine').then(setOrders);
  useEffect(() => { load(); }, []);
  async function cancel(id: string) {
    if (!confirm('Cancel this order?')) return;
    try { await api(`/orders/mine/${id}/cancel`, { method: 'PATCH' }); load(); } catch (e: any) { alert(e.message); }
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-bold">My account</h1>
      <p className="text-neutral-500">{user?.name} · {user?.email}</p>
      <h2 className="mt-8 text-lg font-semibold">Orders</h2>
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
export default function Page() { return <Guard role="CUSTOMER"><Account /></Guard>; }
