'use client';
// The AR fitting room: the shopper's camera (or a full-length photo), body tracking on the device, and the selected
// outfit (a tee and, if chosen, jeans) as rigged 3D garments that follow their shoulders, arms, hips and legs, front
// or back as they turn. Colour, style and size switch instantly; the look goes to the cart. No camera frame is
// uploaded or stored.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as THREE from 'three';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { imgUrl, inr, Product } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';
import { FitProfile, forgetOldTryOn, loadFit, pickFor, Size, SIZES, typical } from '@/lib/fit';
import { aiSupported } from '@/lib/bodyscan';
import { BodyData, loadBody } from '@/lib/body3d';
import { JeansSet, loadJeans, loadTees, TeeRef } from '@/lib/ghost';
import { addOne } from '@/lib/cart';
import { BodyDims, buildOutfit, Outfit } from '@/lib/tryon/garment';
import { BodyTracker, solve, Sway } from '@/lib/tryon/rig';
import { PartTextures, TryOnScene } from '@/lib/tryon/engine';
import { cameraProblem, CameraProblem, detect, loadLiveEngine, openCamera, webglAvailable } from '@/lib/tryon/pose';
import { arJeans, arProducts, jeansAssets, jeansCut, teeAssets, teeKey } from '@/lib/tryon/catalog';
import CapturePreview from './CapturePreview';

type Phase = 'intro' | 'starting' | 'live' | 'photo' | 'error';
type Problem = CameraProblem | 'webgl' | 'ai' | 'assets';
const PROBLEM: Record<Problem, { title: string; text: string; photo: boolean }> = {
  denied: { title: 'Camera access is off', text: 'Allow the camera for this site, then try again. iPhone: Settings › Safari › Camera › Allow. Android Chrome: tap the icon left of the address › Permissions › Camera.', photo: true },
  nocamera: { title: 'No camera found', text: 'This device has no camera we can use. You can try the tee on a full-length photo instead.', photo: true },
  busy: { title: 'Camera is busy', text: 'Another app or tab is using the camera. Close it and try again.', photo: true },
  insecure: { title: 'Camera needs a secure page', text: 'Open this page over https to use the camera.', photo: true },
  unknown: { title: "The camera couldn't start", text: 'Please try again. If it keeps failing, restart the browser.', photo: true },
  webgl: { title: "3D isn't available in this browser", text: 'WebGL is turned off or not supported. Update your browser (Safari, Chrome, Edge or Firefox), or browse the product photos instead.', photo: false },
  ai: { title: "Body tracking isn't supported here", text: 'This browser is too old to run on-device body tracking. Update to iOS 16.4 or later, or the latest Chrome, Edge or Firefox.', photo: false },
  assets: { title: "The garment couldn't load", text: 'Check your connection and try again.', photo: false },
};
const color = (c: [number, number, number]) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
const short = (p: Product) => p.name.replace('DV Essential Tee — ', '');
const TIMERS = [0, 3, 5, 10] as const;

const dimsFrom = (f: FitProfile | null): BodyDims => {
  if (f) return { height: f.height, chest: f.chest, waist: f.waist, hip: f.hip, sex: f.shape === 'women' ? 'female' : 'male' };
  const t = typical(175, 72, 'men'); return { height: 175, ...t, sex: 'male' };
};
const mobileDevice = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4);

/** `embedded`: shown inside another page (the fit page): a card, and the address bar is left alone. */
export default function ARTryOn({ products, initialSlug, initialSize, initialJeans, embedded = false }: { products: Product[]; initialSlug?: string; initialSize?: string; initialJeans?: string; embedded?: boolean }) {
  const router = useRouter();
  const { user, refreshCart } = useAuth();
  const toast = useToast();
  const mount = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const scene = useRef<TryOnScene | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const pose = useRef<PoseLandmarker | null>(null);
  const photo = useRef<HTMLImageElement | null>(null);
  const photoDirty = useRef(false);
  const tracker = useRef(new BodyTracker());
  const sway = useRef(new Sway());
  const arms = useRef<{ L?: THREE.Vector3; R?: THREE.Vector3 }>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>('intro');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [hint, setHint] = useState('');
  const [seen, setSeen] = useState<'' | 'front' | 'back'>(''); // someone is tracked, and which way they face
  const [assets, setAssets] = useState<{ body: BodyData; tees: Record<string, TeeRef>; jeans: Record<string, JeansSet> } | null>(null);
  const [garment, setGarment] = useState<'loading' | 'ready' | 'error'>('loading');
  const [fit, setFit] = useState<FitProfile | null>(null);
  const [slug, setSlug] = useState(initialSlug ?? '');
  const [size, setSize] = useState<Size | ''>((SIZES as readonly string[]).includes(initialSize ?? '') ? (initialSize as Size) : '');
  const [shot, setShot] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(3);
  const [jeansSlug, setJeansSlug] = useState(initialJeans ?? ''); // '' = the first pair, 'none' = tee only
  const [jeansSize, setJeansSize] = useState<Size | ''>('');
  const [editing, setEditing] = useState<'tee' | 'jeans'>('tee'); // whose sizes the phone controls show
  const [photoSide, setPhotoSide] = useState<'auto' | 'front' | 'back'>('auto'); // a photo can be marked as a back view
  const photoSideRef = useRef(photoSide);
  useEffect(() => { photoSideRef.current = photoSide; photoDirty.current = true; }, [photoSide]);
  const [adding, setAdding] = useState(false);
  const [ready3d, setReady3d] = useState(false);
  const [paused, setPaused] = useState('');

  const list = useMemo(() => (assets ? arProducts(products, assets.tees) : []), [products, assets]);
  const product = list.find((p) => p.slug === slug) ?? list[0];
  const suggested = product && fit ? pickFor(product, fit).size : null;
  const chosen: Size = size || suggested || 'M';
  const variant = product?.variants.find((v) => v.size === chosen);
  const jeansList = useMemo(() => (assets ? arJeans(products, assets.jeans) : []), [products, assets]);
  const pair = jeansSlug === 'none' ? undefined : jeansList.find((p) => p.slug === jeansSlug) ?? jeansList[0];
  const jeansSuggested = pair && fit ? pickFor(pair, fit).size : null;
  const jeansChosen: Size = jeansSize || jeansSuggested || 'M';
  const jeansVariant = pair?.variants.find((v) => v.size === jeansChosen);
  // a new pick from outside (an outfit card on the fit page)
  useEffect(() => { if (initialSlug) { setSlug(initialSlug); setSize(''); } }, [initialSlug]);
  useEffect(() => { if (initialJeans) { setJeansSlug(initialJeans); setJeansSize(''); } }, [initialJeans]);

  // what the page needs before anything can be drawn
  useEffect(() => {
    setFit(loadFit()); forgetOldTryOn();
    if (!webglAvailable()) { setProblem('webgl'); setPhase('error'); return; }
    Promise.all([loadBody(), loadTees(), loadJeans().catch(() => ({}))]).then(([body, tees, jeans]) => setAssets({ body, tees, jeans })).catch(() => { setProblem('assets'); setPhase('error'); });
  }, []);

  // keep the address in step with the choice, so the look can be shared or reopened
  useEffect(() => {
    if (!product || embedded) return;
    const q = new URLSearchParams({ product: product.slug, size: chosen, jeans: pair?.slug ?? 'none' });
    router.replace(`/try-on?${q}`, { scroll: false });
  }, [product, chosen, pair, router, embedded]);

  // the scene: made once the stage is on screen
  useEffect(() => {
    const el = mount.current; if (!el || problem === 'webgl') return;
    let s: TryOnScene;
    try { s = new TryOnScene(el, mobileDevice()); } catch { setProblem('webgl'); setPhase('error'); return; }
    scene.current = s; setReady3d(true);
    const size = () => s.resize(el.clientWidth, el.clientHeight);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null; ro?.observe(el); if (!ro) window.addEventListener('resize', size); size();
    return () => { if (ro) ro.disconnect(); else window.removeEventListener('resize', size); s.dispose(); scene.current = null; setReady3d(false); };
  }, [problem]);

  // the outfit: rebuilt when a colour, style, size or the body changes (each one is kept, so switching back is instant)
  const outfits = useRef(new Map<string, Outfit>());
  const currentBind = useRef<Outfit['bind'] | null>(null); // the bind pose of the outfit that is on
  const hasJeans = useRef(false);
  useEffect(() => { hasJeans.current = !!pair; }, [pair]);
  const textures = useRef(new Map<string, Promise<PartTextures>>());
  const loadTex = useCallback((key: string, urls: { front: string; back: string; side: string; print?: string }, inside: [number, number, number]) => {
    let t = textures.current.get(key);
    if (!t) {
      const loader = new THREE.TextureLoader();
      const one = (u: string, tile = false) => loader.loadAsync(u).then((x) => { x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; if (tile) x.wrapS = x.wrapT = THREE.MirroredRepeatWrapping; return x; });
      t = Promise.all([one(urls.front), one(urls.back), one(urls.side, true), urls.print ? one(urls.print) : Promise.resolve(null)])
        .then(([front, back, side, print]) => ({ front, back, side, print, inside: color(inside) }));
      t.catch(() => textures.current.delete(key)); textures.current.set(key, t);
    }
    return t;
  }, []);
  useEffect(() => {
    const s = scene.current; if (!s || !assets || !product) return;
    const shop = assets.tees[teeKey(product)]; if (!shop) return;
    const set = pair ? assets.jeans[pair.slug] : null;
    let live = true; setGarment('loading');
    const dims = dimsFrom(fit), key = `${product.slug}|${chosen}|${pair?.slug ?? '-'}|${jeansChosen}|${dims.height}|${dims.chest}|${dims.waist}|${dims.sex}`;
    // let the spinner paint before the (brief) build
    const timer = setTimeout(() => {
      let o = outfits.current.get(key);
      try {
        if (!o) {
          o = buildOutfit(assets.body, dims, chosen, shop, pair && set ? { kind: jeansCut(pair), size: jeansChosen, set } : null, mobileDevice() ? 1 : 2);
          outfits.current.set(key, o);
        }
      } catch { if (live) setGarment('error'); return; }
      Promise.all([loadTex(product.slug, teeAssets(product), shop.inside), pair && set ? loadTex(pair.slug, jeansAssets(pair), set.inside) : null])
        .then(([tee, jeans]) => {
          if (!live || !scene.current) return;
          scene.current.setOutfit(o!, { tee, jeans }); currentBind.current = o!.bind; photoDirty.current = true; setGarment('ready');
        }).catch(() => { if (live) setGarment('error'); });
    }, 30);
    return () => { live = false; clearTimeout(timer); };
  }, [assets, product, chosen, pair, jeansChosen, fit, ready3d, loadTex]);

  // the frame loop: track, fit, draw
  useEffect(() => {
    if (phase !== 'live' && phase !== 'photo') return;
    let raf = 0, frames = 0, lastT = -1, lastDetect = 0, lastHint = '', lastSeen = '', lastStep = 0;
    const minGap = mobileDevice() ? 40 : 0; // phones: about 25 tracked frames a second keeps them cool
    const setH = (h: string) => { if (h !== lastHint) { lastHint = h; setHint(h); } };
    const setS = (v: '' | 'front' | 'back') => { if (v !== lastSeen) { lastSeen = v; setSeen(v); } };
    const step = (src: HTMLVideoElement | HTMLImageElement, sw: number, sh: number, still: boolean, now: number) => {
      const s = scene.current, p = pose.current; if (!s || !p) return;
      const d = detect(p, src, sw, sh);
      if (!d) { s.setPose(null); setS(''); setH(''); return; }
      const t = tracker.current.update(d.points, d.world, s.toScreen, still && photoSideRef.current !== 'auto' ? photoSideRef.current : 'side', now, still);
      if (!t) { s.setPose(null); setS(''); setH('Show both shoulders to the camera'); return; }
      setS(t.facing);
      if (t.shoulderPx < Math.min(s.renderer.domElement.clientWidth, 600) * 0.12) setH('Come a little closer');
      else setH(t.hint || (hasJeans.current && !t.legs ? 'Step back to see the jeans: knees in view' : ''));
      const bind = currentBind.current; if (!bind) return;
      const dt = still ? 0 : lastStep ? Math.min(0.1, (now - lastStep) / 1000) : 1 / 30; lastStep = now;
      s.setPose(solve(t, bind, sway.current, dt, arms.current), still ? 1 : dt);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = scene.current; if (!s) return;
      if (currentBind.current) {
        if (phase === 'live') {
          const v = video.current;
          if (v && v.readyState >= 2 && v.currentTime !== lastT && now - lastDetect >= minGap) { lastT = v.currentTime; lastDetect = now; step(v, v.videoWidth, v.videoHeight, false, now); }
        } else if (photo.current && photoDirty.current) {
          photoDirty.current = false; tracker.current.reset(); sway.current.reset();
          const im = photo.current; step(im, im.naturalWidth, im.naturalHeight, true, now);
        }
      }
      if (++frames % 30 === 1) s.matchLight();
      s.render();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const start = useCallback(async (side: 'user' | 'environment' = facing) => {
    if (!aiSupported()) { setProblem('ai'); setPhase('error'); return; }
    setPhase('starting'); setProblem(null); setPaused('');
    try {
      const [st, engine] = await Promise.all([openCamera(side), loadLiveEngine()]);
      stopCamera(); stream.current = st; pose.current = engine;
      const v = video.current!; v.srcObject = st; v.muted = true; v.playsInline = true;
      await v.play();
      await new Promise<void>((ok) => { if (v.videoWidth) ok(); else v.onloadedmetadata = () => ok(); });
      photo.current = null; tracker.current.reset(); sway.current.reset(); arms.current = {};
      scene.current?.setSource(v, v.videoWidth, v.videoHeight);
      setFacing(side); setPhase('live');
    } catch (e) {
      stopCamera();
      if ((e as Error)?.name === 'UnsupportedError') { setProblem('ai'); setPhase('error'); return; }
      setProblem(cameraProblem(e)); setPhase('error');
    }
  }, [facing, stopCamera]);

  const stop = useCallback(() => { stopCamera(); scene.current?.setPose(null); setPhase('intro'); setHint(''); }, [stopCamera]);

  // a full-length photo instead of the camera: read on the device, never uploaded
  const openPhoto = async (f: File | undefined) => {
    if (!f) return;
    if (!aiSupported()) { setProblem('ai'); setPhase('error'); return; }
    setPhase('starting'); stopCamera();
    try {
      pose.current = await loadLiveEngine();
      const url = URL.createObjectURL(f), im = new Image();
      await new Promise<void>((ok, no) => { im.onload = () => ok(); im.onerror = no; im.src = url; });
      if (photo.current?.src.startsWith('blob:')) URL.revokeObjectURL(photo.current.src);
      photo.current = im; photoDirty.current = true; setPhotoSide('auto');
      scene.current?.setSource(im, im.naturalWidth, im.naturalHeight); setFacing('environment'); setPhase('photo');
    } catch { setProblem('unknown'); setPhase('error'); }
  };

  // leaving the tab stops the camera (iPhones stop it anyway); coming back offers to resume
  useEffect(() => {
    const vis = () => { if (document.hidden && stream.current) { stop(); setPaused('The camera stopped while the page was in the background.'); } };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); stopCamera(); if (photo.current?.src.startsWith('blob:')) URL.revokeObjectURL(photo.current.src); };
  }, [stop, stopCamera]);

  // re-run the photo when the outfit changes
  useEffect(() => { photoDirty.current = true; tracker.current.reset(); }, [garment, chosen, jeansChosen]);

  const capture = () => {
    const wait = timer;
    const take = () => { const s = scene.current; if (s) setShot(s.capture()); setCount(0); };
    if (!wait) return take();
    setCount(wait);
    let n = wait; const id = setInterval(() => { n -= 1; setCount(n); if (n <= 0) { clearInterval(id); take(); } }, 1000);
  };

  // adds the tee, the jeans, or the whole look in the sizes on screen
  const addToCart = async (which: 'tee' | 'jeans' | 'look') => {
    if (!user) return router.push('/login');
    if (user.role !== 'CUSTOMER') return toast('Only customer accounts can shop', 'err');
    const items: [Product, Size, typeof variant][] = [];
    if (which !== 'jeans' && product) items.push([product, chosen, variant]);
    if (which !== 'tee' && pair) items.push([pair, jeansChosen, jeansVariant]);
    if (!items.length) return;
    const out = items.find(([, , v]) => !v || v.stock < 1);
    if (out) return toast(`${short(out[0])} in size ${out[1]} is out of stock`, 'err');
    setAdding(true);
    try {
      for (const [, , v] of items) await addOne(v!.id);
      refreshCart(); toast(items.length > 1 ? 'The look is in your cart' : `${short(items[0][0])} (${items[0][1]}) added to cart`); setShot(null);
    } catch (e) { toast((e as Error).message, 'err'); } finally { setAdding(false); }
  };

  const mirror = phase === 'live' && facing === 'user';
  const name = product ? short(product) : '';
  const P = problem ? PROBLEM[problem] : null;
  const on = phase === 'live' || phase === 'photo';
  const total = (product?.price ?? 0) + (pair?.price ?? 0);
  const lookName = [product && `${name} tee · ${chosen}`, pair && `${short(pair)} · ${jeansChosen}`].filter(Boolean).join(' + ');
  const inStock = (v: typeof variant) => !!v && v.stock > 0;
  const lookOk = inStock(variant) && (!pair || inStock(jeansVariant));

  // a product as a picture tile: the shop's own photo, its name beneath
  const thumb = (p: Product, active: boolean, pick: () => void, dark: boolean, label = short(p)) => (
    <button key={p.id} type="button" role="radio" aria-checked={active} onClick={pick} title={p.name}
      className={`group w-[64px] shrink-0 text-center transition ${dark ? 'text-white' : 'text-neutral-900'}`}>
      <span className={`relative block h-[64px] w-[64px] overflow-hidden rounded-2xl bg-neutral-100 ring-offset-2 transition ${active ? `ring-2 ${dark ? 'ring-white ring-offset-black/0' : 'ring-neutral-900'}` : 'opacity-80 group-hover:opacity-100'}`}>
        {p.imageUrl ? <img src={imgUrl(p.imageUrl)} alt="" loading="lazy" decoding="async" width={64} height={64} className="h-full w-full object-cover" /> : <span className="block h-full w-full" style={{ background: p.color }} />}
      </span>
      <span className={`mt-1 block truncate text-[10px] font-semibold ${active ? '' : 'opacity-70'}`}>{label}</span>
    </button>
  );
  const noJeans = (dark: boolean) => (
    <button type="button" role="radio" aria-checked={!pair} onClick={() => setJeansSlug('none')} title="Tee only"
      className={`group w-[64px] shrink-0 text-center ${dark ? 'text-white' : 'text-neutral-900'}`}>
      <span className={`flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-dashed text-[10px] font-semibold transition ${dark ? 'border-white/40 bg-white/5' : 'border-neutral-300 bg-neutral-50'} ${!pair ? `ring-2 ring-offset-2 ${dark ? 'ring-white' : 'ring-neutral-900'}` : 'opacity-80 group-hover:opacity-100'}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><circle cx="12" cy="12" r="8" /><path d="M6.5 17.5l11-11" /></svg>
      </span>
      <span className={`mt-1 block text-[10px] font-semibold ${!pair ? '' : 'opacity-70'}`}>Tee only</span>
    </button>
  );
  const sizes = (p: Product | undefined, sel: Size, hint: Size | null, pick: (s: Size) => void, dark: boolean, label: string) => (
    <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
      {SIZES.map((s) => {
        const v = p?.variants.find((x) => x.size === s), out = !v || v.stock < 1;
        return (
          <button key={s} type="button" role="radio" aria-checked={sel === s} onClick={() => pick(s)} disabled={out} title={out ? `${s} is out of stock` : hint === s ? `${s}: your suggested size` : s}
            className={`relative h-10 min-w-10 flex-1 rounded-xl border px-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-30 sm:flex-none ${sel === s ? (dark ? 'border-white bg-white text-black' : 'border-neutral-900 bg-neutral-900 text-white') : dark ? 'border-white/25 bg-black/30 text-white backdrop-blur' : 'border-neutral-200 hover:border-neutral-900'}`}>
            {s}{hint === s && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-brand-gold ring-2 ring-white" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
  const teeTiles = (dark: boolean) => list.map((p) => thumb(p, p.slug === product?.slug, () => { setSlug(p.slug); setSize(''); setEditing('tee'); }, dark));
  const jeansTiles = (dark: boolean) => jeansList.map((p) => thumb(p, p.slug === pair?.slug, () => { setJeansSlug(p.slug); setJeansSize(''); setEditing('jeans'); }, dark, jeansCut(p) === 'baggy' ? 'Baggy' : 'Straight'));

  return (
    <div className={embedded ? 'overflow-hidden rounded-3xl bg-neutral-950' : 'bg-neutral-950'}>
      <div className={embedded ? 'grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6 lg:p-6' : 'mx-auto grid max-w-7xl lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8 lg:px-6 lg:py-8'}>
        {/* the stage: fills the phone screen below the header; a tall card on larger screens */}
        <section aria-label="AR fitting room" className={`relative overflow-hidden bg-black text-white lg:rounded-3xl lg:ring-1 lg:ring-white/10 ${embedded ? 'h-[80vh] supports-[height:100svh]:h-[80svh] lg:h-[min(78vh,820px)]' : 'h-[calc(100vh-72px)] supports-[height:100svh]:h-[calc(100svh-72px-env(safe-area-inset-top))] lg:h-[min(82vh,880px)] lg:supports-[height:100svh]:h-[min(82svh,880px)]'}`}>
          <div ref={mount} className={`absolute inset-0 ${mirror ? '-scale-x-100' : ''}`} aria-hidden />
          {/* kept "visible" (1px, transparent): iOS Safari stops updating video frames that are display:none */}
          <video ref={video} className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" playsInline muted autoPlay aria-hidden />

          {/* a body outline to step into until someone is found */}
          {phase === 'live' && garment === 'ready' && !seen && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 pb-28 pt-16" aria-hidden>
              <svg viewBox="0 0 200 430" className="h-[62%] max-h-[560px] animate-pulse text-white/80 drop-shadow-[0_0_12px_rgba(0,0,0,0.5)]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="7 7" strokeLinejoin="round">
                <circle cx="100" cy="40" r="26" />
                <path d="M88 68v12c-22 3-38 8-46 20-9 14-11 32-12 52l-5 96c0 9 13 9 15 1l10-92h6l-3 92 3 175h34l7-140h6l7 140h34l3-175-3-92h6l10 92c2 8 15 8 15-1l-5-96c-1-20-3-38-12-52-8-12-24-17-46-20V68" />
              </svg>
            </div>
          )}

          {/* top: what's on, and which side the camera sees */}
          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/65 via-black/25 to-transparent p-4 pb-10">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.25em] text-white/75">
                {phase === 'live' && <span className="relative flex h-2 w-2" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" /></span>}
                {phase === 'live' ? 'Live fitting room' : phase === 'photo' ? 'Photo fitting' : 'Fitting room'}
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold">{product ? lookName : 'Loading…'}</p>
            </div>
            {phase === 'photo' && seen && (
              <button type="button" onClick={() => setPhotoSide(seen === 'back' ? 'front' : 'back')} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold backdrop-blur-md hover:bg-white/25" title="Tap if the photo shows the other side">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" /></svg>
                {seen === 'back' ? 'Back view · switch' : 'Front view · switch'}
              </button>
            )}
            {phase === 'live' && seen && (
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold backdrop-blur-md" aria-live="polite">
                <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition-transform ${seen === 'back' ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 5v14M5 12l7 7 7-7" /></svg>
                {seen === 'back' ? 'Back view' : 'Front view'}
              </span>
            )}
          </div>
          {on && (hint || garment !== 'ready' || (phase === 'live' && !seen)) && (
            <p role="status" className="absolute left-1/2 top-[76px] max-w-[90%] -translate-x-1/2 truncate rounded-full bg-black/55 px-4 py-2 text-xs font-medium backdrop-blur-md">
              {garment === 'loading' ? 'Preparing your look…' : garment === 'error' ? "The outfit couldn't load" : hint || 'Step back until your head to knees fit the outline'}
            </p>
          )}
          {phase === 'live' && garment === 'ready' && seen === 'front' && !hint && <p className="pointer-events-none absolute left-1/2 top-[76px] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/35 px-3 py-1.5 text-[11px] text-white/85 backdrop-blur-md">Turn around to see the back</p>}

          {/* before the camera: what happens and the privacy promise */}
          {phase === 'intro' && (
            <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_top,#2a2420,#0a0a0a_70%)] p-6">
              <div className="max-w-sm text-center">
                <p className="eyebrow text-brand-gold">Virtual try-on</p>
                <h2 className="mt-3 font-display text-4xl leading-tight">See the look on you, live</h2>
                <p className="mt-3 text-sm leading-relaxed text-white/75">Stand about 2 m from your camera so your head to knees are in view. The tee and jeans move with you, and turning round shows the back.</p>
                {list.length > 0 && (
                  <div className="mt-5 flex justify-center gap-2" aria-hidden>
                    {[product, pair].filter(Boolean).map((p) => p!.imageUrl && <img key={p!.id} src={imgUrl(p!.imageUrl)} alt="" width={56} height={56} className="h-14 w-14 rounded-2xl object-cover ring-1 ring-white/15" />)}
                  </div>
                )}
                {paused && <p className="mt-3 text-xs text-brand-gold">{paused}</p>}
                <div className="mt-6 flex flex-col gap-2.5">
                  <button type="button" onClick={() => start()} disabled={!ready3d} className="btn btn-gold py-4">Start camera</button>
                  <button type="button" onClick={() => fileInput.current?.click()} disabled={!ready3d} className="text-xs font-semibold text-white/80 underline underline-offset-4 hover:text-white">Use a full-length photo instead</button>
                </div>
                <p className="mt-6 flex items-start gap-2 text-left text-[11px] leading-relaxed text-white/60">
                  <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" /></svg>
                  Your camera is used only on this device to find your shoulders, arms, hips and legs. No video or photo is uploaded or stored. A picture is kept only if you capture one, and it stays on your device unless you save or share it.
                </p>
              </div>
            </div>
          )}
          {phase === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70" role="status">
              <span className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-white" aria-hidden />
              <p className="text-sm">Starting the camera and body tracking…</p>
              <p className="max-w-xs text-center text-[11px] text-white/60">If your browser asks, allow the camera. It&apos;s used on this device only.</p>
            </div>
          )}
          {phase === 'error' && P && (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-950 p-6" role="alert">
              <div className="max-w-sm text-center">
                <h2 className="font-display text-3xl">{P.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-white/75">{P.text}</p>
                <div className="mt-6 flex flex-col gap-2.5">
                  {problem !== 'webgl' && problem !== 'ai' && <button type="button" onClick={() => (problem === 'assets' ? window.location.reload() : start())} className="btn btn-gold py-4">Try again</button>}
                  {P.photo && <button type="button" onClick={() => fileInput.current?.click()} className="text-xs font-semibold text-white/80 underline underline-offset-4">Use a full-length photo instead</button>}
                  {product && <Link href={`/product/${product.slug}`} className={problem === 'webgl' || problem === 'ai' ? 'btn btn-gold py-4' : 'text-xs font-semibold text-white/80 underline underline-offset-4'}>View product photos</Link>}
                </div>
              </div>
            </div>
          )}
          {count > 0 && <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-live="assertive"><span key={count} className="animate-pop font-display text-[120px] leading-none drop-shadow-lg">{count}</span></div>}

          {/* bottom: the outfit rail and sizes (phones), then camera controls */}
          {on && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pt-12 [padding-bottom:max(1rem,env(safe-area-inset-bottom))]">
              <div className="space-y-3 lg:hidden">
                <div className="-mx-4 flex items-start gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Outfit">
                  {teeTiles(true)}
                  {jeansList.length > 0 && <span className="mx-1 mt-2 h-12 w-px shrink-0 bg-white/25" aria-hidden />}
                  {jeansTiles(true)}
                  {jeansList.length > 0 && noJeans(true)}
                </div>
                <div className="flex items-center gap-2">
                  {pair && (
                    <div className="flex shrink-0 rounded-full bg-black/40 p-0.5 backdrop-blur" role="tablist" aria-label="Size for">
                      {(['tee', 'jeans'] as const).map((k) => <button key={k} type="button" role="tab" aria-selected={editing === k} onClick={() => setEditing(k)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold capitalize ${editing === k ? 'bg-white text-black' : 'text-white/80'}`}>{k}</button>)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">{editing === 'jeans' && pair ? sizes(pair, jeansChosen, jeansSuggested, setJeansSize, true, 'Jeans size') : sizes(product, chosen, suggested, setSize, true, 'Tee size')}</div>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between">
                <div className="flex min-w-[72px] gap-2">
                  <button type="button" onClick={stop} className="rounded-full bg-white/15 px-4 py-2.5 text-xs font-semibold backdrop-blur hover:bg-white/25">{phase === 'photo' ? 'Close' : 'Stop'}</button>
                  {phase === 'live' && <button type="button" onClick={() => start(facing === 'user' ? 'environment' : 'user')} aria-label="Switch camera" className="rounded-full bg-white/15 p-2.5 backdrop-blur hover:bg-white/25"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M4 7h3l2-2h6l2 2h3v12H4z" /><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2M14 9v2h-2M10 17v-2h2" /></svg></button>}
                </div>
                <button type="button" onClick={capture} disabled={garment !== 'ready' || count > 0} aria-label="Capture a picture" className="flex h-[68px] w-[68px] items-center justify-center rounded-full border-4 border-white/90 shadow-lg transition active:scale-95 disabled:opacity-40"><span className="h-[52px] w-[52px] rounded-full bg-white" /></button>
                <button type="button" onClick={() => setTimer((t) => TIMERS[(TIMERS.indexOf(t) + 1) % TIMERS.length])} aria-label={`Self-timer: ${timer ? `${timer} seconds` : 'off'}`} title="A longer timer gives you time to turn for a back view" className="min-w-[72px] rounded-full bg-white/15 px-4 py-2.5 text-xs font-semibold backdrop-blur hover:bg-white/25">⏱ {timer ? `${timer}s` : 'Off'}</button>
              </div>
            </div>
          )}
        </section>

        {/* the look: tee and jeans, sizes, cart */}
        <aside className="bg-white px-5 py-6 text-neutral-900 lg:self-start lg:rounded-3xl lg:p-7">
          {product ? (
            <>
              <p className="eyebrow">Your look</p>
              {embedded ? <h4 className="mt-2 font-display text-3xl">{pair ? 'Tee and jeans' : product.name}</h4> : <h1 className="mt-2 font-display text-3xl">{pair ? 'Tee and jeans' : product.name}</h1>}

              <div className="mt-5 hidden space-y-6 lg:block">
                <div>
                  <div className="flex items-baseline justify-between gap-3"><p className="text-sm font-semibold">Tee · <span className="font-normal text-neutral-600">{name}</span></p><span className="text-sm font-bold">{inr(product.price)}</span></div>
                  <div className="mt-3 flex flex-wrap gap-2.5" role="radiogroup" aria-label="Tee colour">{teeTiles(false)}</div>
                  <div className="mt-3">{sizes(product, chosen, suggested, setSize, false, 'Tee size')}</div>
                </div>
                {jeansList.length > 0 && (
                  <div className="border-t border-neutral-100 pt-5">
                    <div className="flex items-baseline justify-between gap-3"><p className="text-sm font-semibold">Jeans · <span className="font-normal text-neutral-600">{pair ? short(pair) : 'none'}</span></p>{pair && <span className="text-sm font-bold">{inr(pair.price)}</span>}</div>
                    <div className="mt-3 flex flex-wrap gap-2.5" role="radiogroup" aria-label="Jeans">{jeansTiles(false)}{noJeans(false)}</div>
                    {pair && <div className="mt-3">{sizes(pair, jeansChosen, jeansSuggested, setJeansSize, false, 'Jeans size')}</div>}
                  </div>
                )}
              </div>
              {/* phones: the tiles are on the stage; a summary here */}
              <ul className="mt-4 space-y-1 text-sm text-neutral-700 lg:hidden">
                <li className="flex justify-between"><span>{name} tee · {chosen}</span><b>{inr(product.price)}</b></li>
                {pair && <li className="flex justify-between"><span>{short(pair)} · {jeansChosen}</span><b>{inr(pair.price)}</b></li>}
              </ul>

              <p className="mt-5 text-xs text-neutral-600">{suggested ? <>Sizes marked <span className="inline-block h-2 w-2 rounded-full bg-brand-gold align-middle" aria-hidden /> are from your fit scan. What you see is cut in the sizes you pick.</> : <>Not sure of your size? <Link href="/fit" className="font-semibold underline underline-offset-4">Scan for your size</Link> and the try-on uses your measurements.</>}</p>
              <button type="button" onClick={() => addToCart(pair ? 'look' : 'tee')} disabled={adding || !lookOk} className="btn mt-5 w-full py-4">
                {adding ? 'Adding…' : !lookOk ? 'A size in this look is out of stock' : pair ? `Add the look · ${inr(total)}` : `Add ${chosen} to cart · ${inr(product.price)}`}
              </button>
              {pair && (
                <div className="mt-3 flex justify-center gap-5 text-xs font-semibold">
                  <button type="button" onClick={() => addToCart('tee')} disabled={adding || !inStock(variant)} className="underline underline-offset-4 disabled:opacity-40">Tee only</button>
                  <button type="button" onClick={() => addToCart('jeans')} disabled={adding || !inStock(jeansVariant)} className="underline underline-offset-4 disabled:opacity-40">Jeans only</button>
                </div>
              )}
              <div className="mt-4 flex justify-center gap-5 text-xs text-neutral-600">
                <Link href={`/product/${product.slug}?size=${chosen}`} className="underline underline-offset-4">Tee details</Link>
                {pair && <Link href={`/product/${pair.slug}?size=${jeansChosen}`} className="underline underline-offset-4">Jeans details</Link>}
              </div>
              <p className="mt-6 border-t border-neutral-100 pt-4 text-[11px] leading-relaxed text-neutral-500">On-device try-on: your camera picture never leaves this device. The clothes are 3D garments dressed in frames of our own product videos and cut to your size. Real fabric drape can differ slightly.</p>
            </>
          ) : assets ? <p className="text-sm text-neutral-600">No tees are available to try on right now. <Link href="/shop?category=t-shirts" className="font-semibold underline">Browse T-shirts</Link></p>
            : <div className="space-y-3"><div className="skeleton h-4 w-1/3" /><div className="skeleton h-8 w-2/3" /><div className="skeleton h-12 w-full" /></div>}
        </aside>
      </div>
      <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => { openPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {shot && <CapturePreview url={shot} title={lookName} onClose={() => setShot(null)} onAdd={() => addToCart(pair ? 'look' : 'tee')} adding={adding} />}
    </div>
  );
}
