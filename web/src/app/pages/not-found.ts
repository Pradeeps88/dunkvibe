import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `<section class="mx-auto flex max-w-xl flex-col items-center px-4 py-32 text-center">
    <p class="text-[11px] font-semibold uppercase tracking-[0.3em] text-neutral-400">404</p>
    <h1 class="mt-3 font-display text-5xl">Page not found</h1>
    <p class="mt-4 text-neutral-500">The page you were looking for has moved or never existed.</p>
    <a routerLink="/shop" class="btn mt-8">Continue shopping</a></section>`,
})
export default class NotFound {}
