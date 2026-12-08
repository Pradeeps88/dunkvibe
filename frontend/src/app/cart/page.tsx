'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Guard from '@/components/Guard';
import ProductImage from '@/components/ProductImage';
import { api, inr } from '@/lib/api';
import { useAuth } from '@/lib/auth';

function Cart() {
  const { refreshCart } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const load = () => api<any[]>('/cart').then(setItems);
  useEffect(() => { load(); }, []);

  async function qty(variantId: string, quantity: number) {
    setErr('');
    try { await api('/cart', { method: 'POST', body: JSON.stringify({ variantId, quantity }) }); await load(); refreshCart(); }
    catch (e: any) { setErr(e.message); }
  }
  const subtotal = items.reduce((s, i) => s + i.variant.product.price * i.quantity, 0);
  const shipping = subtotal >= 999 || subtotal === 0 ? 0 : 79;

  if (!items.length) return <div className="p-16 text-center"><p>Your cart is empty.</p><Link href="/shop" className="btn mt-6">Start shopping</Link></div>;
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-3">
      <div className="space-y-4 md:col-span-2">
        <h1 className="font-display text-3xl">Your cart</h1>
        {err && <p className="text-sm text-red-600">{err}</p>}
        {items.map((i) => (
          <div key={i.id} className="card flex animate-fade-up gap-4">
            <div className="w-20 shrink-0 overflow-hidden rounded-xl md:w-24"><ProductImage p={i.variant.product} className="rounded" /></div>
            <div className="flex-1">
              <Link href={`/product/${i.variant.product.slug}`} className="font-semibold">{i.variant.product.name}</Link>
              <p className="text-sm text-neutral-500">Size {i.variant.size}</p>
              <div className="mt-3 flex items-center gap-3">
                <button className="h-8 w-8 rounded border" onClick={() => qty(i.variantId, i.quantity - 1)}>−</button>
                <span>{i.quantity}</span>
                <button className="h-8 w-8 rounded border" onClick={() => qty(i.variantId, i.quantity + 1)}>+</button>
                <button className="ml-4 text-sm text-neutral-500 underline" onClick={() => qty(i.variantId, 0)}>Remove</button>
              </div>
            </div>
            <div className="font-semibold">{inr(i.variant.product.price * i.quantity)}</div>
          </div>
        ))}
      </div>
      <div className="card h-fit space-y-2 md:sticky md:top-28">
        <h2 className="font-bold">Order summary</h2>
        <div className="flex justify-between text-sm"><span>Subtotal</span><span>{inr(subtotal)}</span></div>
        <div className="flex justify-between text-sm"><span>Shipping</span><span>{shipping ? inr(shipping) : 'FREE'}</span></div>
        <div className="flex justify-between border-t pt-2 font-bold"><span>Total</span><span>{inr(subtotal + shipping)}</span></div>
        <Link href="/checkout" className="btn mt-4 w-full">Checkout</Link>
      </div>
    </div>
  );
}
export default function Page() { return <Guard role="CUSTOMER"><Cart /></Guard>; }
