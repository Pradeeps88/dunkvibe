import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RouteService } from '../core/route.service';
import { UrlPipe } from '../shared/url.pipe';

const COLS: [string, [string, string][]][] = [
  ['Shop', [['All products', '/shop'], ['T-Shirts', '/shop?category=t-shirts'], ['Jeans', '/shop?category=jeans'], ['Fitting room', '/try-on'], ['Find my size', '/fit']]],
  ['Account', [['Login', '/login'], ['Create account', '/register'], ['My orders', '/account'], ['Cart', '/cart']]],
  ['Company', [['Privacy', '/privacy'], ['Admin login', '/admin/login']]],
];

@Component({
  selector: 'dv-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, UrlPipe],
  template: `
    @if (show()) {
      <footer class="bg-neutral-950 pb-[env(safe-area-inset-bottom)] text-sm text-neutral-400">
        <div class="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-5 md:px-6">
          <div class="md:col-span-2">
            <img src="/brand/logo-white.png" alt="DUNK VIBES — Wear your vibe" width="882" height="402" class="h-16 w-auto" />
            <p class="mt-3 max-w-xs">Wear your vibe. Premium everyday streetwear, designed and made in India.</p>
          </div>
          @for (c of cols; track c[0]) {
            <div>
              <div class="mb-5 text-[11px] font-medium uppercase tracking-[0.25em] text-white">{{ c[0] }}</div>
              <ul class="space-y-2.5">@for (l of c[1]; track l[0]) { <li><a [routerLink]="l[1] | url" class="transition hover:pl-1 hover:text-white">{{ l[0] }}</a></li> }</ul>
            </div>
          }
        </div>
        <div class="border-t border-neutral-900 py-6 text-center text-xs">© {{ year }} DUNK VIBES. All rights reserved.</div>
      </footer>
    }`,
})
export class Footer {
  private readonly route = inject(RouteService);
  readonly cols = COLS;
  readonly year = new Date().getFullYear();
  // sign-in screens and the full-screen fitting room stay focused
  readonly show = computed(() => { const p = this.route.path(); return !p.startsWith('/admin') && !p.startsWith('/try-on') && !['/login', '/register', '/forgot-password'].includes(p); });
}
