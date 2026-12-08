'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, Category, Product } from '@/lib/api';
import ProductCard, { ProductSkeleton } from '@/components/ProductCard';
import { SearchIcon } from '@/components/Icons';

function Shop() {
  const sp = useSearchParams();
  const router = useRouter();
  const [items, setItems] = useState<Product[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const category = sp.get('category') ?? '';
  const sort = sp.get('sort') ?? '';
  const q = sp.get('q') ?? '';

  useEffect(() => { api('/categories').then(setCats).catch(() => {}); }, []);
  useEffect(() => {
    setItems(null);
    const qs = new URLSearchParams({ ...(category && { category }), ...(sort && { sort }), ...(q && { q }), limit: '48' });
    api(`/products?${qs}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [category, sort, q]);

  const set = (k: string, v: string) => { const n = new URLSearchParams(sp.toString()); v ? n.set(k, v) : n.delete(k); router.push(`/shop?${n}`, { scroll: false }); };
  const title = q ? `Results for “${q}”` : cats.find((c) => c.slug === category)?.name ?? 'All products';

  return (
    <>
      <div className="bg-gradient-to-b from-brand-soft to-white">
        <div className="mx-auto max-w-7xl px-4 pb-6 pt-10 md:px-6 md:pt-14">
          <p className="animate-fade-up text-xs font-bold uppercase tracking-[0.25em] text-brand-accent">Shop</p>
          <h1 className="mt-2 animate-fade-up font-display text-5xl [animation-delay:80ms] md:text-6xl">{title}</h1>
          {items && <p className="mt-2 animate-fade-in text-sm text-neutral-500">{items.length} products</p>}
        </div>
      </div>
      <div className="sticky top-[68px] z-30 border-b border-neutral-100 bg-white/90 backdrop-blur-xl md:top-[76px]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:px-6">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
            <button onClick={() => set('category', '')} className={`chip ${!category ? 'chip-active' : ''}`}>All</button>
            {cats.map((c) => <button key={c.id} onClick={() => set('category', c.slug)} className={`chip ${category === c.slug ? 'chip-active' : ''}`}>{c.name}</button>)}
          </div>
          <div className="flex gap-2 md:ml-auto">
            <div className="relative flex-1 md:w-56">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input key={q} className="input rounded-full py-2 pl-10" placeholder="Search…" defaultValue={q} onKeyDown={(e) => e.key === 'Enter' && set('q', (e.target as HTMLInputElement).value)} />
            </div>
            <select className="input w-auto rounded-full py-2" value={sort} onChange={(e) => set('sort', e.target.value)}>
              <option value="">Newest</option><option value="price_asc">Price ↑</option><option value="price_desc">Price ↓</option>
            </select>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 py-8 md:px-6">
        {items && items.length === 0 ? (
          <div className="animate-fade-up py-20 text-center"><div className="text-6xl">🧐</div><p className="mt-4 text-lg font-semibold">No products found</p><button className="btn mt-6" onClick={() => router.push('/shop')}>Clear filters</button></div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
            {items ? items.map((p, i) => <div key={p.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 12) * 50}ms` }}><ProductCard p={p} /></div>)
              : Array.from({ length: 8 }).map((_, i) => <ProductSkeleton key={i} />)}
          </div>
        )}
      </div>
    </>
  );
}
export default function Page() { return <Suspense><Shop /></Suspense>; }
