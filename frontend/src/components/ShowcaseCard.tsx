'use client';
import { useRef } from 'react';
import { Product } from '@/lib/api';
import ProductCard from './ProductCard';

/** Bestseller card: 3D tilt that follows the cursor, a gold shine sweep, lift on hover and a rank badge. */
export default function ShowcaseCard({ p, rank }: { p: Product; rank: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.MouseEvent) => {
    const el = ref.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-8px)`;
  };
  const leave = () => { if (ref.current) ref.current.style.transform = ''; };
  return (
    <div className="showcase-bob" style={{ animationDelay: `${rank * -1.2}s` }}><div ref={ref} onMouseMove={move} onMouseLeave={leave}
      className="group/sc relative transition-transform duration-300 ease-out will-change-transform">
      {/* rotating gold border, revealed on hover */}
      <div className="pointer-events-none absolute -inset-[3px] top-[-3px] aspect-[3/4] h-auto overflow-hidden opacity-30 transition-opacity duration-500 group-hover/sc:opacity-100" style={{ bottom: 'auto', width: 'calc(100% + 6px)' }}>
        <div className="showcase-border absolute left-1/2 top-1/2 aspect-square w-[160%] -translate-x-1/2 -translate-y-1/2 bg-[conic-gradient(from_0deg,transparent_0deg,#e8cd8a_60deg,transparent_120deg,transparent_180deg,#c8a15a_240deg,transparent_300deg)]" />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 aspect-[3/4] shadow-[0_40px_80px_-20px_rgba(200,161,90,0.55)] opacity-0 transition-opacity duration-500 group-hover/sc:opacity-100" />
      <ProductCard p={p} />
      {/* gold shine sweep over the image */}
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[3/4] overflow-hidden transition-opacity duration-300 group-hover/sc:opacity-0">
        <div className="showcase-shine absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-[#e8cd8a]/45 to-transparent" style={{ animationDelay: `${rank * 0.6}s` }} />
      </div>
      {/* rank badge */}
      <div className="pointer-events-none absolute -bottom-1 right-2 font-display text-6xl italic leading-none text-[#c8a15a]/40 transition-all duration-500 group-hover/sc:-translate-y-2 group-hover/sc:text-[#e8cd8a]">
        0{rank}
      </div>
    </div></div>
  );
}
