'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Product, inr } from '@/lib/api';
import ProductImage from './ProductImage';
import { HeartIcon } from './Icons';

export default function ProductCard({ p }: { p: Product }) {
  const [liked, setLiked] = useState(false);
  const router = useRouter();
  const off = Math.round(((p.mrp - p.price) / p.mrp) * 100);
  const stock = p.variants.reduce((s, v) => s + v.stock, 0);
  return (
    <Link href={`/product/${p.slug}`} className="group block">
      <div className="relative overflow-hidden bg-neutral-100">
        <ProductImage p={p} className="transition-transform duration-700 ease-out group-hover:scale-110" />
        {off > 0 && <span className="absolute left-3 top-3 bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-900">−{off}%</span>}
        {stock > 0 && stock < 15 && <span className="absolute bottom-14 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">Few left</span>}
        <button onClick={(e) => { e.preventDefault(); setLiked(!liked); }} aria-label="Wishlist"
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow backdrop-blur transition-all hover:scale-110 ${liked ? 'text-brand-accent' : ''}`}>
          <HeartIcon fill={liked ? 'currentColor' : 'none'} className={liked ? 'animate-pop' : ''} />
        </button>
        <div className="absolute inset-x-3 bottom-3 translate-y-[150%] transition-transform duration-500 ease-out group-hover:translate-y-0">
          <div className="flex justify-center gap-1 bg-white/95 p-2 text-xs font-semibold backdrop-blur">
            {p.variants.map((v) => (
              <button key={v.id} type="button" disabled={!v.stock} title={v.stock ? `Select ${v.size}` : 'Out of stock'}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/product/${p.slug}?size=${encodeURIComponent(v.size)}`); }}
                className={`rounded-md px-2 py-1 transition-all ${v.stock ? 'hover:scale-110 hover:bg-black hover:text-white' : 'cursor-not-allowed text-neutral-300 line-through'}`}>{v.size}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 px-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{p.category.name}</p>
        <h3 className="mt-1 line-clamp-1 text-sm font-medium">{p.name}</h3>
        <div className="mt-1 flex items-center gap-2 text-sm">
          <span className="font-bold">{inr(p.price)}</span>
          <span className="text-neutral-400 line-through">{inr(p.mrp)}</span>
        </div>
      </div>
    </Link>
  );
}

export function ProductSkeleton() {
  return <div><div className="skeleton aspect-[3/4]" /><div className="skeleton mt-3 h-3 w-1/3" /><div className="skeleton mt-2 h-4 w-3/4" /><div className="skeleton mt-2 h-4 w-1/2" /></div>;
}
