'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Guard from '@/components/Guard';
import ProductImage from '@/components/ProductImage';
import { ArrowIcon, BagIcon, ReturnIcon, ShieldIcon, TruckIcon } from '@/components/Icons';
import { api, inr } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const FREE_SHIPPING = 999;

function Cart() {
  const { refreshCart } = useAuth();
  const [items, setItems] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const load = () => api<any[]>('/cart').then(setItems);
  useEffect(() => { load(); }, []);

  async function qty(variantId: string, quantity: number) {
    setErr('');
    try { await api('/cart', { method: 'POST', body: JSON.stringify({ variantId, quantity }) }); await load(); refreshCart(); }
    catch (e: any) { setErr(e.message); }
  }
  if (!items) return <div className="mx-auto max-w-6xl space-y-4 px-4 py-12"><div className="skeleton h-10 w-48" /><div className="skeleton h-32" /><div className="skeleton h-32" /></div>;

  const subtotal = items.reduce((s, i) => s + i.variant.product.price * i.quantity, 0);
  const mrp = items.reduce((s, i) => s + i.variant.product.mrp * i.quantity, 0);
  const shipping = subtotal >= FREE_SHIPPING || subtotal === 0 ? 0 : 79;
  const left = Math.max(0, FREE_SHIPPING - subtotal);
  const count = items.reduce((s, i) => s + i.quantity, 0);

  if (!items.length) return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
      <span className="flex h-20 w-20 items-center justify-center bg-brand-soft text-brand-accent"><BagIcon width="36" height="36" strokeWidth="1.4" /></span>
      <h1 className="mt-6 font-display text-4xl">Your bag is empty</h1>
      <p className="mt-3 text-neutral-500">Looks like you haven&apos;t found your vibe yet. Fresh drops are waiting.</p>
      <Link href="/shop" className="btn btn-gold mt-8 px-9 py-4">Start shopping <ArrowIcon /></Link>
    </div>
  );
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-14">
      <p className="eyebrow">Checkout · Step 1 of 2</p>
      <h1 className="mt-3 font-display text-4xl md:text-6xl">Your bag <span className="text-neutral-300">({count})</span></h1>

      <div className="mt-8 grid gap-8 md:grid-cols-3">
        <div className="space-y-4 md:col-span-2">
          <div className="border border-neutral-200 p-4">
            <p className="text-sm font-semibold">{left > 0 ? <>Add <span className="text-brand-accent">{inr(left)}</span> more for <b>FREE shipping</b></> : <>🎉 You&apos;ve unlocked <b>FREE shipping</b></>}</p>
            <div className="mt-3 h-1.5 overflow-hidden bg-neutral-100"><div className="h-full bg-brand-gold transition-all duration-700" style={{ width: `${Math.min(100, (subtotal / FREE_SHIPPING) * 100)}%` }} /></div>
          </div>
          {err && <p className="bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
          {items.map((i) => {
            const pr = i.variant.product;
            return (
              <div key={i.id} className="flex animate-fade-up gap-4 border border-neutral-200 p-4 transition hover:border-neutral-400">
                <Link href={`/product/${pr.slug}`} className="w-24 shrink-0 overflow-hidden md:w-28"><ProductImage p={pr} /></Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/product/${pr.slug}`} className="line-clamp-2 font-semibold uppercase tracking-wide hover:text-brand-accent">{pr.name}</Link>
                      <p className="mt-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Size {i.variant.size}</p>
                    </div>
                    <div className="text-right"><div className="font-bold">{inr(pr.price * i.quantity)}</div>{pr.mrp > pr.price && <div className="text-xs text-neutral-400 line-through">{inr(pr.mrp * i.quantity)}</div>}</div>
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-4">
                    <div className="flex items-center border border-neutral-300">
                      <button aria-label="Decrease" className="h-9 w-9 transition hover:bg-neutral-100" onClick={() => qty(i.variantId, i.quantity - 1)}>−</button>
                      <span className="w-8 text-center text-sm font-bold">{i.quantity}</span>
                      <button aria-label="Increase" className="h-9 w-9 transition hover:bg-neutral-100" onClick={() => qty(i.variantId, i.quantity + 1)}>+</button>
                    </div>
                    <button className="text-xs font-bold uppercase tracking-wider text-neutral-400 transition hover:text-red-600" onClick={() => qty(i.variantId, 0)}>Remove</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="h-fit space-y-3 bg-brand-cream p-6 md:sticky md:top-28">
          <h2 className="text-xs font-bold uppercase tracking-[0.2em]">Order summary</h2>
          <div className="flex justify-between text-sm"><span>Total MRP</span><span>{inr(mrp)}</span></div>
          {mrp > subtotal && <div className="flex justify-between text-sm text-green-700"><span>Discount</span><span>−{inr(mrp - subtotal)}</span></div>}
          <div className="flex justify-between text-sm"><span>Shipping</span><span>{shipping ? inr(shipping) : <b className="text-green-700">FREE</b>}</span></div>
          <div className="flex justify-between border-t border-neutral-300 pt-3 text-lg font-bold"><span>Total</span><span>{inr(subtotal + shipping)}</span></div>
          {mrp > subtotal && <p className="bg-green-50 px-3 py-2 text-center text-xs font-bold text-green-700">You save {inr(mrp - subtotal)} on this order</p>}
          <Link href="/checkout" className="btn mt-2 w-full py-4">Proceed to checkout <ArrowIcon /></Link>
          <div className="grid grid-cols-3 gap-2 pt-3 text-center text-[10px] font-bold uppercase tracking-wider text-neutral-500">
            {[[ShieldIcon, 'Secure pay'], [ReturnIcon, '7-day returns'], [TruckIcon, 'Fast delivery']].map(([I, t]) => { const Icon = I as any; return <div key={t as string}><Icon className="mx-auto mb-1 text-brand-accent" width="22" height="22" />{t as string}</div>; })}
          </div>
        </div>
      </div>
    </div>
  );
}
export default function Page() { return <Guard role="CUSTOMER"><Cart /></Guard>; }
