'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Category, imgUrl, Product } from '@/lib/api';
import ProductCard, { ProductSkeleton } from '@/components/ProductCard';
import Reveal from '@/components/Reveal';
import ShowcaseCard from '@/components/ShowcaseCard';
import { ArrowIcon, ReturnIcon, ShieldIcon, StarIcon, TruckIcon } from '@/components/Icons';

function Heading({ eyebrow, title, href }: { eyebrow: string; title: string; href?: string }) {
  return (
    <Reveal className="flex items-end justify-between gap-4">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.35em] text-brand-accent">{eyebrow}</p>
        <h2 className="mt-4 font-display text-4xl md:text-6xl">{title}</h2>
      </div>
      {href && <Link href={href} className="link-underline group flex shrink-0 items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em]">View all <ArrowIcon className="transition group-hover:translate-x-1" /></Link>}
    </Reveal>
  );
}

function Grid({ eyebrow, title, items, showcase }: { eyebrow: string; title: string; items: Product[] | null; showcase?: boolean }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 md:px-6 md:py-24">
      <Heading eyebrow={eyebrow} title={title} href="/shop" />
      <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:mt-14 md:grid-cols-4 md:gap-x-6">
        {items ? items.map((p, i) => <Reveal key={p.id} delay={(i % 4) * 150}>{showcase ? <ShowcaseCard p={p} rank={i + 1} /> : <ProductCard p={p} />}</Reveal>)
          : Array.from({ length: 4 }).map((_, i) => <ProductSkeleton key={i} />)}
      </div>
    </section>
  );
}

export default function Home() {
  const [featured, setFeatured] = useState<Product[] | null>(null);
  const [latest, setLatest] = useState<Product[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [subscribed, setSubscribed] = useState(false);
  const [site, setSite] = useState<Record<string, string>>({ hero: '/editorial/hero.jpg', story: '/editorial/story.jpg', lookbook: '/editorial/flatlay.jpg' });
  useEffect(() => {
    api('/site').then(setSite).catch(() => {});
    api('/products?featured=true&limit=4').then((r) => setFeatured(r.items)).catch(() => setFeatured([]));
    api('/products?limit=8').then((r) => setLatest(r.items)).catch(() => setLatest([]));
    api('/categories').then(setCats).catch(() => {});
  }, []);

  return (
    <>
      {/* HERO — full-bleed campaign */}
      <section className="relative -mt-[calc(72px+env(safe-area-inset-top))] h-screen h-[100svh] min-h-[620px] overflow-hidden bg-neutral-900 text-white">
        <img src={imgUrl(site.hero)} alt="DUNK VIBES collection" className="kenburns absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/20 to-black/70" />
        <div className="relative flex h-full flex-col items-center justify-center px-4 text-center">
          <p className="animate-fade-up text-[10px] font-light uppercase tracking-[0.5em] text-white/80 [animation-delay:300ms]">Autumn · Winter 2026</p>
          <h1 className="mt-6 font-display text-6xl leading-[0.95] md:text-8xl lg:text-[9rem]">
            <span className="block overflow-hidden"><span className="line-up [animation-delay:400ms]">The Quiet</span></span>
            <span className="block overflow-hidden"><span className="line-up italic [animation-delay:600ms]">Edit.</span></span>
          </h1>
          <p className="mt-8 max-w-md animate-fade-up font-light leading-relaxed text-white/80 [animation-delay:900ms]">
            Considered essentials in heavyweight cotton. Designed to be lived in.
          </p>
          <div className="mt-10 flex animate-fade-up flex-wrap justify-center gap-3 [animation-delay:1100ms]">
            <Link href="/shop" className="btn bg-white text-black hover:bg-neutral-200">Shop the collection</Link>
            <Link href="/shop?category=oversized-t-shirts" className="btn-outline border-white/60">Oversized tees</Link>
          </div>
        </div>
        <div className="absolute bottom-8 left-1/2 flex -translate-x-1/2 animate-fade-in flex-col items-center gap-3 text-[10px] uppercase tracking-[0.4em] text-white/60 [animation-delay:1600ms]">
          Scroll
          <span className="relative h-12 w-px overflow-hidden bg-white/20"><span className="absolute inset-x-0 top-0 h-1/2 animate-[scrollline_2s_ease-in-out_infinite] bg-white" /></span>
        </div>
      </section>

      {/* VALUE STRIP — understated */}
      <section className="border-b border-neutral-200">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-neutral-200 px-4 md:grid-cols-4 md:divide-x md:px-6">
          {[[TruckIcon, 'Complimentary shipping', 'On orders above ₹999'], [ReturnIcon, '7-day returns', 'Effortless exchanges'], [ShieldIcon, 'Secure checkout', 'COD & online payments'], [StarIcon, 'Premium fabrics', '240 GSM combed cotton']].map(([I, t, d], i) => {
            const Icon = I as any;
            return (
              <Reveal key={t as string} delay={i * 80}>
                <div className="flex items-center gap-4 py-6 md:justify-center md:px-4">
                  <Icon className="shrink-0 text-brand-accent" width="24" height="24" strokeWidth="1.3" />
                  <div><div className="text-sm font-semibold">{t as string}</div><div className="text-xs text-neutral-500">{d as string}</div></div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="mx-auto max-w-7xl px-4 py-16 md:px-6 md:py-24">
        <Heading eyebrow="Explore" title="Shop by category" />
        <div className="mt-10 grid grid-cols-2 gap-3 md:mt-14 md:grid-cols-4 md:gap-5">
          {cats.map((c, i) => (
            <Reveal key={c.id} delay={i * 100}>
              <Link href={`/shop?category=${c.slug}`} className="group relative block aspect-[3/4] overflow-hidden rounded-2xl bg-neutral-200 shadow-sm transition-shadow duration-500 hover:shadow-xl">
                {c.products?.[0]?.imageUrl && (
                  <img src={imgUrl(c.products[0].imageUrl)} alt={c.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1400ms] ease-out group-hover:scale-105" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/5 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 text-white md:p-6">
                  <div className="text-[10px] uppercase tracking-[0.3em] text-white/70">{c._count?.products} styles</div>
                  <div className="mt-1 font-display text-2xl md:text-3xl">{c.name}</div>
                  <span className="mt-4 inline-flex translate-y-2 items-center gap-2 rounded-full bg-white px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-900 opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100">Shop now <ArrowIcon width="14" height="14" /></span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      <div className="relative overflow-hidden bg-[#0b0b0b] text-white">
        {/* drifting gold wordmark behind the grid */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 select-none whitespace-nowrap font-display text-[18vw] italic leading-none text-[#c8a15a]/[0.06]">
          <div className="showcase-marquee inline-block">Bestsellers · Dunk Vibes · Bestsellers · Dunk Vibes ·&nbsp;</div><div className="showcase-marquee inline-block">Bestsellers · Dunk Vibes · Bestsellers · Dunk Vibes ·&nbsp;</div>
        </div>
        <div className="pointer-events-none absolute -left-40 top-10 h-96 w-96 animate-pulse rounded-full bg-[#c8a15a]/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-40 bottom-0 h-96 w-96 animate-pulse rounded-full bg-[#c8a15a]/10 blur-3xl [animation-delay:1.5s]" />
        <div className="relative [&_h3]:text-white [&_.line-through]:text-white/40"><Grid eyebrow="Most loved" title="Bestsellers" items={featured} showcase /></div>
      </div>

      {/* EDITORIAL STORY */}
      <section className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-32">
        <div className="grid items-center gap-12 md:grid-cols-12 md:gap-16">
          <Reveal className="md:col-span-6">
            <div className="group relative overflow-hidden rounded-3xl bg-neutral-200">
              <img src={imgUrl(site.story)} alt="DUNK VIBES streetwear" loading="lazy" className="aspect-[4/5] w-full object-cover transition-transform duration-[2000ms] ease-out group-hover:scale-105" />
            </div>
          </Reveal>
          <Reveal delay={150} className="md:col-span-5 md:col-start-8">
            <p className="text-[10px] font-medium uppercase tracking-[0.4em] text-brand-accent">The DUNK VIBES standard</p>
            <h3 className="mt-6 font-display text-5xl leading-[1.05] md:text-6xl">Less noise.<br /><em>Better basics.</em></h3>
            <p className="mt-8 max-w-md font-light leading-relaxed text-neutral-600">
              Every piece begins with fabric. Dense, long-staple cotton, pre-shrunk and cut into relaxed silhouettes that hold their shape — wash after wash, season after season.
            </p>
            <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-neutral-200 pt-8">
              {[['240', 'GSM cotton'], ['7', 'Day returns'], ['100%', 'Made in India']].map(([n, l]) => (
                <div key={l}><dt className="font-display text-4xl">{n}</dt><dd className="mt-1 text-[10px] uppercase tracking-[0.2em] text-neutral-500">{l}</dd></div>
              ))}
            </dl>
            <Link href="/shop" className="btn mt-12">Discover the collection <ArrowIcon /></Link>
          </Reveal>
        </div>
      </section>

      {/* LOOKBOOK BANNER */}
      <section className="bg-[#f4f1ec]">
        <div className="mx-auto grid max-w-7xl items-center gap-0 md:grid-cols-[1.35fr_1fr]">
          <Reveal className="group relative overflow-hidden">
            <img src={imgUrl(site.lookbook)} alt="Lookbook: a complete everyday outfit laid out" loading="lazy"
              className="aspect-[3/2] w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-[1.04]" />
            <span className="absolute left-4 top-4 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] text-neutral-900 shadow-sm">The edit</span>
          </Reveal>
          <Reveal className="px-6 py-14 md:px-14 md:py-20">
            <p className="text-[10px] font-medium uppercase tracking-[0.5em] text-[#b08d4f]">Lookbook</p>
            <h3 className="mt-4 font-display text-5xl leading-[1.05] text-neutral-900 md:text-6xl"><em>Everyday,</em><br />elevated.</h3>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-neutral-600">
              Clean tees, relaxed layers and the pieces that pull an outfit together. Build your everyday look in one go.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/shop" className="btn">Shop the look</Link>
              <Link href="/shop?category=oversized-t-shirts" className="btn-outline text-neutral-900 hover:bg-neutral-900 hover:text-white">New tees</Link>
            </div>
          </Reveal>
        </div>
      </section>

      <Grid eyebrow="Just in" title="New arrivals" items={latest} />

      {/* #WEARYOURVIBE — shoppable photo strip from real product images */}
      {latest && latest.filter((p) => p.imageUrl).length >= 4 && (
        <section className="mx-auto max-w-7xl px-4 pb-20 md:px-6 md:pb-28">
          <Reveal className="text-center">
            <p className="text-[11px] font-medium uppercase tracking-[0.35em] text-brand-accent">Styled by you</p>
            <h2 className="mt-4 font-display text-4xl md:text-6xl">#WearYourVibe</h2>
            <p className="mx-auto mt-3 max-w-md text-sm text-neutral-500">Tap any look to shop it.</p>
          </Reveal>
          <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-6 md:gap-4">
            {latest.filter((p) => p.imageUrl).slice(0, 6).map((p, i) => (
              <Reveal key={p.id} delay={i * 70}>
                <Link href={`/product/${p.slug}`} className="group relative block aspect-square overflow-hidden rounded-2xl bg-neutral-100">
                  <img src={imgUrl(p.imageUrl)} alt={p.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
                  <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/70 to-transparent p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <span className="line-clamp-1 text-xs font-semibold text-white">{p.name}</span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      {/* NEWSLETTER */}
      <section className="bg-brand text-white">
        <div className="mx-auto max-w-3xl px-4 py-20 text-center md:py-28">
          <Reveal>
            <p className="text-[11px] uppercase tracking-[0.4em] text-brand-accent">Members club</p>
            <h3 className="mt-5 font-display text-4xl md:text-6xl">First access. <em>Quiet offers.</em></h3>
            <p className="mx-auto mt-4 max-w-md text-neutral-400">Join for early access to new collections and 10% off your first order.</p>
            {subscribed ? (
              <p className="mx-auto mt-10 inline-flex animate-fade-in items-center gap-3 rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-accent text-xs">✓</span> You&apos;re in! Watch your inbox for early access.
              </p>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); setSubscribed(true); }}
                className="mx-auto mt-10 flex max-w-md items-center gap-2 rounded-full border border-white/15 bg-white/5 p-1.5 pl-5 transition focus-within:border-brand-accent">
                <input type="email" required placeholder="Your email address" className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white outline-none placeholder:text-neutral-500" />
                <button className="rounded-full bg-white px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-neutral-900 transition hover:bg-brand-accent hover:text-white">Subscribe</button>
              </form>
            )}
            <p className="mt-4 text-[11px] text-neutral-500">No spam. Unsubscribe anytime.</p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
