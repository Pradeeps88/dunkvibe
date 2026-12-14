'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, Category, Product } from '@/lib/api';
import ProductCard, { ProductSkeleton } from '@/components/ProductCard';
import { CloseIcon } from '@/components/Icons';
import { useToast } from '@/components/Toast';
import { SUBSECTIONS, matchesSub } from '@/lib/subsections';
import { taste } from '@/lib/taste';

function Shop() {
  const sp = useSearchParams();
  const router = useRouter();
  const [items, setItems] = useState<Product[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const category = sp.get('category') ?? '';
  const sort = sp.get('sort') ?? '';
  const q = sp.get('q') ?? '';
  const subs = SUBSECTIONS[category];
  const subSlug = sp.get('sub') ?? '';
  const activeSub = subs?.find((s) => s.slug === subSlug);
  const toast = useToast();

  useEffect(() => { api('/categories').then(setCats).catch(() => {}); }, []);
  useEffect(() => { taste.category(category); }, [category]);
  useEffect(() => {
    setItems(null);
    const qs = new URLSearchParams({ ...(category && { category }), ...(sort && { sort }), ...(q && { q }), limit: '48' });
    api(`/products?${qs}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [category, sort, q]);

  const set = (k: string, v: string) => { const n = new URLSearchParams(sp.toString()); v ? n.set(k, v) : n.delete(k); router.push(`/shop?${n}`, { scroll: false }); };
  const catName = cats.find((c) => c.slug === category)?.name;
  const title = q ? `Results for “${q}”` : activeSub && catName ? `${activeSub.name} ${catName}` : catName ?? 'All products';
  const shown = items && activeSub ? items.filter((p) => matchesSub(p, activeSub)) : items;
  const countIn = (s: NonNullable<typeof activeSub>) => (items ?? []).filter((p) => matchesSub(p, s)).length;

  return (
    <>
      <div className="relative overflow-hidden bg-brand text-white">
        <div className="pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 select-none font-display text-[22vw] leading-none text-white/[0.04] md:text-[16rem]">Vibes</div>
        <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-12 md:px-6 md:pb-14 md:pt-16">
          <p className="eyebrow animate-fade-up">Shop</p>
          <h1 className="mt-4 animate-fade-up font-display text-5xl [animation-delay:80ms] md:text-7xl">{title}</h1>
          {shown && <p className="mt-3 animate-fade-in text-sm text-white/60">{shown.length} {shown.length === 1 ? 'product' : 'products'} · Free shipping above ₹999</p>}
        </div>
      </div>
      <div className="sticky top-[calc(72px+env(safe-area-inset-top))] z-30 transition-[top] duration-300 ease-out [html[data-header-hidden]_&]:top-[env(safe-area-inset-top)] border-b border-neutral-100 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:px-6">
          {subs && !q && (
            <div className="no-scrollbar -mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" aria-label="Sub-sections">
              <button type="button" onClick={() => set('sub', '')} className={`chip shrink-0 py-2 ${activeSub ? '' : 'chip-active'}`}>All</button>
              {subs.map((s) => items && countIn(s) ? (
                <button key={s.slug} type="button" onClick={() => set('sub', activeSub?.slug === s.slug ? '' : s.slug)}
                  className={`chip flex shrink-0 items-center gap-1.5 py-2 ${activeSub?.slug === s.slug ? 'chip-active' : ''}`}>
                  {s.name}<span className="text-[10px] opacity-60">{countIn(s)}</span>
                </button>
              ) : (
                <button key={s.slug} type="button" onClick={() => toast(`${s.name} is coming soon`)} title="Coming soon"
                  className="chip flex shrink-0 items-center gap-2 py-2 text-neutral-400">
                  {s.name}<span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-neutral-500">Soon</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 md:ml-auto">
            {q && (
              <button onClick={() => set('q', '')} className="chip chip-active flex items-center gap-2 py-2">
                “{q}” <CloseIcon width="14" height="14" />
              </button>
            )}
            <select className="input w-auto rounded-full py-2.5 pl-5 font-medium" value={sort} onChange={(e) => set('sort', e.target.value)}>
              <option value="">Newest</option><option value="price_asc">Price ↑</option><option value="price_desc">Price ↓</option>
            </select>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 py-8 md:px-6">
        {shown && shown.length === 0 ? (
          <div className="animate-fade-up py-20 text-center"><div className="text-6xl">🧐</div><p className="mt-4 text-lg font-semibold">No products found</p><button className="btn mt-6" onClick={() => router.push('/shop')}>Clear filters</button></div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
            {shown ? shown.map((p, i) => <div key={p.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 12) * 50}ms` }}><ProductCard p={p} /></div>)
              : Array.from({ length: 8 }).map((_, i) => <ProductSkeleton key={i} />)}
          </div>
        )}
      </div>
    </>
  );
}
export default function Page() { return <Suspense><Shop /></Suspense>; }
