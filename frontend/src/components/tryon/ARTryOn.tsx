'use client';
// The AR fitting room: the shopper's camera (or a full-length photo), body tracking on the device, and the selected
// tee as a rigged 3D garment that follows their shoulders, arms and hips. Colour and size switch instantly; the
// chosen size goes to the cart. No camera frame is uploaded or stored.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as THREE from 'three';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { inr, Product } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/components/Toast';
import { FitProfile, forgetOldTryOn, loadFit, pickFor, Size, SIZES, typical } from '@/lib/fit';
import { aiSupported } from '@/lib/bodyscan';
import { BodyData, loadBody } from '@/lib/body3d';
import { GhostRef, loadGhost, loadTees, TeeRef } from '@/lib/ghost';
import { addOne } from '@/lib/cart';
import { BodyDims, buildTee, TeeRig } from '@/lib/tryon/garment';
import { BodyTracker, Mode, solve, Sway } from '@/lib/tryon/rig';
import { ClothTextures, TryOnScene } from '@/lib/tryon/engine';
import { cameraProblem, CameraProblem, detect, loadLiveEngine, openCamera, webglAvailable } from '@/lib/tryon/pose';
import { arProducts, teeAssets, teeKey } from '@/lib/tryon/catalog';
import CapturePreview from './CapturePreview';

type Phase = 'intro' | 'starting' | 'live' | 'photo' | 'error';
type Problem = CameraProblem | 'webgl' | 'ai' | 'assets';
const PROBLEM: Record<Problem, { title: string; text: string; photo: boolean }> = {
  denied: { title: 'Camera access is off', text: 'Allow the camera for this site, then try again. iPhone: Settings › Safari › Camera › Allow. Android Chrome: tap the icon left of the address › Permissions › Camera.', photo: true },
  nocamera: { title: 'No camera found', text: 'This device has no camera we can use. You can try the tee on a full-length photo instead.', photo: true },
  busy: { title: 'Camera is busy', text: 'Another app or tab is using the camera. Close it and try again.', photo: true },
  insecure: { title: 'Camera needs a secure page', text: 'Open this page over https to use the camera.', photo: true },
  unknown: { title: "The camera couldn't start", text: 'Please try again. If it keeps failing, restart the browser.', photo: true },
  webgl: { title: "3D isn't available in this browser", text: 'WebGL is turned off or not supported. Update your browser (Safari, Chrome, Edge or Firefox), or see the tee on our 3D model instead.', photo: false },
  ai: { title: "Body tracking isn't supported here", text: 'This browser is too old to run on-device body tracking. Update to iOS 16.4 or later, or the latest Chrome, Edge or Firefox.', photo: false },
  assets: { title: "The garment couldn't load", text: 'Check your connection and try again.', photo: false },
};
const MODES: { id: Mode; label: string; tip: string }[] = [
  { id: 'front', label: 'Front', tip: 'Face the camera, arms relaxed' },
  { id: 'side', label: 'Side', tip: 'Turn slowly to one side' },
  { id: 'back', label: 'Back', tip: 'Turn your back to the camera. Captures use a 5 s timer' },
];

const dimsFrom = (f: FitProfile | null): BodyDims => {
  if (f) return { height: f.height, chest: f.chest, waist: f.waist, hip: f.hip, sex: f.shape === 'women' ? 'female' : 'male' };
  const t = typical(175, 72, 'men'); return { height: 175, ...t, sex: 'male' };
};
const mobileDevice = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4);

/** `embedded`: shown inside another page (the fit page): a card, and the address bar is left alone. */
export default function ARTryOn({ products, initialSlug, initialSize, embedded = false }: { products: Product[]; initialSlug?: string; initialSize?: string; embedded?: boolean }) {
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
  const modeRef = useRef<Mode>('front');
  const fileInput = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>('intro');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [mode, setMode] = useState<Mode>('front');
  const [hint, setHint] = useState('');
  const [assets, setAssets] = useState<{ body: BodyData; ghost: GhostRef; tees: Record<string, TeeRef> } | null>(null);
  const [garment, setGarment] = useState<'loading' | 'ready' | 'error'>('loading');
  const [fit, setFit] = useState<FitProfile | null>(null);
  const [slug, setSlug] = useState(initialSlug ?? '');
  const [size, setSize] = useState<Size | ''>((SIZES as readonly string[]).includes(initialSize ?? '') ? (initialSize as Size) : '');
  const [shot, setShot] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [timer, setTimer] = useState<0 | 3 | 5>(3);
  const [adding, setAdding] = useState(false);
  const [ready3d, setReady3d] = useState(false);
  const [paused, setPaused] = useState('');

  const list = useMemo(() => (assets ? arProducts(products, assets.tees) : []), [products, assets]);
  const product = list.find((p) => p.slug === slug) ?? list[0];
  const suggested = product && fit ? pickFor(product, fit).size : null;
  const chosen: Size = size || suggested || 'M';
  const variant = product?.variants.find((v) => v.size === chosen);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  // a new pick from outside (an outfit card on the fit page)
  useEffect(() => { if (initialSlug) { setSlug(initialSlug); setSize(''); } }, [initialSlug]);

  // what the page needs before anything can be drawn
  useEffect(() => {
    setFit(loadFit()); forgetOldTryOn();
    if (!webglAvailable()) { setProblem('webgl'); setPhase('error'); return; }
    Promise.all([loadBody(), loadGhost(), loadTees()]).then(([body, ghost, tees]) => setAssets({ body, ghost, tees })).catch(() => { setProblem('assets'); setPhase('error'); });
  }, []);

  // keep the address in step with the choice, so the look can be shared or reopened
  useEffect(() => {
    if (!product || embedded) return;
    const q = new URLSearchParams({ product: product.slug, size: chosen });
    router.replace(`/try-on?${q}`, { scroll: false });
  }, [product, chosen, router, embedded]);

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

  // the garment: rebuilt when the colour, size or body changes (each one is kept, so switching back is instant)
  const rigs = useRef(new Map<string, TeeRig>());
  const currentBind = useRef<TeeRig['bind'] | null>(null); // the bind pose of the garment that is on
  const textures = useRef(new Map<string, Promise<ClothTextures>>());
  useEffect(() => {
    const s = scene.current; if (!s || !assets || !product) return;
    const shop = assets.tees[teeKey(product)]; if (!shop) return;
    let live = true; setGarment('loading');
    const dims = dimsFrom(fit), key = `${product.slug}|${chosen}|${dims.height}|${dims.chest}|${dims.sex}`;
    const loadTex = () => {
      const k = product.slug; let t = textures.current.get(k);
      if (!t) {
        const a = teeAssets(product), loader = new THREE.TextureLoader();
        const one = (u: string, tile = false) => loader.loadAsync(u).then((x) => { x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; if (tile) x.wrapS = x.wrapT = THREE.MirroredRepeatWrapping; return x; });
        t = Promise.all([one(a.front), one(a.back), one(a.side, true), one(a.print)]).then(([front, back, side, print]) => ({ front, back, side, print, inside: new THREE.Color().setRGB(shop.inside[0] / 255, shop.inside[1] / 255, shop.inside[2] / 255, THREE.SRGBColorSpace) }));
        t.catch(() => textures.current.delete(k)); textures.current.set(k, t);
      }
      return t;
    };
    // let the spinner paint before the (brief) build
    const timer = setTimeout(() => {
      let rig = rigs.current.get(key);
      try { if (!rig) { rig = buildTee(assets.body, dims, chosen, shop, assets.ghost, mobileDevice() ? 1 : 2); rigs.current.set(key, rig); } } catch { if (live) setGarment('error'); return; }
      loadTex().then((tex) => { if (!live || !scene.current) return; scene.current.setGarment(rig!, tex); currentBind.current = rig!.bind; photoDirty.current = true; setGarment('ready'); }).catch(() => { if (live) setGarment('error'); });
    }, 30);
    return () => { live = false; clearTimeout(timer); };
  }, [assets, product, chosen, fit, ready3d]);

  // the frame loop: track, fit, draw
  useEffect(() => {
    if (phase !== 'live' && phase !== 'photo') return;
    let raf = 0, frames = 0, lastT = -1, lastDetect = 0, lastHint = '';
    const minGap = mobileDevice() ? 40 : 0; // phones: about 25 tracked frames a second keeps them cool
    const setH = (h: string) => { if (h !== lastHint) { lastHint = h; setHint(h); } };
    const step = (src: HTMLVideoElement | HTMLImageElement, sw: number, sh: number, still: boolean, now: number) => {
      const s = scene.current, p = pose.current; if (!s || !p) return;
      const d = detect(p, src, sw, sh);
      if (!d) { s.setPose(null); setH('Step into view: head to hips'); return; }
      const t = tracker.current.update(d.points, d.world, s.toScreen, modeRef.current, now, still);
      if (!t) { s.setPose(null); setH('Show both shoulders to the camera'); return; }
      if (t.shoulderPx < Math.min(s.renderer.domElement.clientWidth, 600) * 0.12) setH('Come a little closer'); else setH(t.hint);
      const bind = currentBind.current; if (!bind) return;
      s.setPose(solve(t, bind, sway.current, still ? 0 : 1 / 30, arms.current));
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
      photo.current = im; photoDirty.current = true;
      scene.current?.setSource(im, im.naturalWidth, im.naturalHeight); setFacing('environment'); setPhase('photo');
    } catch { setProblem('unknown'); setPhase('error'); }
  };

  // leaving the tab stops the camera (iPhones stop it anyway); coming back offers to resume
  useEffect(() => {
    const vis = () => { if (document.hidden && stream.current) { stop(); setPaused('The camera stopped while the page was in the background.'); } };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); stopCamera(); if (photo.current?.src.startsWith('blob:')) URL.revokeObjectURL(photo.current.src); };
  }, [stop, stopCamera]);

  // re-run the photo when the garment or the view mode changes
  useEffect(() => { photoDirty.current = true; tracker.current.reset(); }, [mode, garment, chosen]);

  const capture = () => {
    const wait = mode === 'back' ? 5 : timer;
    const take = () => { const s = scene.current; if (s) setShot(s.capture()); setCount(0); };
    if (!wait) return take();
    setCount(wait);
    let n = wait; const id = setInterval(() => { n -= 1; setCount(n); if (n <= 0) { clearInterval(id); take(); } }, 1000);
  };

  const addToCart = async () => {
    if (!product) return;
    if (!user) return router.push('/login');
    if (user.role !== 'CUSTOMER') return toast('Only customer accounts can shop', 'err');
    if (!variant || variant.stock < 1) return toast(`Size ${chosen} is out of stock`, 'err');
    setAdding(true);
    try { await addOne(variant.id); refreshCart(); toast(`${product.name} (${chosen}) added to cart`); setShot(null); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setAdding(false); }
  };

  const mirror = phase === 'live' && facing === 'user';
  const name = product?.name.replace('DV Essential Tee — ', '') ?? '';
  const swatch = (p: Product) => (/^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#222');
  const P = problem ? PROBLEM[problem] : null;

  const pickers = (dark: boolean) => (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
        {list.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={p.slug === product?.slug} onClick={() => { setSlug(p.slug); setSize(''); }} title={p.name}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${p.slug === product?.slug ? (dark ? 'border-white bg-white text-black' : 'border-neutral-900 bg-neutral-900 text-white') : dark ? 'border-white/30 bg-black/30 text-white backdrop-blur hover:border-white' : 'border-neutral-200 hover:border-neutral-900'}`}>
            <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20" style={{ background: swatch(p) }} />{p.name.replace('DV Essential Tee — ', '')}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5" role="radiogroup" aria-label="Size">
        {SIZES.map((s) => {
          const v = product?.variants.find((x) => x.size === s), out = !v || v.stock < 1;
          return (
            <button key={s} type="button" role="radio" aria-checked={chosen === s} onClick={() => setSize(s)} disabled={out} title={out ? `${s} is out of stock` : suggested === s ? `${s}: your suggested size` : s}
              className={`relative h-10 min-w-10 rounded-xl border-2 px-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-30 ${chosen === s ? (dark ? 'border-white bg-white text-black' : 'border-neutral-900 bg-neutral-900 text-white') : dark ? 'border-white/30 bg-black/30 text-white backdrop-blur' : 'border-neutral-200 hover:border-neutral-900'}`}>
              {s}{suggested === s && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-brand-gold ring-2 ring-white" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={embedded ? 'overflow-hidden rounded-3xl bg-neutral-950' : 'bg-neutral-950'}>
      <div className={embedded ? 'grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 lg:p-6' : 'mx-auto grid max-w-7xl lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 lg:px-6 lg:py-8'}>
        {/* the stage: fills the phone screen below the header; a tall card on larger screens */}
        <section aria-label="AR fitting room" className={`relative overflow-hidden bg-black text-white lg:rounded-3xl ${embedded ? 'h-[80vh] supports-[height:100svh]:h-[80svh] lg:h-[min(78vh,820px)]' : 'h-[calc(100vh-72px)] supports-[height:100svh]:h-[calc(100svh-72px-env(safe-area-inset-top))] lg:h-[min(82vh,880px)] lg:supports-[height:100svh]:h-[min(82svh,880px)]'}`}>
          <div ref={mount} className={`absolute inset-0 ${mirror ? '-scale-x-100' : ''}`} aria-hidden />
          {/* kept "visible" (1px, transparent): iOS Safari stops updating video frames that are display:none */}
          <video ref={video} className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" playsInline muted autoPlay aria-hidden />

          {/* top: what's on, and the view modes */}
          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent p-4">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-white/70">Fitting room</p>
              <p className="truncate text-sm font-semibold">{product ? `${name} · ${chosen}` : 'Loading…'}</p>
            </div>
            {(phase === 'live' || phase === 'photo') && (
              <div className="flex shrink-0 rounded-full bg-black/40 p-1 backdrop-blur" role="tablist" aria-label="View">
                {MODES.map((m) => <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => setMode(m.id)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${mode === m.id ? 'bg-white text-black' : 'text-white/80 hover:text-white'}`}>{m.label}</button>)}
              </div>
            )}
          </div>
          {(phase === 'live' || phase === 'photo') && (hint || garment !== 'ready') && (
            <p role="status" className="absolute left-1/2 top-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-4 py-2 text-xs font-medium backdrop-blur">{garment === 'loading' ? 'Preparing the tee…' : garment === 'error' ? "The tee couldn't load" : hint || MODES.find((m) => m.id === mode)!.tip}</p>
          )}

          {/* before the camera: what happens and the privacy promise */}
          {phase === 'intro' && (
            <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_top,#2a2420,#0a0a0a_70%)] p-6">
              <div className="max-w-sm text-center">
                <p className="eyebrow text-brand-gold">Virtual try-on</p>
                <h2 className="mt-3 font-display text-4xl leading-tight">See it on you, live</h2>
                <p className="mt-3 text-sm leading-relaxed text-white/75">Stand 1.5–2 m from your camera with your head to hips in view. The tee follows you as you move: turn to see the side and back.</p>
                {paused && <p className="mt-3 text-xs text-brand-gold">{paused}</p>}
                <div className="mt-6 flex flex-col gap-2.5">
                  <button type="button" onClick={() => start()} disabled={!ready3d} className="btn btn-gold py-4">Start camera</button>
                  <button type="button" onClick={() => fileInput.current?.click()} disabled={!ready3d} className="text-xs font-semibold text-white/80 underline underline-offset-4 hover:text-white">Use a full-length photo instead</button>
                </div>
                <p className="mt-6 flex items-start gap-2 text-left text-[11px] leading-relaxed text-white/60">
                  <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" /></svg>
                  Your camera is used only on this device to find your shoulders, arms and hips. No video or photo is uploaded or stored. A picture is kept only if you capture one, and it stays on your device unless you save or share it.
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
                  {(problem === 'webgl' || problem === 'ai') && <Link href="/fit" className="btn btn-gold py-4">See it on our 3D model</Link>}
                  {product && <Link href={`/product/${product.slug}`} className="text-xs font-semibold text-white/80 underline underline-offset-4">View product photos</Link>}
                </div>
              </div>
            </div>
          )}
          {count > 0 && <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-live="assertive"><span key={count} className="animate-pop font-display text-[120px] leading-none drop-shadow-lg">{count}</span></div>}

          {/* bottom: colour and size on the stage (phones), then camera controls */}
          {(phase === 'live' || phase === 'photo') && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-4 pt-10 [padding-bottom:max(1rem,env(safe-area-inset-bottom))]">
              <div className="lg:hidden">{pickers(true)}</div>
              <div className="mt-4 flex items-center justify-between">
                <div className="flex gap-2">
                  <button type="button" onClick={stop} className="rounded-full bg-white/15 px-4 py-2.5 text-xs font-semibold backdrop-blur hover:bg-white/25">{phase === 'photo' ? 'Close photo' : 'Stop'}</button>
                  {phase === 'live' && <button type="button" onClick={() => start(facing === 'user' ? 'environment' : 'user')} aria-label="Switch camera" className="rounded-full bg-white/15 p-2.5 backdrop-blur hover:bg-white/25"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M4 7h3l2-2h6l2 2h3v12H4z" /><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2M14 9v2h-2M10 17v-2h2" /></svg></button>}
                </div>
                <button type="button" onClick={capture} disabled={garment !== 'ready' || count > 0} aria-label="Capture a picture" className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/90 transition active:scale-95 disabled:opacity-40"><span className="h-12 w-12 rounded-full bg-white" /></button>
                <button type="button" onClick={() => setTimer((t) => (t === 0 ? 3 : t === 3 ? 5 : 0))} disabled={mode === 'back'} aria-label="Self-timer" className="min-w-[72px] rounded-full bg-white/15 px-4 py-2.5 text-xs font-semibold backdrop-blur hover:bg-white/25 disabled:opacity-60">⏱ {mode === 'back' ? '5s' : timer ? `${timer}s` : 'Off'}</button>
              </div>
            </div>
          )}
        </section>

        {/* product panel */}
        <aside className="bg-white px-5 py-6 text-neutral-900 lg:self-start lg:rounded-3xl lg:p-7">
          {product ? (
            <>
              <p className="eyebrow">{product.category.name}</p>
              {embedded ? <h4 className="mt-2 font-display text-3xl">{product.name}</h4> : <h1 className="mt-2 font-display text-3xl">{product.name}</h1>}
              <div className="mt-2 flex items-baseline gap-2"><span className="text-xl font-bold">{inr(product.price)}</span>{product.mrp > product.price && <span className="text-sm text-neutral-400 line-through">{inr(product.mrp)}</span>}</div>
              <div className="mt-5 hidden lg:block">{pickers(false)}</div>
              <p className="mt-4 text-xs text-neutral-600">{suggested ? <>Your fit scan suggests <b>{suggested}</b> <span className="inline-block h-2 w-2 rounded-full bg-brand-gold align-middle" aria-hidden />. The tee on screen is cut in the size you pick.</> : <>Not sure of your size? <Link href="/fit" className="font-semibold underline underline-offset-4">Scan for your size</Link> and the try-on uses your measurements.</>}</p>
              <button type="button" onClick={addToCart} disabled={adding || !variant || variant.stock < 1} className="btn mt-5 w-full py-4">{adding ? 'Adding…' : variant && variant.stock > 0 ? `Add ${chosen} to cart` : `${chosen} is out of stock`}</button>
              <Link href={`/product/${product.slug}?size=${chosen}`} className="mt-3 block text-center text-xs font-semibold underline underline-offset-4">View product details</Link>
              <p className="mt-6 border-t border-neutral-100 pt-4 text-[11px] leading-relaxed text-neutral-500">On-device try-on: your camera picture never leaves this device. The tee is a 3D model built from our product photos, drawn to your size; true fabric drape can differ slightly.</p>
            </>
          ) : assets ? <p className="text-sm text-neutral-600">No tees are available to try on right now. <Link href="/shop?category=t-shirts" className="font-semibold underline">Browse T-shirts</Link></p>
            : <div className="space-y-3"><div className="skeleton h-4 w-1/3" /><div className="skeleton h-8 w-2/3" /><div className="skeleton h-12 w-full" /></div>}
        </aside>
      </div>
      <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => { openPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {shot && <CapturePreview url={shot} title={`${name} tee · size ${chosen}`} onClose={() => setShot(null)} onAdd={addToCart} adding={adding} />}
    </div>
  );
}
