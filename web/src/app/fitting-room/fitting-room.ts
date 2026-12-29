import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { api, inr, Product } from '@/lib/api';
import { addOne } from '@/lib/cart';
import { canAdvise, loadFit, pickFor } from '@/lib/fit';
import { BodyTracker } from '@/lib/tryon/rig';
import { cameraProblem, CameraProblem, openCamera, webglAvailable } from '@/lib/tryon/pose';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';
import { colourSiblings, loadManifest, Manifest, resolveGarment, Resolved } from './registry';
import { BodyMeter, BodyEstimate, fitReport, morphsFor } from './fit-engine';
import { GarmentRig } from './garment-rig';
import { GarmentScene, ViewMode } from './garment-scene';
import { loadTracker, track } from './tracking';

type Stage = 'intro' | 'starting' | 'live' | 'paused' | 'error';
type Problem = CameraProblem | 'unsupported' | 'webgl' | 'model';
const VIEWS = [['Front', 0], ['Side', Math.PI / 2], ['Back', Math.PI]] as const;
const PROBLEM_TEXT: Record<Problem, [string, string]> = {
  insecure: ['Camera needs a secure page', 'Open the shop over https to use the camera.'],
  nocamera: ['No camera found', 'Connect a camera, or view the garment in 3D instead.'],
  denied: ['Camera permission is off', 'Allow camera access for this site in your browser settings, then try again.'],
  busy: ['Camera is in use', 'Another app is using the camera. Close it and try again.'],
  unknown: ['Camera didn’t start', 'Something stopped the camera. Try again, or view the garment in 3D.'],
  unsupported: ['This browser can’t run the body tracking', 'Try the latest Chrome, Edge or Safari. You can still view the garment in 3D.'],
  webgl: ['3D graphics are switched off', 'This browser has WebGL disabled, which the fitting room needs.'],
  model: ['Body tracking didn’t load', 'Check your connection and try again. You can still view the garment in 3D.'],
};

/**
 * The 3D fitting room. The camera picture is processed on this device only: it is never uploaded, stored or
 * recorded, and the camera is switched off when the shopper leaves, hides the tab or presses Stop.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  host: { class: 'fixed inset-0 z-[60] block bg-black text-white', '(document:visibilitychange)': 'onVisibility()' },
  templateUrl: './fitting-room.html',
})
export default class FittingRoom {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly titleSvc = inject(Title);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly stage$ = viewChild.required<ElementRef<HTMLDivElement>>('viewport');
  private readonly video$ = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly intro$ = viewChild<ElementRef<HTMLDivElement>>('intro');
  private readonly qp = toSignal(this.route.queryParamMap, { requireSync: true });

  readonly slug = computed(() => this.qp().get('product') ?? '');
  readonly product = signal<Product | null>(null);
  readonly siblings = signal<Product[]>([]);
  readonly garment = signal<Resolved | null>(null);
  readonly loadError = signal('');
  readonly garmentReady = signal(false);
  readonly size = signal('');
  readonly stage = signal<Stage>('intro');
  readonly problem = signal<Problem | null>(null);
  readonly mode = signal<ViewMode>('live');
  readonly view = signal(0); // inspector: index into VIEWS, or -1 while dragging freely
  readonly facing = signal<'front' | 'back' | null>(null);
  readonly hint = signal('');
  readonly body = signal<BodyEstimate | null>(null);
  readonly shot = signal<string | null>(null);
  readonly busy = signal(false);
  readonly selfie = signal(true);
  readonly cameraOn = signal(false);
  readonly views = VIEWS;
  readonly inr = inr;
  readonly problemText = computed(() => { const p = this.problem(); return p ? PROBLEM_TEXT[p] : null; });

  readonly variant = computed(() => this.product()?.variants.find((v) => v.size === this.size()) ?? null);
  readonly cutInfo = computed(() => { const g = this.garment(); return g?.ok ? g.cut : null; });
  readonly report = computed(() => {
    const c = this.cutInfo(), b = this.body(), m = c?.measurements[this.size()];
    return c && b && m ? fitReport(m, b) : null;
  });
  readonly measured = computed(() => this.cutInfo()?.measurements[this.size()] ?? null);
  readonly suggestion = computed(() => {
    const p = this.product(), f = this.fitProfile;
    if (!p || !f || !canAdvise(p)) return null;
    return pickFor(p, f).size;
  });
  readonly mirrored = computed(() => this.mode() === 'live' && this.selfie());

  private readonly fitProfile = loadFit();
  private scene: GarmentScene | null = null;
  private sizer: ResizeObserver | null = null;
  private stream: MediaStream | null = null;
  private pose: PoseLandmarker | null = null;
  private tracker = new BodyTracker();
  private rig = new GarmentRig();
  private meter = new BodyMeter();
  private raf = 0;
  private lastSeen = 0; private misses = 0; private lastT = 0; private lastLight = 0; private lastBody = 0;
  private yaw = 0; private yawTarget = 0; private drag: { x: number; yaw: number } | null = null;
  private slowFrames = 0; private lowRes = false; private skip = false;
  private manifest: Manifest | null = null;
  private all: Product[] = [];

  constructor() {
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => this.teardown());
    // product: load it, its garment, its colour siblings (camera keeps running across colour changes)
    effect(() => { const s = this.slug(); untracked(() => this.loadProduct(s)); });
    // size grading and body-fit morphs whenever the size or the body estimate changes
    effect(() => {
      const c = this.cutInfo(), size = this.size(), b = this.body();
      if (c && this.garmentReady() && this.scene) this.scene.setMorphs(morphsFor(c, size, b));
    });
    queueMicrotask(() => this.initScene());
  }

  // ---------------------------------------------------------------------------------------------------------------
  private async loadProduct(slug: string) {
    this.loadError.set(''); this.garmentReady.set(false);
    if (!slug) { this.loadError.set('Choose a product to try on.'); return; }
    try {
      const [p, m] = await Promise.all([api<Product>(`/products/${encodeURIComponent(slug)}`), loadManifest()]);
      this.manifest = m;
      this.product.set(p);
      this.titleSvc.setTitle(`Fitting room · ${p.name} · DUNK VIBES`);
      const want = this.qp().get('size') ?? this.size();
      const inStock = (s: string) => p.variants.some((v) => v.size === s && v.stock > 0);
      const s = [want, this.suggestion(), 'M', p.variants.find((v) => v.stock > 0)?.size].find((x): x is string => !!x && inStock(x)) ?? p.variants[0]?.size ?? '';
      this.size.set(s);
      const g = resolveGarment(m, p);
      this.garment.set(g);
      if (!this.all.length) this.all = (await api<{ items: Product[] }>(`/products?category=${p.category.slug}&limit=100`)).items;
      this.siblings.set(g.ok ? colourSiblings(m, p, this.all) : []);
      if (g.ok) await this.whenScene().then((sc) => sc.setGarment(g.entry.glb)).then(() => this.garmentReady.set(true));
    } catch (e) {
      this.loadError.set((e as Error).message === 'manifest' ? 'The 3D garments couldn’t be loaded. Check your connection and try again.' : (e as Error).message || 'This product couldn’t be loaded.');
    }
  }

  private sceneReady: ((s: GarmentScene) => void)[] = [];
  private whenScene(): Promise<GarmentScene> { return this.scene ? Promise.resolve(this.scene) : new Promise((r) => this.sceneReady.push(r)); }

  private initScene() {
    if (!webglAvailable()) { this.problem.set('webgl'); this.stage.set('error'); return; }
    const host = this.stage$().nativeElement, mobile = matchMedia('(pointer: coarse)').matches;
    this.scene = new GarmentScene(host, mobile);
    // the viewport changes size without a window resize too (the product panel loading below it on a phone)
    this.sizer = new ResizeObserver(() => this.onResize()); this.sizer.observe(host);
    this.onResize();
    this.scene.setMode('inspect'); this.mode.set('inspect'); // until the camera is on, the garment is shown in 3D
    this.sceneReady.forEach((r) => r(this.scene!)); this.sceneReady = [];
    this.zone.runOutsideAngular(() => { this.raf = requestAnimationFrame(this.frame); });
  }

  onResize() { const el = this.stage$()?.nativeElement; if (el && this.scene) this.scene.resize(el.clientWidth, el.clientHeight); }

  // ---------------------------------------------------------------------------------------------------------------
  /** Explicit start: the browser asks for camera permission only after the shopper presses this. */
  async startCamera() {
    if (this.stage() === 'starting') return;
    this.stage.set('starting'); this.problem.set(null);
    try {
      const [stream, tr] = await Promise.all([openCamera(this.selfie() ? 'user' : 'environment'), loadTracker().catch((e) => { throw Object.assign(e, { tracker: true }); })]);
      this.stream = stream; this.pose = tr.pose; this.cameraOn.set(true);
      const v = this.video$().nativeElement;
      v.srcObject = stream; v.muted = true; v.playsInline = true;
      await v.play();
      await new Promise<void>((r) => (v.readyState >= 2 && v.videoWidth ? r() : v.addEventListener('loadeddata', () => r(), { once: true })));
      this.scene?.setSource(v, v.videoWidth, v.videoHeight);
      this.tracker.reset(); this.rig.reset(); this.meter.reset(); this.lastSeen = 0; this.misses = 0;
      this.setMode('live');
      this.stage.set('live');
    } catch (e) {
      this.stopStream();
      const err = e as { name?: string; tracker?: boolean };
      this.problem.set(err.tracker ? (err.name === 'UnsupportedError' ? 'unsupported' : 'model') : cameraProblem(e));
      this.stage.set('error');
    }
  }

  stopCamera() { this.stopStream(); this.setMode('inspect'); this.stage.set('intro'); this.facing.set(null); this.hint.set(''); }

  async flipCamera() { this.selfie.set(!this.selfie()); if (this.stream) { this.stopStream(); await this.startCamera(); } }

  private stopStream() {
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.cameraOn.set(false);
    const v = this.video$()?.nativeElement; if (v) { v.pause(); v.srcObject = null; }
    this.scene?.setPose(null);
  }

  onVisibility() {
    // camera goes off whenever the page is hidden; it comes back only when the shopper asks
    if (document.hidden && this.stream) { this.stopStream(); this.zone.run(() => this.stage.set('paused')); }
  }

  setMode(m: ViewMode) {
    if (m === 'live' && !this.stream) { this.startCamera(); return; }
    this.mode.set(m); this.scene?.setMode(m);
    if (m === 'inspect') { this.view.set(0); this.yawTarget = 0; }
  }
  pickView(i: number) { this.view.set(i); this.yawTarget = VIEWS[i][1]; }

  dragStart(e: PointerEvent) { if (this.mode() !== 'inspect') return; this.drag = { x: e.clientX, yaw: this.yaw }; (e.target as Element).setPointerCapture?.(e.pointerId); }
  dragMove(e: PointerEvent) {
    if (!this.drag) return;
    this.yawTarget = this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.012;
    if (this.view() !== -1) this.view.set(-1);
  }
  dragEnd() { this.drag = null; }

  // ---------------------------------------------------------------------------------------------------------------
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const sc = this.scene; if (!sc) return;
    const dt = this.lastT ? Math.min(0.1, (now - this.lastT) / 1000) : 1 / 60; this.lastT = now;
    if (sc.mode === 'inspect') {
      // ease to the chosen view along the shorter way round
      const d = Math.atan2(Math.sin(this.yawTarget - this.yaw), Math.cos(this.yawTarget - this.yaw));
      this.yaw += d * Math.min(1, dt * 7);
      // frame the garment in the space left between the top controls and the intro card
      const card = this.intro$()?.nativeElement.offsetHeight ?? 0, H = sc.size.H;
      sc.setInspect(this.yaw, -0.06, Math.min(175, Math.max(165, H * 0.2)), card ? card + 8 : Math.min(110, H * 0.12));
      sc.render();
      return;
    }
    const v = this.video$().nativeElement;
    if (this.stream && this.pose && v.readyState >= 2) {
      if (sc.syncSource(v.videoWidth, v.videoHeight)) this.tracker.reset();
      // on slow devices track every other frame (the garment still renders every frame)
      this.skip = this.slowFrames > 20 ? !this.skip : false;
      const t0 = performance.now();
      const f = this.skip ? null : track(this.pose, v, v.videoWidth, v.videoHeight);
      const spent = performance.now() - t0;
      this.slowFrames = spent > 28 ? Math.min(60, this.slowFrames + 1) : Math.max(0, this.slowFrames - 1);
      if (!this.lowRes && this.slowFrames > 50) { this.lowRes = true; sc.renderer.setPixelRatio(1); this.onResize(); }
      if (f) {
        const t = this.tracker.update(f.points, f.world, sc.toScreen, 'front', now);
        if (t && f.confidence > 0.45) {
          this.lastSeen = now; this.misses = 0;
          this.meter.add(f.world, t.vis);
          const k = this.meter.calibration(this.fitProfile), cut = this.cutInfo();
          if (cut && this.garmentReady()) sc.setPose(this.rig.solve(t, cut, this.tracker.scale / k, dt), dt);
          sc.setMask(f.mask, f.box);
          if (this.facing() !== t.facing || this.hint() !== t.hint) this.zone.run(() => { this.facing.set(t.facing); this.hint.set(t.hint); });
          if (now - this.lastBody > 600) { this.lastBody = now; const b = this.meter.estimate(this.fitProfile); if (b) this.zone.run(() => this.body.set(b)); }
        }
      }
      // lost = several tracker runs in a row without a body, not just time passing (a slow phone may take
      // longer than a frame to track, and the garment should hold its last pose meanwhile)
      if (!this.skip && !(f && now === this.lastSeen)) this.misses++;
      if (this.misses >= 4 && now - this.lastSeen > 400) {
        sc.setPose(null);
        if (this.misses >= 12) { this.tracker.reset(); this.rig.reset(); }
        const h = 'Step back until your head, shoulders and hips are in view';
        if (this.hint() !== h) this.zone.run(() => { this.hint.set(h); this.facing.set(null); });
      }
      if (now - this.lastLight > 1000) { this.lastLight = now; sc.matchLight(); }
    }
    sc.render();
  };

  // ---------------------------------------------------------------------------------------------------------------
  capture() { if (this.scene) this.shot.set(this.scene.capture(this.mirrored())); }
  retake() { this.shot.set(null); }
  save() {
    const s = this.shot(), p = this.product(); if (!s || !p) return;
    const a = document.createElement('a'); a.href = s; a.download = `${p.slug}-${this.size()}-fitting.jpg`; a.click();
  }

  pickSize(s: string) {
    this.size.set(s);
    this.router.navigate([], { queryParams: { size: s }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  pickColour(p: Product) {
    if (p.slug === this.slug()) return;
    this.router.navigate([], { queryParams: { product: p.slug, size: this.size() }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Adds the chosen product and size through the shop's own cart (same validation as the product page). */
  async addToBag() {
    const p = this.product(), v = this.variant();
    if (!p || !v) { this.toast.show('Choose a size first', 'err'); return; }
    const u = this.auth.user();
    if (!u) { this.router.navigate(['/login'], { queryParams: { next: this.router.url } }); return; }
    if (u.role !== 'CUSTOMER') { this.toast.show('Only customer accounts can shop', 'err'); return; }
    if (v.stock < 1) { this.toast.show(`${v.size} is out of stock`, 'err'); return; }
    this.busy.set(true);
    try {
      await addOne(v.id);
      this.auth.refreshCart();
      this.toast.show(`${p.name} (${v.size}) added to your bag`);
    } catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(false); }
  }

  close() {
    const p = this.product();
    this.router.navigateByUrl(p ? `/product/${p.slug}${this.size() ? `?size=${encodeURIComponent(this.size())}` : ''}` : '/shop');
  }

  private teardown() {
    cancelAnimationFrame(this.raf);
    this.sizer?.disconnect(); this.sizer = null;
    this.stopStream();
    this.scene?.dispose(); this.scene = null;
  }
}
