import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, input, signal, viewChild } from '@angular/core';
import { imgUrl, Product } from '@/lib/api';

// Product photos with a short clip beside them (same name, .mp4), played on hover. Each photo is the clip's first frame.
const HOVER_VIDEOS = new Set([
  ...['black', 'navy', 'olive', 'maroon'].map((c) => `dv-essential-tee-${c}`),
  'straight-fit-blue-jeans', 'baggy-cargo-jeans', 'baggy-light-blue-jeans', 'bootcut-blue-jeans',
  'rust-zip-hoodie', 'stone-grey-zip-hoodie', 'cream-zip-hoodie',
  'petrol-bomber-jacket', 'black-leather-biker-jacket', 'black-leather-hooded-jacket',
].map((s) => `/products/${s}.jpg`));
const videoFor = (u?: string | null) => (u && HOVER_VIDEOS.has(u) ? u.replace(/\.jpg$/, '.mp4') : null);
export const hasVideo = (u?: string | null) => !!videoFor(u);
const slowNet = () => { const c = (navigator as any).connection; return !!c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType ?? '')); };

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16), c = (x: number) => Math.max(0, Math.min(255, x + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
const isLight = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };

/** Product photo (with its hover clip when there is one), or a drawn garment when no photo is uploaded. */
@Component({
  selector: 'dv-product-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (video(); as v) {
      <div class="relative aspect-[3/4] w-full overflow-hidden bg-neutral-100" [class]="cls()">
        <img [src]="src()" [alt]="p().name" [attr.loading]="eager() ? 'eager' : 'lazy'" class="h-full w-full object-cover" />
        <video #vid [src]="v" muted playsinline preload="none" aria-hidden="true" (playing)="visible.set(true)"
          class="absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ease-out" [class]="playing() && visible() ? 'opacity-100' : 'opacity-0'"></video>
      </div>
    } @else if (p().imageUrl) {
      <img [src]="src()" [alt]="p().name" [attr.loading]="eager() ? 'eager' : 'lazy'" class="aspect-[3/4] w-full bg-neutral-100 object-cover" [class]="cls()" />
    } @else {
      <div class="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden" [class]="cls()" [style.background]="bg()">
        <svg viewBox="0 0 100 100" class="w-[78%] drop-shadow-[0_20px_25px_rgba(0,0,0,0.25)]">
          <defs><linearGradient [attr.id]="gid()" x1="0" y1="0" x2="1" y2="1"><stop offset="0" [attr.stop-color]="tone(30)" /><stop offset="1" [attr.stop-color]="tone(-25)" /></linearGradient></defs>
          <path d="M30 12 L42 8 Q50 17 58 8 L70 12 L93 28 L83 45 L72 39 L72 93 L28 93 L28 39 L17 45 L7 28 Z" [attr.fill]="'url(#' + gid() + ')'" [attr.stroke]="light() ? '#d4d4d4' : 'none'" stroke-width="0.6" />
          <path d="M42 8 Q50 17 58 8" fill="none" [attr.stroke]="tone(-40)" stroke-width="1.5" />
          <text x="50" y="56" text-anchor="middle" font-size="6.5" font-weight="900" letter-spacing="1.2" [attr.fill]="light() ? '#111' : '#fff'" opacity="0.85">DUNK VIBES</text>
        </svg>
      </div>
    }`,
})
export class ProductImage implements OnDestroy {
  readonly p = input.required<Pick<Product, 'name' | 'color' | 'imageUrl'>>();
  /** The page's main photo: load it straight away. */
  readonly eager = input(false);
  readonly cls = input('', { alias: 'imgClass' });
  readonly playing = input(false);
  readonly visible = signal(false);
  readonly video = computed(() => videoFor(this.p().imageUrl));
  readonly src = computed(() => imgUrl(this.p().imageUrl));
  readonly light = computed(() => isLight(this.p().color));
  readonly gid = computed(() => `g${this.p().color.slice(1)}`);
  readonly bg = computed(() => `radial-gradient(circle at 50% 35%, ${this.light() ? '#ffffff' : '#fafafa'}, ${this.light() ? '#e5e5e5' : '#ececec'})`);
  private readonly vid = viewChild<ElementRef<HTMLVideoElement>>('vid');
  private io?: IntersectionObserver;

  constructor() {
    // good connections start loading the clip when it scrolls near, so hover plays at once
    effect(() => {
      const v = this.vid()?.nativeElement;
      if (!v || this.io || slowNet() || typeof IntersectionObserver === 'undefined') return;
      this.io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { v.preload = 'auto'; v.load(); this.io?.disconnect(); } }, { rootMargin: '200px' });
      this.io.observe(v);
    });
    effect(() => {
      const v = this.vid()?.nativeElement, on = this.playing();
      if (!v) return;
      if (on) { if (v.readyState > 0) v.currentTime = 0; v.play().catch(() => {}); }
      else { v.pause(); this.visible.set(false); }
    });
  }
  tone(a: number) { return shade(this.p().color, a); }
  ngOnDestroy() { this.io?.disconnect(); }
}
