'use client';
import { useEffect, useState } from 'react';
import { api, inr, Order } from '@/lib/api';
import StatusBadge from './StatusBadge';

const NEXT: Record<string, string[]> = { PLACED: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['SHIPPED', 'CANCELLED'], SHIPPED: ['DELIVERED'] };

export default function OrdersPanel() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState('');
  const load = () => api<Order[]>(`/orders${filter ? `?status=${filter}` : ''}`).then(setOrders);
  useEffect(() => { load(); }, [filter]); // eslint-disable-line

  async function update(id: string, status: string) {
    try { await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); load(); }
    catch (e: any) { alert(e.message); }
  }
  return (
    <div className="card overflow-x-auto">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold">Orders</h2>
        <select className="input max-w-[180px]" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All statuses</option>
          {['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <table className="w-full min-w-[760px]">
        <thead><tr><th className="th">Order</th><th className="th">Customer</th><th className="th">Items</th><th className="th">Total</th><th className="th">Status</th><th className="th">Action</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="td"><div className="font-semibold">#{o.orderNo}</div><div className="text-xs text-neutral-500">{new Date(o.createdAt).toLocaleString()}</div></td>
              <td className="td">{o.user?.name}<div className="text-xs text-neutral-500">{o.city} {o.pincode} · {o.phone}</div></td>
              <td className="td min-w-[220px] text-xs">{o.items.map((i) => <div key={i.id}>{i.productName} ({i.size}) × {i.quantity}</div>)}</td>
              <td className="td font-semibold">{inr(o.total)}<div className="text-xs font-normal">{o.paymentMode}</div></td>
              <td className="td"><StatusBadge s={o.status} /></td>
              <td className="td space-x-1">{(NEXT[o.status] ?? []).map((s) => (
                <button key={s} onClick={() => update(o.id, s)} className={`rounded px-2 py-1 text-xs font-semibold ${s === 'CANCELLED' ? 'bg-red-50 text-red-700' : 'bg-neutral-900 text-white'}`}>{s}</button>
              ))}</td>
            </tr>
          ))}
          {!orders.length && <tr><td className="td text-neutral-500" colSpan={6}>No orders.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
