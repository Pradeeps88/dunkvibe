import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { imgUrl, inr } from '@/lib/api';
import { WishlistService } from '../core/wishlist.service';
import { Icon } from '../shared/icon';

/** Saved-for-later list. It lives in this browser only (the API has no wishlist), so it works signed in or out. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  template: `
    <div class="mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-14">
      <p class="eyebrow">Saved for later</p>
      <h1 class="mt-3 font-display text-4xl md:text-6xl">Wishlist @if (wish.count()) { <span class="text-neutral-300">({{ wish.count() }})</span> }</h1>
      @if (!wish.count()) {
        <div class="mx-auto flex max-w-md flex-col items-center py-20 text-center">
          <span class="flex h-20 w-20 items-center justify-center rounded-full bg-brand-soft text-brand-accent"><dv-icon name="heart" size="36" stroke="1.4" /></span>
          <p class="mt-6 text-neutral-500">Tap the heart on any product to keep it here.</p>
          <a routerLink="/shop" class="btn mt-8">Browse the shop <dv-icon name="arrow" /></a>
        </div>
      } @else {
        <p class="mt-3 text-sm text-neutral-500">Kept on this device only.</p>
        <div class="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          @for (p of wish.items(); track p.id) {
            <div class="group flex flex-col">
              <a [routerLink]="['/product', p.slug]" class="relative block aspect-[3/4] overflow-hidden rounded-2xl" [style.background]="p.color">
                @if (p.imageUrl) { <img [src]="imgUrl(p.imageUrl)" [alt]="p.name" loading="lazy" class="h-full w-full object-cover transition duration-700 group-hover:scale-105" /> }
              </a>
              <div class="mt-3 flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <a [routerLink]="['/product', p.slug]" class="line-clamp-2 text-sm font-semibold uppercase tracking-wide hover:text-brand-accent">{{ p.name }}</a>
                  <div class="mt-1 text-sm"><b>{{ inr(p.price) }}</b>@if (p.mrp > p.price) { <span class="ml-2 text-neutral-400 line-through">{{ inr(p.mrp) }}</span> }</div>
                </div>
                <button (click)="wish.remove(p.id)" class="shrink-0 text-xs font-bold uppercase tracking-wider text-neutral-400 transition hover:text-red-600" [attr.aria-label]="'Remove ' + p.name">Remove</button>
              </div>
              <a [routerLink]="['/product', p.slug]" class="btn-outline mt-3 py-2.5 text-neutral-900 hover:bg-neutral-900 hover:text-white">Choose size</a>
            </div>
          }
        </div>
      }
    </div>`,
})
export default class Wishlist {
  readonly wish = inject(WishlistService);
  readonly inr = inr; readonly imgUrl = imgUrl;
}
