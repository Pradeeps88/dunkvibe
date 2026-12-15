'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Category, imgUrl, Product } from '@/lib/api';
import ProductCard, { ProductSkeleton } from '@/components/ProductCard';
import Reveal from '@/components/Reveal';
import ShowcaseCard from '@/components/ShowcaseCard';
import { BannerSlider, CarouselRow, Slide, Ticker } from '@/components/Carousel';
import { rankForShopper, taste } from '@/lib/taste';
import { ArrowIcon, ReturnIcon, ShieldIcon, StarIcon, TruckIcon } from '@/components/Icons';

const SLIDES: Slide[] = [
  { img: '/editorial/banner-essentials.jpg', eyebrow: 'The DV Essential Tee', title: 'Four colours. One perfect tee.', text: 'Black, maroon, navy and olive, with an embroidered DV logo on the chest.', cta: 'Shop tees', href: '/shop?category=t-shirts' },
  { img: '/editorial/banner-denim.jpg', eyebrow: 'New season', title: 'Denim, done right', text: 'Baggy light blue and straight fit, with the DV logo front and back.', cta: 'Shop jeans', href: '/shop?category=jeans', align: 'right' },
  { img: '/editorial/banner-crew.jpg', eyebrow: 'For the crew', title: 'Everyday fits, together', text: 'Tees and denim that go with everything you own.', cta: 'Shop all', href: '/shop' },
  { img: '/editorial/banner-new.jpg', eyebrow: 'Just landed', title: 'Fresh drops every week', text: 'New tees and jeans are on the rail now.', cta: 'Shop all', href: '/shop', align: 'right' },
];
const LOOKS = [
  { img: '/editorial/look-blue-tee.jpg', title: 'Clear skies', sub: 'Blue tee and baggy light jeans', href: '/shop?category=jeans' },
  { img: '/editorial/look-maroon-tee.jpg', title: 'Off-duty denim', sub: 'Maroon tee and straight blue jeans', href: '/shop?category=jeans' },
  { img: '/editorial/look-layers.jpg', title: 'Smart, relaxed', sub: 'Black DV tee and straight blue jeans', href: '/shop?category=t-shirts' },
  { img: '/editorial/look-olive-tee.jpg', title: 'Weekend uniform', sub: 'Olive tee and baggy light jeans', href: '/shop?category=t-shirts' },
];

export default function Home() {
  const [featured, setFeatured] = useState<Product[] | null>(null);
  const [latest, setLatest] = useState<Product[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  // Rows tailored to this shopper's past searches, views and bag adds (null until we know there is history).
  const [forYou, setForYou] = useState<{ picks: Product[]; fresh: Product[]; recent: Product[] } | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [site, setSite] = useState<Record<string, string>>({ hero: '/editorial/hero.jpg', story: '/editorial/story.jpg', lookbook: '/editorial/flatlay.jpg' });
  useEffect(() => {
    api('/site').then(setSite).catch(() => {});
    api('/products?featured=true&limit=8').then((r) => setFeatured(r.items)).catch(() => setFeatured([]));
    api('/products?limit=12').then((r) => setLatest(r.items)).catch(() => setLatest([]));
    api('/categories').then(setCats).catch(() => {});
    if (taste.hasSignal()) api('/products?limit=48').then((r) => {
      const all: Product[] = r.items;
      const picks = rankForShopper(all).slice(0, 8);
      const fresh = rankForShopper(all.slice(0, 16), { freshness: 3 }).filter((p) => !picks.slice(0, 4).includes(p)).slice(0, 8);
      setForYou({ picks, fresh, recent: taste.recentlyViewed(all).slice(0, 8) });
    }).catch(() => {});
  }, []);

  // Featured products first, topped up with the newest so the row is never nearly empty.
  const bestsellers = featured ? [...featured, ...(latest ?? []).filter((p) => !featured.some((f) => f.id === p.id))].slice(0, 8) : [];

  return (
    <>
      {/* HERO — full-bleed campaign */}
      <section className="relative -mt-[calc(72px+env(safe-area-inset-top))] h-screen h-[100svh] min-h-[620px] overflow-hidden bg-neutral-900 text-white">
        <img src={imgUrl(site.hero)} alt="DUNK VIBES collection" className="kenburns absolute inset-0 h-full w-full object-cover" />
        {/* The photo's printed labels sit mid-frame, so the copy lives bottom-left on its own dark band instead of on top of them. */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-[70%] bg-gradient-to-t from-black/85 via-black/55 to-transparent" />
        <div className="relative mx-auto flex h-full max-w-7xl flex-col items-start justify-end px-5 pb-24 text-left md:px-6 md:pb-28">
          <p className="animate-fade-up text-[10px] font-light uppercase tracking-[0.5em] text-white/80 [animation-delay:300ms]">Autumn · Winter 2026</p>
          <h1 className="mt-5 font-display text-6xl leading-[0.95] [text-shadow:0_2px_24px_rgba(0,0,0,0.35)] md:text-8xl lg:text-[8rem]">
            <span className="block overflow-hidden"><span className="line-up [animation-delay:400ms]">The Quiet</span></span>
            <span className="block overflow-hidden"><span className="line-up italic [animation-delay:600ms]">Edit.</span></span>
          </h1>
          <p className="mt-6 max-w-md animate-fade-up font-light leading-relaxed text-white/85 [animation-delay:900ms]">
            Considered essentials in heavyweight cotton. Designed to be lived in.
          </p>
          <div className="mt-8 flex animate-fade-up flex-wrap gap-3 [animation-delay:1100ms]">
            <Link href="/shop" className="btn bg-white text-black hover:bg-neutral-200">Shop the collection</Link>
            <Link href="/shop?category=t-shirts" className="btn-outline border-white/60">T-shirts</Link>
          </div>
        </div>
      </section>

      <Ticker items={['Free shipping above ₹999', '7-day easy returns', 'Cash on delivery available', 'New drops every week', 'Secure UPI & card payments']} />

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

      {/* FOR YOU — appears once the shopper has browsing history on this device */}
      {forYou && forYou.picks.length > 0 && (
        <CarouselRow eyebrow="Based on what you love" title="Picked for you" href="/shop" item="w-[46%] sm:w-[31%] md:w-[23.5%]">
          {forYou.picks.map((p) => <ProductCard key={p.id} p={p} />)}
        </CarouselRow>
      )}

      {/* CATEGORIES — swipeable row */}
      <CarouselRow eyebrow="Explore" title="Shop by category" href="/shop" item="w-[62%] sm:w-[40%] md:w-[23.5%]">
        {cats.map((c) => (
          <Link key={c.id} href={`/shop?category=${c.slug}`} className="group relative block aspect-[3/4] overflow-hidden rounded-2xl bg-neutral-200 shadow-sm transition-shadow duration-500 hover:shadow-xl">
            {c.products?.[0]?.imageUrl && (
              <img src={imgUrl(c.products[0].imageUrl)} alt={c.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1400ms] ease-out group-hover:scale-105" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/5 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white md:p-6">
              <div className="text-[10px] uppercase tracking-[0.3em] text-white/70">{c._count?.products} styles</div>
              <div className="mt-1 font-display text-2xl md:text-3xl">{c.name}</div>
              <span className="mt-4 inline-flex translate-y-2 items-center gap-2 rounded-full bg-white px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-900 opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100">Shop now <ArrowIcon width="14" height="14" /></span>
            </div>
          </Link>
        )).concat(cats.length ? [
          <div key="soon-oversized" className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-neutral-200 shadow-sm">
            <img src="/editorial/soon-oversized.jpg" alt="Oversized T-Shirts" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/5 to-transparent" />
            <span className="absolute left-4 top-4 rounded-full bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-900">Coming soon</span>
            <div className="absolute inset-x-0 bottom-0 p-5 text-white md:p-6">
              <div className="text-[10px] uppercase tracking-[0.3em] text-white/70">Dropping next</div>
              <div className="mt-1 font-display text-2xl md:text-3xl">Oversized T-Shirts</div>
            </div>
          </div>,
        ] : [])}
      </CarouselRow>

      {/* PROMO BANNERS — auto-sliding */}
      <div className="pb-6"><BannerSlider slides={SLIDES} /></div>

      <div className="relative overflow-hidden bg-[#0b0b0b] text-white">
        {/* drifting gold wordmark behind the grid */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 select-none whitespace-nowrap font-display text-[18vw] italic leading-none text-[#c8a15a]/[0.06]">
          <div className="showcase-marquee inline-block">Bestsellers · Dunk Vibes · Bestsellers · Dunk Vibes ·&nbsp;</div><div className="showcase-marquee inline-block">Bestsellers · Dunk Vibes · Bestsellers · Dunk Vibes ·&nbsp;</div>
        </div>
        <div className="pointer-events-none absolute -left-40 top-10 h-96 w-96 animate-pulse rounded-full bg-[#c8a15a]/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-40 bottom-0 h-96 w-96 animate-pulse rounded-full bg-[#c8a15a]/10 blur-3xl [animation-delay:1.5s]" />
        <div className="relative pt-6 [&_h3]:text-white [&_.line-through]:text-white/40">
          <CarouselRow dark eyebrow="Most loved" title="Bestsellers" href="/shop" item="w-[62%] sm:w-[40%] md:w-[23.5%] pt-3">
            {bestsellers.map((p, i) => <ShowcaseCard key={p.id} p={p} rank={i + 1} />)}
          </CarouselRow>
        </div>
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
              Clean tees, relaxed denim and the pieces that pull an outfit together. Build your everyday look in one go.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/shop" className="btn">Shop the look</Link>
              <Link href="/shop?category=t-shirts" className="btn-outline text-neutral-900 hover:bg-neutral-900 hover:text-white">New tees</Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* FIT SCAN — size advice from the camera */}
      <section className="mx-auto max-w-7xl px-4 pt-14 md:px-6 md:pt-20">
        <Reveal>
          <div className="relative grid items-center gap-8 overflow-hidden rounded-3xl bg-neutral-950 p-8 text-white md:grid-cols-[1.3fr_1fr] md:p-14">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.35em] text-[#d9b676]">Fit scan</p>
              <h2 className="mt-4 font-display text-4xl leading-[1.05] md:text-6xl">Your size, before you order.</h2>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-white/75">Scan yourself with your front or back camera and we&apos;ll suggest the size and cut that suit you. Nothing is uploaded.</p>
              <Link href="/fit" className="btn mt-8 bg-white text-black hover:bg-neutral-200 hover:text-black">Find my size <ArrowIcon /></Link>
            </div>
            <div className="relative mx-auto h-64 md:h-80" aria-hidden>
              <svg viewBox="0 0 100 220" className="h-full" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d="M50 6c9 0 13 7 13 15s-5 16-13 16-13-8-13-16S41 6 50 6zM43 37v6c-9 3-17 4-20 12L7 108l7 3 17-40 2 34-4 105h16l5-88 5 88h16l-4-105 2-34 17 40 7-3-16-53c-3-8-11-9-20-12v-6" /><g stroke="#d9b676" strokeOpacity="1" strokeDasharray="3 3"><path d="M22 62h56M28 88h44M26 106h48" /></g></svg>
              <span className="scanline absolute inset-x-[-12%] top-0 h-px bg-[#d9b676] shadow-[0_0_18px_4px_rgba(217,182,118,0.55)]" />
            </div>
          </div>
        </Reveal>
      </section>

      {/* SHOP THE LOOK — lifestyle carousel */}
      <CarouselRow eyebrow="Get the look" title="Shop the look" item="w-[72%] sm:w-[44%] md:w-[31.5%]">
        {LOOKS.map((l) => (
          <Link key={l.title} href={l.href} className="group relative block aspect-[4/5] overflow-hidden rounded-2xl bg-neutral-200">
            <img src={l.img} alt={l.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1400ms] ease-out group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 text-white">
              <div><div className="font-display text-2xl md:text-3xl">{l.title}</div><div className="mt-1 text-xs text-white/75">{l.sub}</div></div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-neutral-900 transition-transform duration-500 group-hover:-rotate-45"><ArrowIcon width="16" height="16" /></span>
            </div>
          </Link>
        ))}
      </CarouselRow>

      {/* NEW ARRIVALS — product carousel */}
      {latest === null ? (
        <section className="mx-auto max-w-7xl px-4 py-14 md:px-6"><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <ProductSkeleton key={i} />)}</div></section>
      ) : (
        <CarouselRow eyebrow="Just in" title={forYou?.fresh.length ? 'New in your style' : 'New arrivals'} href="/shop" item="w-[46%] sm:w-[31%] md:w-[23.5%]">
          {(forYou?.fresh.length ? forYou.fresh : latest).map((p) => <ProductCard key={p.id} p={p} />)}
        </CarouselRow>
      )}

      {forYou && forYou.recent.length > 1 && (
        <CarouselRow eyebrow="Pick up where you left off" title="Recently viewed" item="w-[40%] sm:w-[26%] md:w-[18.5%]">
          {forYou.recent.map((p) => <ProductCard key={p.id} p={p} />)}
        </CarouselRow>
      )}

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
                  <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/70 to-transparent p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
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
