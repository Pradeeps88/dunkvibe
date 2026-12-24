'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { api, imgUrl, inr, Product } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';
import { useRouter } from 'next/navigation';
import { Advice, advise, forgetOldTryOn, buildProfile, clearFit, KEEP_DAYS, loadLook, saveLook, Feel, FitProfile, HEIGHT, JEANS_CHART, jeansSize, jeansStyle, loadFit, Pick, plausible, saveFit, Shape, SIZES, TEE_CHART, teeSize, WEIGHT } from '@/lib/fit';
import { Front, loadEngine, read, Side } from '@/lib/bodyscan';
import type { ScanResult } from '@/components/BodyScan';

const BodyScan = dynamic(() => import('@/components/BodyScan'), { ssr: false });
// the live camera try-on (client only: camera and WebGL)
const ARTryOn = dynamic(() => import('@/components/tryon/ARTryOn'), { ssr: false, loading: () => <div className="skeleton h-[70vh] rounded-3xl" /> });
type Look = { tee: string; jeans?: string };
import { bodyShape } from '@/lib/style';
const CM = 2.54;
const SHAPES: [Shape, string][] = [['men', "Men's"], ['women', "Women's"], ['', 'Skip']];
const FEELS: [Feel, string, string][] = [['fitted', 'Fitted', 'Close to the body'], ['regular', 'Regular', 'Everyday ease'], ['roomy', 'Roomy', 'Loose and relaxed']];
const heading = 'font-display text-3xl md:text-4xl';

export default function FitPage() {
  const [unit, setUnit] = useState<'cm' | 'ft'>('cm');
  const [cm, setCm] = useState(''); const [ft, setFt] = useState(''); const [inch, setInch] = useState('');
  const [kg, setKg] = useState(''); const [feel, setFeel] = useState<Feel>('regular'); const [shape, setShape] = useState<Shape>('');
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<'' | 'scan' | 'photos'>('');
  const [fit, setFit] = useState<FitProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const results = useRef<HTMLDivElement>(null), start = useRef<HTMLDivElement>(null);

  useEffect(() => {
    forgetOldTryOn();
    const f = loadFit();
    if (f) { setFit(f); setCm(String(f.height)); setKg(String(f.weight)); setFeel(f.feel); setShape(f.shape); }
    api('/products?limit=48').then((r) => setProducts(r.items)).catch(() => {});
  }, []);

  function base() {
    const height = unit === 'cm' ? Number(cm) : Math.round((Number(ft) * 12 + Number(inch || 0)) * CM);
    const weight = Number(kg);
    const msg = !(height >= HEIGHT[0] && height <= HEIGHT[1]) ? `Enter your height, between ${HEIGHT[0]} and ${HEIGHT[1]} cm (4′7″ to 7′0″). Our sizes are for adults.`
      : !kg ? 'Enter your weight too. Together with your height it makes the scan far more accurate.'
      : !(weight >= WEIGHT[0] && weight <= WEIGHT[1]) ? `Enter a weight between ${WEIGHT[0]} and ${WEIGHT[1]} kg.` : '';
    setErr(msg);
    if (msg) { start.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return null; }
    return { height, weight, feel, shape };
  }
  function finish(f: FitProfile) {
    setMode('');
    if (!plausible(f)) return setErr("That scan didn't read clearly. Try again in fitted clothes, against a plain wall, with good light.");
    setErr(''); saveFit(f); setFit(f);
    setTimeout(() => results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  function fromWidths(scan: ScanResult, source: 'scan' | 'photos') {
    const b = base(); if (!b) return setMode('');
    finish(buildProfile(b, scan, source));
  }
  const open = (m: 'scan' | 'photos') => {
    if (!base()) return;
    // iPhone asks before sharing the motion sensor, which tells the scan how far the phone leans. It works without it too.
    const ask = (window as any).DeviceOrientationEvent?.requestPermission;
    if (m === 'scan' && typeof ask === 'function') ask().catch(() => {});
    setMode(m); loadEngine().catch(() => {});
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-16">
      <div className="max-w-2xl">
        <p className="eyebrow">Fit scan</p>
        <h1 className="mt-3 font-display text-4xl leading-[1.05] md:text-6xl">Find your size in under a minute.</h1>
        <p className="mt-5 leading-relaxed text-neutral-600">Stand in front of your camera and we&apos;ll suggest the size and cut that suit you. The scan happens on your device: no photos or video are uploaded or saved.</p>
      </div>

      <div ref={start} className="mt-10 grid gap-6 md:grid-cols-2 md:gap-10">
        <form className="card space-y-6 md:p-8" onSubmit={(e) => { e.preventDefault(); open('scan'); }}>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor={unit === 'cm' ? 'h-cm' : 'h-ft'} className="field-label">Your height</label>
              <button type="button" className="mb-1.5 text-xs font-semibold text-brand-accent underline" onClick={() => setUnit(unit === 'cm' ? 'ft' : 'cm')}>Use {unit === 'cm' ? 'feet and inches' : 'cm'}</button>
            </div>
            {unit === 'cm' ? <input id="h-cm" className="input" inputMode="numeric" placeholder="e.g. 175 cm" value={cm} onChange={(e) => setCm(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              : <div className="grid grid-cols-2 gap-3"><input id="h-ft" aria-label="Feet" className="input" inputMode="numeric" placeholder="Feet" value={ft} onChange={(e) => setFt(e.target.value.replace(/\D/g, '').slice(0, 1))} /><input aria-label="Inches" className="input" inputMode="numeric" placeholder="Inches" value={inch} onChange={(e) => setInch(e.target.value.replace(/\D/g, '').slice(0, 2))} /></div>}
            <p className="mt-2 text-xs text-neutral-500">The scan uses this as its ruler, so be as exact as you can.</p>
          </div>
          <div>
            <label htmlFor="kg" className="field-label">Your weight</label>
            <input id="kg" className="input" inputMode="numeric" placeholder="e.g. 70 kg" value={kg} onChange={(e) => setKg(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </div>
          <fieldset>
            <legend className="field-label">Body type <span className="font-normal normal-case tracking-normal text-neutral-400">(optional, improves accuracy)</span></legend>
            <div className="grid grid-cols-3 gap-2">{SHAPES.map(([v, l]) => (
              <button key={l} type="button" aria-pressed={shape === v} onClick={() => setShape(v)} className={`rounded-xl border-2 px-2 py-2.5 text-sm font-semibold transition ${shape === v ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'}`}>{l}</button>))}</div>
          </fieldset>
          <fieldset>
            <legend className="field-label">How do you like your clothes to feel?</legend>
            <div className="grid grid-cols-3 gap-2">{FEELS.map(([v, l, d]) => (
              <button key={v} type="button" aria-pressed={feel === v} onClick={() => setFeel(v)} className={`rounded-xl border-2 px-2 py-3 text-center transition ${feel === v ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'}`}>
                <span className="block text-sm font-semibold">{l}</span><span className={`mt-0.5 block text-[11px] leading-tight ${feel === v ? 'text-white/70' : 'text-neutral-500'}`}>{d}</span>
              </button>))}</div>
          </fieldset>
          {err && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
          <button type="submit" className="btn w-full">Start camera scan</button>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
            <button type="button" onClick={() => open('photos')} className="text-neutral-600 underline underline-offset-4 hover:text-black">Use two photos</button>
            <button type="button" onClick={() => { const b = base(); if (b) finish(buildProfile(b, null, 'typed')); }} className="text-neutral-600 underline underline-offset-4 hover:text-black">Skip the camera</button>
          </div>
        </form>
        <div className="rounded-2xl bg-[#f4f1ec] p-6 md:p-8">
          <h2 className={heading}>For a good scan</h2>
          <ol className="mt-5 space-y-4 text-sm leading-relaxed text-neutral-700">
            {['Wear fitted clothes, like a vest and leggings or shorts. Loose ones make you look bigger than you are.', 'Stand your phone upright at waist height and step about 2.5 metres back, barefoot, in front of a plain wall in good light.', 'Face the camera and hold both arms straight out in front of you, at shoulder height.', 'When you hear the prompt, keep your arms out and turn slowly on the spot, all the way round. It takes about 15 seconds.'].map((t, i) => (
              <li key={t} className="flex gap-4"><span className="font-display text-2xl leading-none text-brand-accent">{i + 1}</span><span>{t}</span></li>))}
          </ol>
          <p className="mt-6 border-t border-black/10 pt-5 text-sm text-neutral-600">The front camera lets you scan alone, with spoken prompts. If someone can hold the phone, switch to the back camera.</p>
        </div>
      </div>

      {mode === 'scan' && <BodyScan onClose={() => setMode('')} onPhotos={() => setMode('photos')} onDone={(r) => fromWidths(r, 'scan')} />}
      {mode === 'photos' && <Photos onDone={(r) => fromWidths(r, 'photos')} onCancel={() => setMode('')} />}

      <div ref={results} className="scroll-mt-24">{fit && <Results fit={fit} products={products} onClear={() => { clearFit(); setFit(null); start.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} />}</div>
      <SizeGuide />
    </div>
  );
}

function Photos({ onDone, onCancel }: { onDone: (r: ScanResult) => void; onCancel: () => void }) {
  const [got, setGot] = useState<{ front?: Front; side?: Side }>({});
  type Two = 'front' | 'side';
  const [note, setNote] = useState<Partial<Record<'front' | 'side', string>>>({});
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, []);
  async function pick(view: Two, file?: File) {
    if (!file) return;
    setNote((n) => ({ ...n, [view]: 'Reading your photo…' }));
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const r = read(await loadEngine(), img, view);
      setGot((g) => ({ ...g, [view]: r.ok ? (r.sizes as Front & Side) : undefined })); setNote((n) => ({ ...n, [view]: r.ok ? 'Looks good' : `${r.hint}, then pick another photo.` }));
    } catch (e: any) { setNote((n) => ({ ...n, [view]: e?.name === 'UnsupportedError' ? 'This browser is too old to read photos. Update it, or use Chrome, Safari or Firefox.' : "We couldn't read that photo. Try a JPG or PNG." })); } finally { URL.revokeObjectURL(url); }
  }
  return (
    <div ref={box} className="card mt-6 md:p-8">
      <h2 className={heading}>Use two photos</h2>
      <p className="mt-2 text-sm text-neutral-600">Head to toe, phone upright. They are read on your device and never uploaded.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{(['front', 'side'] as const).map((v) => (
        <label key={v} className={`flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed p-6 text-center transition focus-within:ring-2 focus-within:ring-brand-accent hover:border-neutral-900 ${got[v] ? 'border-emerald-500 bg-emerald-50' : 'border-neutral-300'}`}>
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { pick(v, e.target.files?.[0]); e.target.value = ''; }} />
          <span className="font-semibold">{v === 'front' ? 'Front photo' : 'Side photo'}</span>
          <span className="mt-1 text-sm text-neutral-500">{v === 'front' ? 'Arms slightly away from your sides' : 'Side-on, feet together, arms straight out in front'}</span>
          <span aria-live="polite" className="mt-3 text-sm font-medium">{note[v] ?? 'Choose photo'}</span>
        </label>))}</div>
      <div className="mt-6 flex flex-wrap gap-3"><button type="button" disabled={!got.front || !got.side} onClick={() => onDone({ front: got.front!, side: got.side! })} className="btn">See my size</button><button type="button" onClick={onCancel} className="px-4 text-sm underline">Cancel</button></div>
    </div>
  );
}

function Results({ fit, products, onClear }: { fit: FitProfile; products: Product[]; onClear: () => void }) {
  const list = advise(products, fit);
  const cut = jeansStyle(fit); // worked out from the measurements alone, so sizes show even if the product list can't load
  const tiles: [string, string, Pick, string][] = [
    ['T-shirts', 'Regular fit', teeSize(fit, fit.feel), 'Sized to your chest, with normal ease through the body.'],
    ['Jeans', cut.style === 'baggy' ? 'Baggy fit' : 'Straight fit', jeansSize(fit, fit.feel, cut.style === 'baggy'), cut.why],
  ];
  return (
    <section className="mt-14 border-t border-neutral-200 pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">Your fit</p><h2 className="mt-3 font-display text-4xl md:text-5xl">Here&apos;s what will suit you.</h2></div>
        <button type="button" onClick={onClear} className="text-sm text-neutral-500 underline">Delete my measurements</button>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">{tiles.map(([t, style, pick, why]) => (
        <div key={t} className="flex items-center gap-6 rounded-3xl bg-neutral-950 p-6 text-white md:p-8">
          <span className="min-w-20 font-display text-7xl leading-none text-[#d9b676]">{pick.size ?? '–'}</span>
          <div><div className="text-lg font-semibold">{t}{pick.size && ` · ${style}`}</div>
            <p className="mt-1 text-sm text-white/70">{pick.size ? why : `You're ${pick.outside === 'small' ? 'below our smallest' : 'above our largest'} size, so we'd rather not suggest one that won't fit.`}{pick.size && pick.between && ` You're close to size ${pick.between} too.`}</p></div>
        </div>))}</div>
      <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-2xl bg-neutral-200 text-center">{(['chest', 'waist', 'hip'] as const).map((k) => (
        <div key={k} className="bg-white py-4"><dt className="text-xs capitalize text-neutral-500">{k}</dt><dd className="mt-1 font-semibold">{fit[k]} cm <span className="font-normal text-neutral-400">({Math.round(fit[k] / CM)}″)</span></dd></div>))}</dl>
      <p className="mt-4 text-sm leading-relaxed text-neutral-600">
        {fit.source === 'typed' ? 'This is a typical size for your height and weight. Scan with your camera for advice based on your own shape.'
          : fit.sure ? 'Your scan and your height and weight agree.'
          : "Part of your scan didn't match your height and weight, so we leaned on those instead. Loose clothing is the usual cause: scan again in something fitted for a closer reading."} {`For 4 in 5 people, these are within ${fit.err} cm of a tape measure.`} Between two sizes? Compare with the size guide below.
      </p>
      <StyleAnd3D fit={fit} products={products} />
      {list.length > 0 && <>
        <h3 className="mt-12 font-display text-3xl">Picked for you, in your size</h3>
        <p className="mt-1 text-sm text-neutral-600">Your size is already selected. Change it if you like, then add to cart.</p>
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{list.map((a) => <FitCard key={a.product.id} a={a} />)}</div>
      </>}
    </section>
  );
}

/** Body shape, the outfits that suit it, and the 3D try-on. */
function StyleAnd3D({ fit, products }: { fit: FitProfile; products: Product[] }) {
  const style = bodyShape(fit);
  const [look, setLook] = useState<Look>(() => loadLook<Look>() ?? { tee: style.outfits[0].tee, jeans: style.outfits[0].jeans });
  // the outfit's tee, as the shop's own product
  const teeSlug = products.find((p) => p.category.slug === 't-shirts' && p.slug.endsWith(`-${look.tee}`))?.slug;
  const cut = look.jeans; // the outfit's jeans, as the shop's own product of that cut
  const jeansSlug = cut ? products.find((p) => /jeans/i.test(p.slug) && `${p.fit ?? ''} ${p.slug}`.toLowerCase().includes(cut))?.slug : undefined;
  const viewer = useRef<HTMLDivElement>(null);
  const change = (l: Look) => { setLook(l); saveLook(l); };
  const wear = (o: { tee: string; jeans: 'straight' | 'baggy' }) => { change({ tee: o.tee, jeans: o.jeans }); viewer.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <>
      <div className="mt-12 grid gap-6 rounded-3xl bg-[#f4f1ec] p-6 md:grid-cols-[1.1fr_1fr] md:p-10">
        <div>
          <p className="eyebrow">Your body shape</p>
          <h3 className="mt-3 font-display text-3xl md:text-4xl">{style.label}</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">{style.summary}</p>
          <ul className="mt-5 space-y-2.5 text-sm text-neutral-800">{style.tips.map((t) => <li key={t} className="flex gap-3"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-accent" />{t}</li>)}</ul>
          <p className="mt-4 text-sm text-neutral-600"><b className="text-neutral-900">Skip:</b> {style.avoid}</p>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em]">Outfits for your shape</p>
          <div className="mt-3 space-y-3">{style.outfits.map((o) => (
            <div key={o.name} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3"><b className="text-sm">{o.name}</b><button type="button" onClick={() => wear(o)} className="shrink-0 text-xs font-semibold text-brand-accent underline underline-offset-4">See it on me</button></div>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">{o.why}</p>
            </div>))}</div>
        </div>
      </div>
      <div ref={viewer} className="mt-12 scroll-mt-24">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div><p className="eyebrow">Try it on</p><h3 className="mt-3 font-display text-3xl md:text-4xl">Your size, on you, live.</h3></div>
          <p className="max-w-sm text-xs leading-relaxed text-neutral-500">Open your camera and the tee is fitted to your body in 3D, cut in your size. Everything runs on this device: nothing is uploaded or stored.</p>
        </div>
        {products.length > 0 ? <ARTryOn products={products} initialSlug={teeSlug} initialJeans={jeansSlug} embedded /> : <p className="text-sm text-neutral-500">Loading the clothes…</p>}
      </div>
    </>
  );
}

/** A suggested garment with the shopper's size already chosen, ready to add to cart. */
function FitCard({ a: { product: p, pick, reason, best } }: { a: Advice }) {
  const { user, refreshCart } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const open = (s: string) => p.variants.some((v) => v.size === s && v.stock > 0);
  const [size, setSize] = useState(pick.size && open(pick.size) ? pick.size : '');
  const [busy, setBusy] = useState(false);
  const v = p.variants.find((x) => x.size === size);
  async function add() {
    if (!user) return router.push('/login');
    if (user.role !== 'CUSTOMER') return toast('Only customer accounts can shop', 'err');
    if (!v) return toast('Please select a size', 'err');
    setBusy(true);
    try {
      const cart = await api<any[]>('/cart');
      const have = cart.find((c) => c.variantId === v.id)?.quantity ?? 0;
      await api('/cart', { method: 'POST', body: JSON.stringify({ variantId: v.id, quantity: have + 1 }) });
      refreshCart(); toast(`${p.name} (${v.size}) added to cart`);
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200">
      <Link href={`/product/${p.slug}${size ? `?size=${size}` : ''}`} className="group relative block aspect-[3/4] overflow-hidden bg-neutral-100">
        <img src={imgUrl(p.imageUrl)} alt={p.name} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
        {best && <span className="absolute left-3 top-3 rounded-full bg-neutral-900 px-3 py-1.5 text-[10px] font-semibold text-white">Suits you</span>}
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <Link href={`/product/${p.slug}${size ? `?size=${size}` : ''}`} className="text-sm font-semibold hover:underline">{p.name}</Link>
        <div className="mt-1 text-sm text-neutral-500">{inr(p.price)}</div>
        <p className="mt-2 text-xs leading-relaxed text-neutral-600">{reason}</p>
        <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Size for ${p.name}`}>{p.variants.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={size === x.size} disabled={!x.stock} onClick={() => setSize(x.size)}
            className={`relative h-9 min-w-9 rounded-lg border-2 px-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-30 ${size === x.size ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'}`}>
            {x.size}{x.size === pick.size && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[#d9b676]" aria-label="your size" />}
          </button>))}</div>
        <p className="mt-2 min-h-4 text-[11px] text-neutral-500">{!pick.size ? "We don't have your size in this style yet." : !open(pick.size) ? `Your size, ${pick.size}, is out of stock.` : size === pick.size ? `Size ${size} selected for you` : `Your scan suggests ${pick.size}`}</p>
        <button type="button" onClick={add} disabled={busy || !v} className="btn mt-auto h-11 w-full whitespace-nowrap px-2 text-[10px] tracking-[0.1em] sm:text-[11px]">{busy ? 'Adding…' : v ? `Add ${v.size} to cart` : 'Choose a size'}</button>
      </div>
    </div>
  );
}

function SizeGuide() {
  const cell = 'border-t border-neutral-200 px-3 py-3 text-center text-sm', r = ([a, b]: [number, number]) => `${a}–${b}`;
  return (
    <section id="size-guide" className="mt-16 scroll-mt-24 border-t border-neutral-200 pt-12">
      <h2 className={heading}>Size guide</h2>
      <p className="mt-2 text-sm text-neutral-600">Body measurements in cm. Measure yourself, not your clothes.</p>
      <div className="mt-6 overflow-x-auto rounded-2xl border border-neutral-200">
        <table className="w-full min-w-[480px]"><thead><tr>{['Size', 'Chest (tees)', 'Waist (jeans)', 'Hip (jeans)'].map((t) => <th key={t} scope="col" className="bg-neutral-50 px-3 py-3 text-xs font-semibold text-neutral-600">{t}</th>)}</tr></thead>
          <tbody>{SIZES.map((s) => <tr key={s}><th scope="row" className={`${cell} font-bold`}>{s}</th><td className={cell}>{r(TEE_CHART[s].chest)}</td><td className={cell}>{r(JEANS_CHART[s].waist)}</td><td className={cell}>{r(JEANS_CHART[s].hip)}</td></tr>)}</tbody></table>
      </div>
    </section>
  );
}
