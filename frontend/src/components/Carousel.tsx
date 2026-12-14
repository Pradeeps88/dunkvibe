'use client';
import { Children, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

function Arrow({ dir, onClick, disabled, dark }: { dir: 'prev' | 'next'; onClick: () => void; disabled: boolean; dark?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={dir === 'prev' ? 'Previous' : 'Next'}
      className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-default disabled:opacity-30 ${
        dark ? 'border-white/30 text-white enabled:hover:bg-white enabled:hover:text-neutral-900' : 'border-neutral-300 text-neutral-900 enabled:hover:border-neutral-900 enabled:hover:bg-neutral-900 enabled:hover:text-white'}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={dir === 'prev' ? 'rotate-180' : ''}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
    </button>
  );
}

/**
 * Horizontal, swipeable row: scroll-snap track, arrow buttons beside the heading and a thin progress bar.
 * `item` sets each slide's width (e.g. "w-[46%] md:w-[23.5%]" shows 2 on phones, 4 on desktop).
 */
export function CarouselRow({ title, eyebrow, href, item, dark, children }: {
  title: string; eyebrow?: string; href?: string; item: string; dark?: boolean; children: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ start: true, end: false, progress: 0, visible: 1 });
  const measure = useCallback(() => {
    const t = track.current; if (!t) return;
    const max = t.scrollWidth - t.clientWidth;
    setPos({ start: t.scrollLeft <= 4, end: t.scrollLeft >= max - 4, progress: max > 0 ? t.scrollLeft / max : 1, visible: max > 0 ? t.clientWidth / t.scrollWidth : 1 });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, children]);
  const go = (d: 1 | -1) => { const t = track.current; if (t) t.scrollBy({ left: d * t.clientWidth * 0.9, behavior: 'smooth' }); };

  return (
    <section className={`py-14 md:py-20 ${dark ? 'text-white' : ''}`}>
      <div className="mx-auto flex max-w-7xl items-end justify-between gap-4 px-4 md:px-6">
        <div>
          {eyebrow && <p className="text-[11px] font-medium uppercase tracking-[0.35em] text-brand-accent">{eyebrow}</p>}
          <h2 className="mt-3 font-display text-3xl md:text-5xl">{title}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {href && <Link href={href} className="mr-2 hidden text-xs font-semibold uppercase tracking-[0.2em] underline-offset-4 hover:underline sm:block">View all</Link>}
          <Arrow dir="prev" onClick={() => go(-1)} disabled={pos.start} dark={dark} />
          <Arrow dir="next" onClick={() => go(1)} disabled={pos.end} dark={dark} />
        </div>
      </div>
      <div ref={track} onScroll={measure}
        className="no-scrollbar mt-8 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-2 md:mt-10 md:gap-5 md:px-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))] [scroll-padding-inline:1rem] md:[scroll-padding-inline:max(1.5rem,calc((100vw-80rem)/2+1.5rem))]">
        {Children.map(children, (c) => <div className={`shrink-0 snap-start ${item}`}>{c}</div>)}
      </div>
      <div className="mx-auto mt-6 max-w-7xl px-4 md:px-6">
        <div className={`relative h-[2px] overflow-hidden rounded-full ${dark ? 'bg-white/15' : 'bg-neutral-200'}`}>
          <span className={`absolute inset-y-0 rounded-full transition-[left] duration-150 ${dark ? 'bg-white' : 'bg-neutral-900'}`}
            style={{ width: `${Math.max(pos.visible, 0.08) * 100}%`, left: `${pos.progress * (1 - Math.max(pos.visible, 0.08)) * 100}%` }} />
        </div>
      </div>
    </section>
  );
}

export type Slide = { img: string; eyebrow: string; title: string; text: string; cta: string; href: string; align?: 'left' | 'right' };

/** Full-width promo banner that slides every few seconds; pauses on hover, swipeable, with progress dots. */
export function BannerSlider({ slides, interval = 5500 }: { slides: Slide[]; interval?: number }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef<number | null>(null);
  const n = slides.length;
  const go = useCallback((d: number) => setI((x) => (x + d + n) % n), [n]);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => go(1), interval);
    return () => clearTimeout(t);
  }, [i, paused, interval, go]);
  // Fetch the next slide's photo while this one is showing, so slow connections never slide to a blank frame.
  useEffect(() => { const im = new Image(); im.decoding = 'async'; im.src = slides[(i + 1) % n].img; }, [i, n, slides]);

  return (
    <section className="mx-auto max-w-7xl px-4 md:px-6" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-3xl bg-neutral-900 sm:aspect-[16/9] lg:aspect-[21/9]">
        <div className="flex h-full transition-transform duration-700 ease-[cubic-bezier(.7,0,.2,1)]" style={{ transform: `translateX(-${i * 100}%)` }}>
          {slides.map((s, k) => (
            <div key={s.title} className="relative h-full w-full shrink-0" aria-hidden={k !== i}>
              <img src={s.img} alt="" loading={k === 0 ? 'eager' : 'lazy'} decoding="async" className={`absolute inset-0 h-full w-full object-cover transition-transform duration-[6000ms] ease-out ${k === i ? 'scale-105' : 'scale-100'}`} />
              <div className={`absolute inset-0 ${s.align === 'right' ? 'bg-gradient-to-l' : 'bg-gradient-to-r'} from-black/75 via-black/30 to-transparent`} />
              <div className={`absolute inset-y-0 flex max-w-md flex-col justify-end p-6 text-white sm:justify-center md:p-14 ${s.align === 'right' ? 'right-0 items-end text-right' : 'left-0'}`}>
                <p className={`text-[10px] font-medium uppercase tracking-[0.4em] text-white/75 transition-all delay-300 duration-700 ${k === i ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}>{s.eyebrow}</p>
                <h3 className={`mt-3 font-display text-4xl leading-[1.02] transition-all delay-[400ms] duration-700 md:text-6xl ${k === i ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}>{s.title}</h3>
                <p className={`mt-4 text-sm leading-relaxed text-white/80 transition-all delay-500 duration-700 ${k === i ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}>{s.text}</p>
                <Link href={s.href} tabIndex={k === i ? 0 : -1}
                  className={`mt-7 inline-flex w-fit items-center gap-2 rounded-full bg-white px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-900 transition-all delay-[600ms] duration-700 hover:bg-brand-accent hover:text-white ${k === i ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}>
                  {s.cta} →
                </Link>
              </div>
            </div>
          ))}
        </div>
        <div className="absolute bottom-5 right-5 hidden gap-2 md:flex">
          <Arrow dir="prev" onClick={() => go(-1)} disabled={false} dark />
          <Arrow dir="next" onClick={() => go(1)} disabled={false} dark />
        </div>
      </div>
      <div className="mt-4 flex justify-center gap-2">
        {slides.map((s, k) => (
          <button key={s.title} type="button" onClick={() => setI(k)} aria-label={`Show ${s.title}`}
            className={`relative h-1.5 overflow-hidden rounded-full bg-neutral-300 transition-all duration-500 ${k === i ? 'w-10' : 'w-4 hover:bg-neutral-400'}`}>
            {k === i && <span key={`${i}-${paused}`} className="absolute inset-y-0 left-0 bg-neutral-900" style={{ animation: paused ? 'none' : `bannerfill ${interval}ms linear forwards`, width: paused ? '100%' : undefined }} />}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Endless scrolling text strip (offers, promises). */
export function Ticker({ items }: { items: string[] }) {
  const row = items.map((t) => <span key={t} className="flex items-center gap-8 px-4">{t}<span className="text-brand-accent">✦</span></span>);
  return (
    <div className="overflow-hidden border-y border-neutral-900 bg-neutral-950 py-3 text-[11px] font-semibold uppercase tracking-[0.3em] text-white">
      <div className="flex w-max animate-[ticker_35s_linear_infinite] hover:[animation-play-state:paused]">
        <div className="flex">{row}</div><div className="flex" aria-hidden>{row}</div>
      </div>
    </div>
  );
}
