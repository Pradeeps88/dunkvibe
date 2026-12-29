import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { RouteService } from '../core/route.service';
import { ACCOUNT_NAV, initials } from '../shared/account-nav';
import { Icon } from '../shared/icon';

/** My account: member card and section nav beside the current section. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterOutlet, Icon],
  template: `
    <div class="relative">
      <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 bg-gradient-to-b from-[#c8a15a]/10 to-transparent"></div>
      <div class="mx-auto max-w-6xl px-4 pb-14 pt-4 md:pb-20">
        <div class="mb-8 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" class="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-400">
            <a routerLink="/" class="flex items-center gap-1.5 transition hover:text-neutral-900"><dv-icon name="home" size="14" /> Home</a>
            <dv-icon name="chevron" size="12" class="-rotate-90" />
            <a routerLink="/account" class="transition hover:text-neutral-900">My account</a>
            @if (current(); as c) { @if (c.href !== '/account') { <dv-icon name="chevron" size="12" class="-rotate-90" /><span class="text-neutral-900">{{ c.label }}</span> } }
          </nav>
          <a routerLink="/shop" class="group flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a8843f] transition hover:text-neutral-900">Continue shopping <dv-icon name="arrow" size="14" class="transition group-hover:translate-x-1" /></a>
        </div>

        <div class="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[270px_minmax(0,1fr)]">
          <aside class="min-w-0 md:sticky md:top-24 md:self-start">
            <div class="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#161310] via-[#0b0b0b] to-[#0b0b0b] p-5 text-white shadow-[0_20px_40px_-20px_rgba(0,0,0,0.5)]">
              <div class="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#c8a15a]/25 blur-2xl"></div>
              <img src="/brand/mark-white.png" alt="" class="pointer-events-none absolute -bottom-4 -right-4 h-24 w-24 object-contain opacity-[0.06]" />
              <div class="relative flex items-center gap-3">
                <span class="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#e8cd8a] to-[#a8843f] p-[2px] shadow-[0_0_0_4px_rgba(200,161,90,0.12)]">
                  <span class="flex h-full w-full items-center justify-center rounded-full bg-[#0b0b0b] font-display text-lg font-semibold text-[#e8cd8a]">{{ initials(auth.user()?.name) }}</span>
                </span>
                <div class="min-w-0">
                  <div class="text-[11px] uppercase tracking-[0.2em] text-neutral-400">Hello,</div>
                  <div class="truncate text-lg font-semibold leading-tight">{{ auth.user()?.name }}</div>
                  <div class="truncate text-xs text-neutral-400">{{ auth.user()?.email }}</div>
                </div>
              </div>
              <div class="relative mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-4">
                <span class="inline-flex items-center gap-1.5 rounded-full border border-[#c8a15a]/40 bg-[#c8a15a]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e8cd8a]">✦ Vibe member</span>
                <a routerLink="/account/profile" class="text-[11px] font-semibold uppercase tracking-[0.15em] text-neutral-400 transition hover:text-[#e8cd8a]">Edit</a>
              </div>
            </div>

            <nav aria-label="My account" class="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:rounded-2xl md:border md:border-neutral-200/80 md:bg-white md:p-2 md:shadow-sm">
              @for (n of nav; track n.href) {
                @let active = route.path() === n.href;
                <a [routerLink]="n.href" [attr.aria-current]="active ? 'page' : null" class="group relative flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition md:rounded-xl md:border-0 md:px-3 md:py-2.5"
                  [class]="active ? 'border-neutral-900 bg-neutral-900 text-white md:bg-[#c8a15a]/10 md:text-neutral-900' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'">
                  <span class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg transition md:flex" [class]="active ? 'bg-[#a8843f] text-white shadow-sm' : 'bg-neutral-100 text-neutral-500 group-hover:bg-white group-hover:text-neutral-900'"><dv-icon [name]="n.icon" size="18" /></span>
                  <span class="md:flex-1"><span class="block font-medium">{{ n.label }}</span><span class="hidden text-[11px] md:block" [class]="active ? 'text-[#8a6a33]' : 'text-neutral-400'">{{ n.hint }}</span></span>
                </a>
              }
              <button (click)="logout()" class="group relative flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full border border-red-200 px-4 py-2 text-sm text-red-600 transition hover:bg-red-50 md:mt-2 md:rounded-xl md:border-0 md:px-3 md:py-2.5">
                <span class="hidden h-9 w-9 items-center justify-center rounded-lg bg-red-50 transition group-hover:bg-red-100 md:flex"><dv-icon name="logout" size="18" /></span>Logout
              </button>
            </nav>
          </aside>
          <div class="min-w-0 animate-fade-up"><router-outlet /></div>
        </div>
      </div>
    </div>`,
})
export default class AccountShell {
  readonly auth = inject(AuthService);
  readonly route = inject(RouteService);
  private readonly router = inject(Router);
  readonly nav = ACCOUNT_NAV;
  readonly initials = initials;
  readonly current = computed(() => ACCOUNT_NAV.find((n) => n.href === this.route.path()));
  logout() { this.auth.logout(); this.router.navigateByUrl('/'); }
}
