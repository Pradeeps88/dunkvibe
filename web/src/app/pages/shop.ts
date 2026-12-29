import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { api, Category, Product } from '@/lib/api';
import { matchesSub, Sub, SUBSECTIONS } from '@/lib/subsections';
import { taste } from '@/lib/taste';
import { ProductCard, ProductSkeleton } from '../shared/product-card';
import { Icon } from '../shared/icon';
import { ToastService } from '../core/toast.service';

const PRICE_BANDS = [['', 'Any price'], ['0-799', 'Under ₹800'], ['800-1499', '₹800 – ₹1,499'], ['1500-99999', '₹1,500 and up']] as const;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ProductCard, ProductSkeleton, Icon],
  template: `
    <div class="relative overflow-hidden bg-brand text-white">
      <div class="pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 select-none font-display text-[22vw] leading-none text-white/[0.04] md:text-[16rem]">Vibes</div>
      <div class="relative mx-auto max-w-7xl px-4 pb-10 pt-12 md:px-6 md:pb-14 md:pt-16">
        <p class="eyebrow animate-fade-up">Shop</p>
        <h1 class="mt-4 animate-fade-up font-display text-5xl [animation-delay:80ms] md:text-7xl">{{ title() }}</h1>
        @if (shown(); as s) { <p class="mt-3 animate-fade-in text-sm text-white/60">{{ s.length }} {{ s.length === 1 ? 'product' : 'products' }} · Free shipping above ₹999</p> }
      </div>
    </div>
    <div class="sticky top-[calc(72px+env(safe-area-inset-top))] z-30 border-b border-neutral-100 bg-white/95 backdrop-blur-xl">
      <div class="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:px-6">
        @if (subs() && !q()) {
          <div class="no-scrollbar -mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" aria-label="Sub-sections">
            <button type="button" (click)="set('sub', '')" class="chip shrink-0 py-2" [class.chip-active]="!activeSub()">All</button>
            @for (s of subs(); track s.slug) {
              @if (items() && countIn(s)) {
                <button type="button" (click)="set('sub', activeSub()?.slug === s.slug ? '' : s.slug)" class="chip flex shrink-0 items-center gap-1.5 py-2" [class.chip-active]="activeSub()?.slug === s.slug">{{ s.name }}<span class="text-[10px] opacity-60">{{ countIn(s) }}</span></button>
              } @else {
                <button type="button" (click)="toast.show(s.name + ' is coming soon')" title="Coming soon" class="chip flex shrink-0 items-center gap-2 py-2 text-neutral-400">{{ s.name }}<span class="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-neutral-500">Soon</span></button>
              }
            }
          </div>
        }
        <div class="flex flex-wrap items-center justify-end gap-2 md:ml-auto">
          @if (q()) { <button (click)="set('q', '')" class="chip chip-active flex items-center gap-2 py-2">“{{ q() }}” <dv-icon name="close" size="14" /></button> }
          <select aria-label="Size in stock" class="input w-auto rounded-full py-2.5 pl-5 font-medium" [value]="size()" (change)="set('size', $any($event.target).value)">
            <option value="">Any size</option>
            @for (s of sizes(); track s) { <option [value]="s">Size {{ s }} in stock</option> }
          </select>
          <select aria-label="Price" class="input w-auto rounded-full py-2.5 pl-5 font-medium" [value]="price()" (change)="set('price', $any($event.target).value)">
            @for (b of bands; track b[0]) { <option [value]="b[0]">{{ b[1] }}</option> }
          </select>
          <select aria-label="Sort" class="input w-auto rounded-full py-2.5 pl-5 font-medium" [value]="sort()" (change)="set('sort', $any($event.target).value)">
            <option value="">Newest</option><option value="price_asc">Price ↑</option><option value="price_desc">Price ↓</option>
          </select>
        </div>
      </div>
    </div>
    <div class="mx-auto max-w-7xl px-4 py-8 md:px-6">
      @if (shown() && shown()!.length === 0) {
        <div class="animate-fade-up py-20 text-center"><p class="font-display text-4xl">Nothing here yet</p><p class="mt-3 text-neutral-500">No products match these filters.</p><button class="btn mt-6" (click)="clearAll()">Clear filters</button></div>
      } @else {
        <div class="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
          @if (shown(); as s) {
            @for (p of s; track p.id; let i = $index) { <dv-product-card class="animate-fade-up" [style.animation-delay.ms]="(i < 12 ? i : 12) * 50" [p]="p" /> }
          } @else {
            @for (i of eight; track i) { <dv-product-skeleton /> }
          }
        </div>
      }
    </div>`,
})
export default class Shop {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly titleSvc = inject(Title);
  readonly toast = inject(ToastService);
  private readonly qp = toSignal(this.route.queryParamMap, { requireSync: true });
  readonly category = computed(() => this.qp().get('category') ?? '');
  readonly sort = computed(() => this.qp().get('sort') ?? '');
  readonly q = computed(() => this.qp().get('q') ?? '');
  readonly size = computed(() => this.qp().get('size') ?? '');
  readonly price = computed(() => this.qp().get('price') ?? '');
  readonly subs = computed<Sub[] | undefined>(() => SUBSECTIONS[this.category()]);
  readonly activeSub = computed(() => this.subs()?.find((s) => s.slug === (this.qp().get('sub') ?? '')));
  readonly items = signal<Product[] | null>(null);
  readonly cats = signal<Category[]>([]);
  readonly bands = PRICE_BANDS;
  readonly eight = [0, 1, 2, 3, 4, 5, 6, 7];

  readonly sizes = computed(() => [...new Set((this.items() ?? []).flatMap((p) => p.variants.map((v) => v.size)))]);
  readonly shown = computed(() => {
    let s = this.items();
    if (!s) return null;
    const sub = this.activeSub(), size = this.size(), [lo, hi] = this.price().split('-').map(Number);
    if (sub) s = s.filter((p) => matchesSub(p, sub));
    if (size) s = s.filter((p) => p.variants.some((v) => v.size === size && v.stock > 0));
    if (this.price()) s = s.filter((p) => p.price >= lo && p.price <= hi);
    return s;
  });
  readonly title = computed(() => {
    const catName = this.cats().find((c) => c.slug === this.category())?.name, sub = this.activeSub();
    return this.q() ? `Results for “${this.q()}”` : sub && catName ? `${sub.name} ${catName}` : catName ?? 'All products';
  });

  constructor() {
    api<Category[]>('/categories').then((c) => this.cats.set(c)).catch(() => {});
    effect(() => taste.category(this.category()));
    effect(() => this.titleSvc.setTitle(`${this.title()} · DUNK VIBES`));
    let seq = 0;
    effect(() => {
      const category = this.category(), sort = this.sort(), q = this.q(), mine = ++seq;
      this.items.set(null);
      const qs = new URLSearchParams({ ...(category && { category }), ...(sort && { sort }), ...(q && { q }), limit: '48' });
      api<{ items: Product[] }>(`/products?${qs}`).then((r) => mine === seq && this.items.set(r.items)).catch(() => mine === seq && this.items.set([]));
    });
  }

  countIn(s: Sub) { return (this.items() ?? []).filter((p) => matchesSub(p, s)).length; }
  set(k: string, v: string) { this.router.navigate([], { queryParams: { [k]: v || null }, queryParamsHandling: 'merge', replaceUrl: false }); }
  clearAll() { this.router.navigate(['/shop'], { queryParams: this.category() ? { category: this.category() } : {} }); }
}
