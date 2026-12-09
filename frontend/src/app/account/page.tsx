'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import StatusBadge from '@/components/StatusBadge';
import ProductImage from '@/components/ProductImage';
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
    </div>
  );
}
export default function Page() { return <Account />; }
