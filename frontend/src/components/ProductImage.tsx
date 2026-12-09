import { Product, imgUrl } from '@/lib/api';

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (x: number) => Math.max(0, Math.min(255, x + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
const isLight = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };

// Product photo, or a stylised garment illustration when none is uploaded.
export default function ProductImage({ p, className = '' }: { p: Pick<Product, 'name' | 'color' | 'imageUrl'>; className?: string }) {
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
