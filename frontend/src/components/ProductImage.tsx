'use client';
import { useEffect, useRef, useState } from 'react';
import { Product, imgUrl } from '@/lib/api';

// Product photos that have a short clip beside them (same name, .mp4), played while the card is hovered.
// Each photo is the clip's first frame, so the switch from photo to clip is invisible.
const HOVER_VIDEOS = new Set([
  ...['black', 'navy', 'olive', 'maroon'].map((c) => `dv-essential-tee-${c}`),
  'straight-fit-blue-jeans', 'baggy-cargo-jeans', 'baggy-light-blue-jeans', 'bootcut-blue-jeans',
  'rust-zip-hoodie', 'stone-grey-zip-hoodie', 'cream-zip-hoodie',
  'petrol-bomber-jacket', 'black-leather-biker-jacket', 'black-leather-hooded-jacket',
].map((s) => `/products/${s}.jpg`));
const videoFor = (u?: string | null) => (u && HOVER_VIDEOS.has(u) ? u.replace(/\.jpg$/, '.mp4') : null);
/** True when this photo has a hover clip; callers skip their zoom-on-hover so it doesn't fight the clip's own camera move. */
export const hasVideo = (u?: string | null) => !!videoFor(u);

// Slow or data-saving connections only fetch a clip once the pointer reaches the card.
const slowNet = () => {
  const c = (navigator as any).connection;
  return !!c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType ?? ''));
};

// Muted clip over the photo, played once from the start and held on its last frame (no loop jump). On good connections it starts downloading when the card scrolls into view, so hover
// plays instantly; the photo stays visible until the clip is actually playing (no blank flash on slow networks).
function HoverVideo({ src, playing }: { src: string; playing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const v = ref.current; if (!v || slowNet() || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { v.preload = 'auto'; v.load(); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    if (playing) { if (v.readyState > 0) v.currentTime = 0; v.play().catch(() => {}); }
    else { v.pause(); setVisible(false); }
  }, [playing]);
  return (
    <video ref={ref} src={src} muted playsInline preload="none" aria-hidden
      onPlaying={() => setVisible(true)}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ease-out ${playing && visible ? 'opacity-100' : 'opacity-0'}`} />
  );
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (x: number) => Math.max(0, Math.min(255, x + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
const isLight = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };

// Product photo, or a stylised garment illustration when none is uploaded.
export default function ProductImage({ p, className = '', playing = false }: { p: Pick<Product, 'name' | 'color' | 'imageUrl'>; className?: string; playing?: boolean }) {
  const video = videoFor(p.imageUrl);
  if (video) return (
    <div className={`relative aspect-[3/4] w-full overflow-hidden bg-neutral-100 ${className}`}>
      <img src={imgUrl(p.imageUrl)} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
      <HoverVideo src={video} playing={playing} />
    </div>
  );
  if (p.imageUrl) return <img src={imgUrl(p.imageUrl)} alt={p.name} loading="lazy" className={`aspect-[3/4] w-full bg-neutral-100 object-cover ${className}`} />;
  const light = isLight(p.color);
  const id = `g${p.color.slice(1)}`;
  return (
    <div className={`relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden ${className}`}
      style={{ background: `radial-gradient(circle at 50% 35%, ${light ? '#ffffff' : '#fafafa'}, ${light ? '#e5e5e5' : '#ececec'})` }}>
      <svg viewBox="0 0 100 100" className="w-[78%] drop-shadow-[0_20px_25px_rgba(0,0,0,0.25)]">
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={shade(p.color, 30)} /><stop offset="1" stopColor={shade(p.color, -25)} /></linearGradient></defs>
        <path d="M30 12 L42 8 Q50 17 58 8 L70 12 L93 28 L83 45 L72 39 L72 93 L28 93 L28 39 L17 45 L7 28 Z" fill={`url(#${id})`} stroke={light ? '#d4d4d4' : 'none'} strokeWidth="0.6" />
        <path d="M42 8 Q50 17 58 8" fill="none" stroke={shade(p.color, -40)} strokeWidth="1.5" />
        <text x="50" y="56" textAnchor="middle" fontSize="6.5" fontWeight="900" letterSpacing="1.2" fill={light ? '#111' : '#fff'} opacity="0.85">DUNK VIBES</text>
      </svg>
    </div>
  );
}
