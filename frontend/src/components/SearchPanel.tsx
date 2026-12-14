'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { taste } from '@/lib/taste';
import { api, imgUrl, inr, Product } from '@/lib/api';
import { CloseIcon, SearchIcon } from './Icons';

const POPULAR = ['T-shirt', 'Jeans', 'Hoodie', 'Jacket', 'Black'];

/** The site's one search box: live product suggestions as you type, Enter for all results. */
export default function SearchPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);

  // Focus when opened (autoFocus only works on first render, so phones never showed the keyboard).
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 60); }, [open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);

  // Debounced live suggestions.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits(null); return; }
    let live = true;
    const t = setTimeout(() => {
      api<{ items: Product[]; total: number }>(`/products?limit=5&q=${encodeURIComponent(term)}`)
        .then((r) => { if (live) { setHits(r.items); setTotal(r.total); } })
        .catch(() => live && setHits([]));
    }, 220);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const go = (term: string) => { const t = term.trim(); if (!t) return input.current?.focus(); taste.search(t); onClose(); router.push(`/shop?q=${encodeURIComponent(t)}`); };
  const submit = (e: FormEvent) => { e.preventDefault(); go(q); };

  return (
    <div className={`overflow-hidden bg-white text-neutral-900 transition-all duration-300 ${open ? 'max-h-[80vh] border-t border-neutral-100 opacity-100' : 'max-h-0 opacity-0'}`}>
      <div className="mx-auto max-h-[80vh] max-w-2xl overflow-y-auto overscroll-contain px-4 py-5">
        <form onSubmit={submit} role="search" className="relative">
          <SearchIcon className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input ref={input} type="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)}
            aria-label="Search products" placeholder="Search tees, jeans, hoodies, jackets…" className="input input-search py-3.5 pl-12 pr-12 text-base [&::-webkit-search-cancel-button]:hidden" />
          {q && <button type="button" aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus(); }}
            className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-900"><CloseIcon width="16" height="16" /></button>}
        </form>

        {q.trim().length < 2 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.15em] text-neutral-400">Popular</span>
            {POPULAR.map((t) => <button key={t} type="button" onClick={() => go(t)} className="chip py-1.5 text-xs">{t}</button>)}
          </div>
        ) : hits === null ? (
          <div className="mt-4 space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
        ) : hits.length === 0 ? (
          <p className="mt-5 text-sm text-neutral-500">No products match “{q.trim()}”. Try a different word, like <button type="button" onClick={() => go('hoodie')} className="font-semibold text-brand-accent hover:underline">hoodie</button> or <button type="button" onClick={() => go('tee')} className="font-semibold text-brand-accent hover:underline">tee</button>.</p>
        ) : (
          <div className="mt-4">
            <ul className="divide-y divide-neutral-100">
              {hits.map((p) => (
                <li key={p.id}>
                  <Link href={`/product/${p.slug}`} onClick={onClose} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-neutral-50">
                    <span className="h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-neutral-100">{p.imageUrl && <img src={imgUrl(p.imageUrl)} alt="" className="h-full w-full object-cover" />}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.name}</span><span className="block text-xs text-neutral-500">{p.category.name}</span></span>
                    <span className="text-sm font-semibold">{inr(p.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => go(q)} className="btn-outline mt-4 w-full py-3 text-neutral-900 hover:bg-neutral-900 hover:text-white">
              See all {total} result{total === 1 ? '' : 's'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
