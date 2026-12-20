'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api, inr, Product } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';
import ProductImage, { hasVideo } from '@/components/ProductImage';
import ProductCard from '@/components/ProductCard';
import Reveal from '@/components/Reveal';
import { taste } from '@/lib/taste';
import { canAdvise, FitProfile, loadFit, pickFor } from '@/lib/fit';
import { loadTees } from '@/lib/ghost';
import { isTee, teeKey } from '@/lib/tryon/catalog';
import { BagIcon, ReturnIcon, ShieldIcon, TruckIcon } from '@/components/Icons';

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, refreshCart } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const preSize = useSearchParams().get('size') ?? '';
  const [p, setP] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [err, setErr] = useState('');
  const [size, setSize] = useState('');
  const [hover, setHover] = useState(false);
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState<'' | 'cart' | 'buy'>('');
  const [tab, setTab] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [fit, setFit] = useState<FitProfile | null>(null); // this shopper's saved fit scan, if they did one
  useEffect(() => { setMounted(true); setFit(loadFit()); }, []);
  // tees with a 3D garment can be tried on with the camera
  const [arReady, setArReady] = useState(false);
  useEffect(() => { if (p && isTee(p)) loadTees().then((t) => setArReady(!!t[teeKey(p)])).catch(() => setArReady(false)); }, [p]);

  useEffect(() => {
    api<Product>(`/products/${slug}`).then((x) => {
      setP(x);
      taste.view(x);
      const scan = loadFit(), mine = scan && canAdvise(x) ? pickFor(x, scan).size : null;
      const want = [preSize, mine].find((s) => s && x.variants.some((v) => v.size === s && v.stock > 0));
      if (want) setSize(want); // the size they chose, or else the one their fit scan suggests
      api(`/products?category=${x.category.slug}&limit=5`).then((r) => setRelated(r.items.filter((i: Product) => i.id !== x.id).slice(0, 4)));
    }).catch((e) => setErr(e.message));
  }, [slug, preSize]);

  if (err) return <div className="p-20 text-center"><p className="text-lg">{err}</p><Link href="/shop" className="btn mt-6">Back to shop</Link></div>;
  if (!p) return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:grid-cols-2"><div className="skeleton aspect-[3/4]" />
      <div className="space-y-4"><div className="skeleton h-4 w-1/4" /><div className="skeleton h-10 w-3/4" /><div className="skeleton h-8 w-1/3" /><div className="skeleton h-12 w-full" /></div></div>
  );
  const v = p.variants.find((x) => x.size === size);
  const mine = fit && canAdvise(p) ? pickFor(p, fit) : null;
  const mineInStock = !!mine?.size && p.variants.some((x) => x.size === mine.size && x.stock > 0);
  const off = Math.round(((p.mrp - p.price) / p.mrp) * 100);

  async function add(buyNow = false) {
    if (!user) return router.push('/login');
    if (user.role !== 'CUSTOMER') return toast('Only customer accounts can shop', 'err');
    if (!v) { setShake(true); setTimeout(() => setShake(false), 500); return toast('Please select a size', 'err'); }
    setBusy(buyNow ? 'buy' : 'cart');
    try {
      const cart = await api<any[]>('/cart');
      const existing = cart.find((c) => c.variantId === v.id)?.quantity ?? 0;
      // Buy now: make sure this size is in the cart (without adding a duplicate), then go to checkout.
      if (!buyNow || existing === 0) await api('/cart', { method: 'POST', body: JSON.stringify({ variantId: v.id, quantity: existing + 1 }) });
      refreshCart();
      taste.addToBag(p!);
      if (buyNow) return router.push('/checkout');
      toast(`${p!.name} (${v.size}) added to cart`);
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
  }

  const actions = (
    <div className="flex gap-2.5 md:gap-3">
      <button onClick={() => add()} disabled={!!busy}
        className="btn h-12 flex-1 whitespace-nowrap border border-neutral-900 bg-white px-3 text-[11px] text-neutral-900 shadow-none hover:bg-neutral-900 hover:text-white md:h-14 md:px-6 md:text-xs">
        <BagIcon width="18" height="18" /> {busy === 'cart' ? 'Adding…' : 'Add to cart'}
      </button>
      <button onClick={() => add(true)} disabled={!!busy}
        className="btn h-12 flex-1 whitespace-nowrap px-3 text-[11px] md:h-14 md:px-6 md:text-xs">
        {busy === 'buy' ? 'Please wait…' : <>Buy now<span className="hidden sm:inline">&nbsp;· {inr(p.price)}</span></>}
      </button>
    </div>
  );

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-6 text-xs text-neutral-500 md:px-6">
        <Link href="/" className="hover:text-black">Home</Link> / <Link href={`/shop?category=${p.category.slug}`} className="hover:text-black">{p.category.name}</Link> / <span className="text-black">{p.name}</span>
      </div>
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-6 md:grid-cols-2 md:gap-14 md:px-6">
        <div className="animate-fade-in md:sticky md:top-28 md:self-start">
          <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} className="group relative overflow-hidden rounded-3xl bg-neutral-100 ring-1 ring-black/5">{off > 0 && <span className="absolute left-4 top-4 z-10 rounded-full bg-brand px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white">{off}% off</span>}<ProductImage p={p} playing={hover} className={hasVideo(p.imageUrl) ? '' : 'transition duration-700 group-hover:scale-105'} /></div>
        </div>
        <div className="animate-fade-in">
          <p className="eyebrow">{p.category.name}</p>
          <h1 className="mt-3 font-display text-3xl md:text-5xl">{p.name}</h1>
          <div className="mt-3 flex items-center gap-1 text-sm"><span className="text-amber-500">★★★★★</span><span className="text-neutral-500">4.8 · 120+ reviews</span></div>
          <div className="mt-5 flex items-baseline gap-3">
            <span className="text-3xl font-bold">{inr(p.price)}</span>
            <span className="text-lg text-neutral-400 line-through">{inr(p.mrp)}</span>
            <span className="bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">SAVE {inr(p.mrp - p.price)}</span>
          </div>
          <p className="mt-1 text-xs text-neutral-500">Inclusive of all taxes</p>

          <div className="mt-8">
            <div className="mb-3 flex justify-between text-sm"><span className="text-xs font-bold uppercase tracking-[0.2em]">Select size</span><Link href="/fit#size-guide" className="text-neutral-500 underline">Size guide</Link></div>
            <div className={`flex flex-wrap gap-2 ${shake ? 'animate-[pop_.4s]' : ''}`}>
              {p.variants.map((x) => (
                <button key={x.id} disabled={x.stock === 0} onClick={() => setSize(x.size)}
                  className={`h-12 min-w-14 rounded-xl border-2 px-3 text-sm font-bold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-30 ${size === x.size ? 'scale-105 border-black bg-black text-white shadow-lg' : 'border-neutral-200 hover:border-black'} ${shake && !size ? 'border-red-400' : ''}`}>
                  {x.size}
                </button>
              ))}
            </div>
            <div className="mt-2 h-5 text-sm">{v && (v.stock <= 5 ? <span className="animate-fade-in font-semibold text-brand-accent">🔥 Hurry! Only {v.stock} left</span> : <span className="animate-fade-in text-green-600">✓ In stock</span>)}</div>
          </div>

          {arReady && (
            <Link href={`/try-on?product=${p.slug}${size ? `&size=${size}` : ''}`} className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-neutral-950 px-5 py-4 text-sm text-white transition hover:bg-neutral-800">
              <span className="flex items-center gap-3"><svg viewBox="0 0 24 24" className="h-5 w-5 text-brand-gold" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><circle cx="12" cy="9" r="2.2" /><path d="M8.5 17c.6-2.4 2-3.6 3.5-3.6s2.9 1.2 3.5 3.6" /></svg><span><b>Try it on with your camera</b><span className="block text-xs text-white/60">Live 3D try-on · stays on your device</span></span></span>
              <span aria-hidden>→</span>
            </Link>
          )}

          {canAdvise(p) && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f4f1ec] px-5 py-4 text-sm">
              {mine ? (mine.size ? <span>Your fit scan suggests size <b>{mine.size}</b>{!mineInStock && ', which is out of stock'}.</span> : <span>Your measurements are outside our size range for this style.</span>)
                : <span>Not sure of your size? Scan yourself with your camera.</span>}
              {mine && mineInStock && size !== mine.size ? <button type="button" onClick={() => setSize(mine.size!)} className="font-semibold underline underline-offset-4">Choose {mine.size}</button>
                : <Link href="/fit" className="font-semibold underline underline-offset-4">{mine ? 'Scan again' : 'Find my size'}</Link>}
            </div>
          )}

          {/* Desktop: buttons inline. Phones get the pinned bar below, rendered at <body> level. */}
          <div className="mt-6 hidden md:block">{actions}</div>

          <div className="mt-8 grid grid-cols-3 gap-2 text-center text-xs">
            {[[TruckIcon, 'Free shipping ₹999+'], [ReturnIcon, '7-day returns'], [ShieldIcon, 'COD available']].map(([I, t]) => { const Icon = I as any; return (
              <div key={t as string} className="rounded-2xl border border-neutral-200 p-3"><Icon className="mx-auto text-brand-accent" /><div className="mt-1 font-medium">{t as string}</div></div>
            ); })}
          </div>

          <div className="mt-8">
            <div className="flex gap-6 border-b">{['Details', 'Fabric & care', 'Shipping'].map((t, i) => (
              <button key={t} onClick={() => setTab(i)} className={`-mb-px border-b-2 pb-3 text-xs font-bold uppercase tracking-wider transition ${tab === i ? 'border-brand-gold' : 'border-transparent text-neutral-400 hover:text-black'}`}>{t}</button>
            ))}</div>
            <div key={tab} className="animate-fade-in pt-4 text-sm leading-relaxed text-neutral-600">
              {tab === 0 && <>{p.description}{(p.fabric || p.fit) && <ul className="mt-4 space-y-1">{p.fabric && <li><b className="text-neutral-900">Fabric:</b> {p.fabric}</li>}{p.fit && <li><b className="text-neutral-900">Fit:</b> {p.fit}</li>}</ul>}</>}
              {tab === 1 && 'Premium combed cotton. Machine wash cold inside-out, do not bleach, tumble dry low, iron on reverse.'}
              {tab === 2 && 'Dispatched within 24 hours. Delivered in 3–6 business days across India. Free shipping on orders above ₹999.'}
            </div>
          </div>
        </div>
      </div>
      {related.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-12 md:px-6">
          <Reveal><p className="eyebrow">Complete the fit</p><h2 className="mt-3 font-display text-3xl md:text-5xl">You may also like</h2></Reveal>
          <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-6">{related.map((r, i) => <Reveal key={r.id} delay={i * 80}><ProductCard p={r} /></Reveal>)}</div>
        </section>
      )}
      {/* Phones: pinned buy bar. Rendered directly under <body> so no part of the page (for example
          the animated "You may also like" cards) can ever be drawn on top of it, in any browser. */}
      <div className="h-24 md:hidden" aria-hidden />
      {mounted && createPortal(
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white px-4 pt-3 shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.15)] [padding-bottom:max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
          <div className="mx-auto max-w-xl">{actions}</div>
        </div>,
        document.body,
      )}
    </>
  );
}
