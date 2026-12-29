import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { api, inr, Product } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { Icon } from '../shared/icon';
import { ProductImage } from '../shared/product-image';

type Line = { id: string; variantId: string; quantity: number; variant: { size: string; product: Product } };
const FREE_SHIPPING = 999;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, ProductImage],
  template: `
    @if (!items()) {
      <div class="mx-auto max-w-6xl space-y-4 px-4 py-12"><div class="skeleton h-10 w-48"></div><div class="skeleton h-32"></div><div class="skeleton h-32"></div></div>
    } @else if (!items()!.length) {
      <div class="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <span class="flex h-20 w-20 items-center justify-center rounded-full bg-brand-soft text-brand-accent"><dv-icon name="bag" size="36" stroke="1.4" /></span>
        <h1 class="mt-6 font-display text-4xl">Your bag is empty</h1>
        <p class="mt-3 text-neutral-500">Fresh drops are waiting.</p>
        <a routerLink="/shop" class="btn btn-gold mt-8 px-9 py-4">Start shopping <dv-icon name="arrow" /></a>
      </div>
    } @else {
      <div class="mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-14">
        <p class="eyebrow">Checkout · Step 1 of 2</p>
        <h1 class="mt-3 font-display text-4xl md:text-6xl">Your bag <span class="text-neutral-300">({{ count() }})</span></h1>
        <div class="mt-8 grid gap-8 md:grid-cols-3">
          <div class="space-y-4 md:col-span-2">
            <div class="rounded-2xl border border-neutral-200 p-4">
              <p class="text-sm font-semibold">@if (left() > 0) { Add <span class="text-brand-accent">{{ inr(left()) }}</span> more for <b>free shipping</b> } @else { You’ve unlocked <b>free shipping</b> }</p>
              <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div class="h-full bg-brand-gold transition-all duration-700" [style.width.%]="progress()"></div></div>
            </div>
            @if (err()) { <p class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ err() }}</p> }
            @for (i of items(); track i.id) {
              @let pr = i.variant.product;
              <div class="flex animate-fade-up gap-4 rounded-2xl border border-neutral-200 p-4 transition hover:border-neutral-400">
                <a [routerLink]="['/product', pr.slug]" class="w-24 shrink-0 overflow-hidden rounded-xl md:w-28"><dv-product-image [p]="pr" /></a>
                <div class="flex min-w-0 flex-1 flex-col">
                  <div class="flex justify-between gap-3">
                    <div class="min-w-0">
                      <a [routerLink]="['/product', pr.slug]" class="line-clamp-2 font-semibold uppercase tracking-wide hover:text-brand-accent">{{ pr.name }}</a>
                      <p class="mt-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Size {{ i.variant.size }}</p>
                    </div>
                    <div class="text-right"><div class="font-bold">{{ inr(pr.price * i.quantity) }}</div>@if (pr.mrp > pr.price) { <div class="text-xs text-neutral-400 line-through">{{ inr(pr.mrp * i.quantity) }}</div> }</div>
                  </div>
                  <div class="mt-auto flex items-center justify-between pt-4">
                    <div class="flex items-center rounded-full border border-neutral-300">
                      <button aria-label="Decrease" class="h-9 w-9" (click)="qty(i.variantId, i.quantity - 1)">−</button>
                      <span class="w-8 text-center text-sm font-bold">{{ i.quantity }}</span>
                      <button aria-label="Increase" class="h-9 w-9" (click)="qty(i.variantId, i.quantity + 1)">+</button>
                    </div>
                    <button class="text-xs font-bold uppercase tracking-wider text-neutral-400 transition hover:text-red-600" (click)="qty(i.variantId, 0)">Remove</button>
                  </div>
                </div>
              </div>
            }
          </div>
          <div class="h-fit space-y-3 rounded-2xl bg-brand-cream p-6 md:sticky md:top-28">
            <h2 class="text-xs font-bold uppercase tracking-[0.2em]">Order summary</h2>
            <div class="flex justify-between text-sm"><span>Total MRP</span><span>{{ inr(mrp()) }}</span></div>
            @if (mrp() > subtotal()) { <div class="flex justify-between text-sm text-green-700"><span>Discount</span><span>−{{ inr(mrp() - subtotal()) }}</span></div> }
            <div class="flex justify-between text-sm"><span>Shipping</span><span>@if (shipping()) { {{ inr(shipping()) }} } @else { <b class="text-green-700">FREE</b> }</span></div>
            <div class="flex justify-between border-t border-neutral-300 pt-3 text-lg font-bold"><span>Total</span><span>{{ inr(subtotal() + shipping()) }}</span></div>
            <a routerLink="/checkout" class="btn mt-2 w-full py-4">Proceed to checkout <dv-icon name="arrow" /></a>
          </div>
        </div>
      </div>
    }`,
})
export default class Cart {
  private readonly auth = inject(AuthService);
  readonly items = signal<Line[] | null>(null);
  readonly err = signal('');
  readonly inr = inr;
  readonly subtotal = computed(() => (this.items() ?? []).reduce((s, i) => s + i.variant.product.price * i.quantity, 0));
  readonly mrp = computed(() => (this.items() ?? []).reduce((s, i) => s + i.variant.product.mrp * i.quantity, 0));
  readonly shipping = computed(() => (this.subtotal() >= FREE_SHIPPING || this.subtotal() === 0 ? 0 : 79));
  readonly left = computed(() => Math.max(0, FREE_SHIPPING - this.subtotal()));
  readonly progress = computed(() => Math.min(100, (this.subtotal() / FREE_SHIPPING) * 100));
  readonly count = computed(() => (this.items() ?? []).reduce((s, i) => s + i.quantity, 0));

  constructor() { this.load(); }
  private load() { return api<Line[]>('/cart').then((x) => this.items.set(x)).catch((e) => { this.err.set(e.message); this.items.set([]); }); }
  async qty(variantId: string, quantity: number) {
    this.err.set('');
    try { await api('/cart', { method: 'POST', body: JSON.stringify({ variantId, quantity }) }); await this.load(); this.auth.refreshCart(); }
    catch (e) { this.err.set((e as Error).message); }
  }
}
