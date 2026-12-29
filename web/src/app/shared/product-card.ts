import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { imgUrl, inr, Product } from '@/lib/api';
import { Icon } from './icon';
import { hasVideo, ProductImage } from './product-image';
import { WishlistService } from '../core/wishlist.service';

// Brightness of the bottom of each photo (where the sizes sit), cached per URL.
const toneCache = new Map<string, 'light' | 'dark'>();
function sampleTone(src: string, done: (t: 'light' | 'dark') => void) {
  const hit = toneCache.get(src); if (hit) return done(hit);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 24; c.height = 8;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, img.naturalHeight * 0.75, img.naturalWidth, img.naturalHeight * 0.25, 0, 0, 24, 8);
      const d = ctx.getImageData(0, 0, 24, 8).data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const t = sum / (d.length / 4) > 150 ? 'light' : 'dark';
      toneCache.set(src, t); done(t);
    } catch { done('dark'); }
  };
  img.onerror = () => done('dark');
  img.src = src;
}

@Component({
  selector: 'dv-product-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, ProductImage],
  host: { class: 'block' },
  template: `
    @let x = p();
    <a [routerLink]="['/product', x.slug]" class="group block">
      <div #media (mouseenter)="hover.set(true)" (mouseleave)="hover.set(false)" class="group/img relative overflow-hidden rounded-2xl bg-neutral-100 ring-1 ring-black/5">
        <dv-product-image [p]="x" [playing]="hover()" [imgClass]="zoom() ? 'transition-transform duration-700 ease-out group-hover:scale-110' : ''" />
        @if (off() > 0) { <span class="absolute left-3 top-3 rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">{{ off() }}% off</span> }
        @if (stock() > 0 && stock() < 15) { <span class="absolute bottom-14 left-3 rounded-full bg-brand-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-black">Selling fast</span> }
        <button (click)="like($event)" [attr.aria-label]="liked() ? 'Remove from wishlist' : 'Save to wishlist'" [attr.aria-pressed]="liked()"
          class="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow backdrop-blur transition-all hover:scale-110" [class.text-brand-accent]="liked()">
          <dv-icon name="heart" [class.animate-pop]="liked()" [class.fill-current]="liked()" />
        </button>
        <div class="pointer-events-none absolute inset-x-2 bottom-2 sm:inset-x-3 sm:bottom-3">
          <div class="flex flex-nowrap items-center justify-center gap-1 sm:gap-1.5">
            @for (v of x.variants; track v.id; let i = $index) {
              <button type="button" [disabled]="!v.stock" [title]="v.stock ? 'Select ' + v.size : 'Out of stock'" [style.transition-delay.ms]="i * 45" (click)="pickSize($event, v.size)"
                class="pointer-events-auto flex h-7 min-w-0 max-w-[2.6rem] flex-1 translate-y-3 items-center justify-center rounded-full border text-[10px] font-bold opacity-0 transition-all duration-300 ease-out group-hover/img:translate-y-0 group-hover/img:opacity-100 sm:h-8 sm:text-[11px]"
                [class]="(tone() === 'light'
                  ? 'border-neutral-900/60 bg-white/25 text-neutral-900 backdrop-blur-[3px] hover:border-neutral-900 hover:bg-neutral-900 hover:text-white'
                  : 'border-white/80 bg-black/15 text-white backdrop-blur-[3px] [text-shadow:0_1px_2px_rgba(0,0,0,0.5)] hover:border-white hover:bg-white hover:text-neutral-900 hover:[text-shadow:none]')
                  + (v.stock ? ' hover:-translate-y-0.5 hover:shadow-lg' : ' cursor-not-allowed line-through group-hover/img:!opacity-40')">
                <span class="truncate px-0.5">{{ v.size }}</span>
              </button>
            }
          </div>
        </div>
      </div>
      <div class="mt-3 px-1">
        <p class="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-accent">{{ x.category.name }}</p>
        <h3 class="mt-1 line-clamp-1 text-sm font-semibold uppercase tracking-wide">{{ x.name }}</h3>
        <div class="mt-1 flex items-center gap-2 text-sm">
          <span class="font-bold">{{ inr(x.price) }}</span>
          @if (off() > 0) { <span class="text-neutral-400 line-through">{{ inr(x.mrp) }}</span><span class="text-xs font-bold text-green-600">{{ off() }}% off</span> }
        </div>
      </div>
    </a>`,
})
export class ProductCard implements OnInit, OnDestroy {
  readonly p = input.required<Product>();
  private readonly router = inject(Router);
  private readonly wish = inject(WishlistService);
  readonly hover = signal(false);
  readonly tone = signal<'light' | 'dark'>('dark');
  readonly off = computed(() => Math.round(((this.p().mrp - this.p().price) / this.p().mrp) * 100));
  readonly stock = computed(() => this.p().variants.reduce((s, v) => s + v.stock, 0));
  readonly zoom = computed(() => !hasVideo(this.p().imageUrl));
  readonly liked = computed(() => this.wish.has(this.p().id));
  readonly inr = inr;
  private readonly media = viewChild.required<ElementRef<HTMLDivElement>>('media');
  private io?: IntersectionObserver;

  ngOnInit() {
    const p = this.p();
    if (p.imageUrl) sampleTone(imgUrl(p.imageUrl), (t) => this.tone.set(t)); else this.tone.set('light');
    // phones have no hover: play the clip while the card is mostly on screen
    if (window.matchMedia?.('(hover: none)').matches && typeof IntersectionObserver !== 'undefined') {
      this.io = new IntersectionObserver(([e]) => this.hover.set(e.intersectionRatio >= 0.6), { threshold: [0, 0.6] });
      queueMicrotask(() => this.io?.observe(this.media().nativeElement));
    }
  }
  ngOnDestroy() { this.io?.disconnect(); }
  like(e: Event) { e.preventDefault(); e.stopPropagation(); this.wish.toggle(this.p()); }
  pickSize(e: Event, size: string) { e.preventDefault(); e.stopPropagation(); this.router.navigate(['/product', this.p().slug], { queryParams: { size } }); }
}

@Component({
  selector: 'dv-product-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="skeleton aspect-[3/4]"></div><div class="skeleton mt-3 h-3 w-1/3"></div><div class="skeleton mt-2 h-4 w-3/4"></div><div class="skeleton mt-2 h-4 w-1/2"></div>`,
})
export class ProductSkeleton {}
