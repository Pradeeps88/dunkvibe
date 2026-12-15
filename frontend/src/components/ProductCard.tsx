'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Product, imgUrl, inr } from '@/lib/api';
import ProductImage, { hasVideo } from './ProductImage';
import { HeartIcon } from './Icons';

// Brightness of the bottom of each product photo, cached per image URL.
const toneCache = new Map<string, 'light' | 'dark'>();
function sampleTone(src: string, done: (t: 'light' | 'dark') => void) {
  const hit = toneCache.get(src); if (hit) return done(hit);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 24; c.height = 8;
      const ctx = c.getContext('2d')!;
      // Bottom quarter of the image, where the sizes sit.
      ctx.drawImage(img, 0, img.naturalHeight * 0.75, img.naturalWidth, img.naturalHeight * 0.25, 0, 0, 24, 8);
      const d = ctx.getImageData(0, 0, 24, 8).data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const t = sum / (d.length / 4) > 150 ? 'light' : 'dark';
      toneCache.set(src, t); done(t);
    } catch { done('dark'); } // image from another site that blocks reading: white sizes with a shadow
  };
  img.onerror = () => done('dark');
  img.src = src;
}

export default function ProductCard({ p }: { p: Product }) {
  const [liked, setLiked] = useState(false);
  const [hover, setHover] = useState(false);
  // No photo means the light illustrated placeholder, so default to black sizes.
  const [tone, setTone] = useState<'light' | 'dark'>(p.imageUrl ? 'dark' : 'light');
  useEffect(() => { if (p.imageUrl) sampleTone(imgUrl(p.imageUrl), setTone); }, [p.imageUrl]);
  // Phones and tablets have no hover: play the clip while the card is mostly on screen instead.
  const media = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = media.current;
    if (!el || !window.matchMedia?.('(hover: none)').matches || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setHover(e.intersectionRatio >= 0.6), { threshold: [0, 0.6] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const router = useRouter();
  const off = Math.round(((p.mrp - p.price) / p.mrp) * 100);
  const stock = p.variants.reduce((s, v) => s + v.stock, 0);
  return (
    <Link href={`/product/${p.slug}`} className="group block">
      <div ref={media} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        className="group/img relative overflow-hidden rounded-2xl bg-neutral-100 ring-1 ring-black/5">
        <ProductImage p={p} playing={hover} className={hasVideo(p.imageUrl) ? '' : 'transition-transform duration-700 ease-out group-hover:scale-110'} />
        {off > 0 && <span className="absolute left-3 top-3 rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">{off}% off</span>}
        {stock > 0 && stock < 15 && <span className="absolute bottom-14 left-3 rounded-full bg-brand-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-black">Selling fast</span>}
        <button onClick={(e) => { e.preventDefault(); setLiked(!liked); }} aria-label="Wishlist"
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow backdrop-blur transition-all hover:scale-110 ${liked ? 'text-brand-accent' : ''}`}>
          <HeartIcon fill={liked ? 'currentColor' : 'none'} className={liked ? 'animate-pop' : ''} />
        </button>
        {/* Transparent size picker: one row, shown when the photo is hovered.
            Sizes are black or white depending on how light the bottom of the photo is. */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 sm:inset-x-3 sm:bottom-3">
          <div className="flex flex-nowrap items-center justify-center gap-1 sm:gap-1.5">
            {p.variants.map((v, i) => (
              <button key={v.id} type="button" disabled={!v.stock} title={v.stock ? `Select ${v.size}` : 'Out of stock'}
                style={{ transitionDelay: `${i * 45}ms` }}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/product/${p.slug}?size=${encodeURIComponent(v.size)}`); }}
                className={`pointer-events-auto flex h-7 min-w-0 max-w-[2.6rem] flex-1 translate-y-3 items-center justify-center rounded-full border text-[10px] font-bold opacity-0 transition-all duration-300 ease-out group-hover/img:translate-y-0 group-hover/img:opacity-100 sm:h-8 sm:text-[11px] ${
                  tone === 'light'
                    ? 'border-neutral-900/60 bg-white/25 text-neutral-900 backdrop-blur-[3px] hover:border-neutral-900 hover:bg-neutral-900 hover:text-white'
                    : 'border-white/80 bg-black/15 text-white backdrop-blur-[3px] [text-shadow:0_1px_2px_rgba(0,0,0,0.5)] hover:border-white hover:bg-white hover:text-neutral-900 hover:[text-shadow:none]'
                } ${v.stock ? 'hover:-translate-y-0.5 hover:shadow-lg' : 'cursor-not-allowed line-through group-hover/img:!opacity-40'}`}>
                <span className="truncate px-0.5">{v.size}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 px-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-accent">{p.category.name}</p>
        <h3 className="mt-1 line-clamp-1 text-sm font-semibold uppercase tracking-wide">{p.name}</h3>
        <div className="mt-1 flex items-center gap-2 text-sm">
          <span className="font-bold">{inr(p.price)}</span>
          <span className="text-neutral-400 line-through">{inr(p.mrp)}</span>{off > 0 && <span className="text-xs font-bold text-green-600">{off}% off</span>}
        </div>
      </div>
    </Link>
  );
}

export function ProductSkeleton() {
  return <div><div className="skeleton aspect-[3/4]" /><div className="skeleton mt-3 h-3 w-1/3" /><div className="skeleton mt-2 h-4 w-3/4" /><div className="skeleton mt-2 h-4 w-1/2" /></div>;
}
