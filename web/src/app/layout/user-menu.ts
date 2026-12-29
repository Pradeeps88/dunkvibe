import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { RouteService } from '../core/route.service';
import { Icon } from '../shared/icon';
import { ACCOUNT_NAV, initials } from '../shared/account-nav';

/** Header account control: "Login" signed out; initials with a dropdown signed in. */
@Component({
  selector: 'dv-user-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  host: { '(document:mousedown)': 'outside($event)', '(document:keydown.escape)': 'open.set(false)' },
  template: `
    @if (!auth.user()) {
      <a routerLink="/login" class="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] transition hover:opacity-60" aria-label="Login">
        <dv-icon name="user" stroke="1.3" /><span class="hidden md:inline">Login</span>
      </a>
    } @else if (auth.user()!.role !== 'CUSTOMER') {
      <a routerLink="/admin" class="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] transition hover:opacity-60">
        <dv-icon name="user" stroke="1.3" /><span class="hidden md:inline">Admin panel</span>
      </a>
    } @else {
      @let u = auth.user()!;
      <div class="relative">
        <button (click)="open.set(!open())" aria-haspopup="menu" [attr.aria-expanded]="open()" aria-label="Account menu" class="flex items-center gap-2 transition hover:opacity-70">
          <span class="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold" [class]="light() ? 'bg-white text-black' : 'bg-neutral-900 text-white'">{{ initials(u.name) }}</span>
          <span class="hidden max-w-[110px] truncate text-[11px] font-medium uppercase tracking-[0.15em] md:inline">Hi, {{ u.name.split(' ')[0] }}</span>
          <dv-icon name="chevron" size="16" class="hidden transition-transform md:inline-flex" [class.rotate-180]="open()" />
        </button>
        <div role="menu" class="absolute right-0 top-full z-50 mt-3 w-72 origin-top-right overflow-hidden rounded-2xl border border-neutral-100 bg-white text-neutral-900 shadow-2xl transition-all duration-200"
          [class]="open() ? 'visible scale-100 opacity-100' : 'invisible scale-95 opacity-0'">
          <div class="flex items-center gap-3 bg-neutral-50 px-5 py-4">
            <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white">{{ initials(u.name) }}</span>
            <div class="min-w-0"><div class="truncate font-semibold">{{ u.name }}</div><div class="truncate text-xs text-neutral-500">{{ u.email }}</div></div>
          </div>
          <nav class="py-2">
            @for (n of nav; track n.href) {
              <a [routerLink]="n.href" role="menuitem" (click)="open.set(false)" class="flex items-center gap-3 px-5 py-2.5 transition hover:bg-neutral-50" [class.bg-neutral-50]="route.path() === n.href">
                <dv-icon [name]="n.icon" class="text-neutral-500" />
                <span class="min-w-0"><span class="block text-sm font-medium">{{ n.label }}</span><span class="block text-xs text-neutral-500">{{ n.hint }}</span></span>
              </a>
            }
          </nav>
          <button role="menuitem" (click)="logout()" class="flex w-full items-center gap-3 border-t border-neutral-100 px-5 py-3.5 text-left text-sm font-medium text-red-600 transition hover:bg-red-50">
            <dv-icon name="logout" /> Logout
          </button>
        </div>
      </div>
    }`,
})
export class UserMenu {
  readonly light = input(false);
  readonly auth = inject(AuthService);
  readonly route = inject(RouteService);
  private readonly router = inject(Router);
  private readonly el = inject(ElementRef<HTMLElement>);
  readonly open = signal(false);
  readonly nav = ACCOUNT_NAV;
  readonly initials = initials;

  constructor() { effect(() => { this.route.path(); this.open.set(false); }); }

  outside(e: MouseEvent) { if (this.open() && !this.el.nativeElement.contains(e.target as Node)) this.open.set(false); }
  logout() { this.open.set(false); this.auth.logout(); this.router.navigateByUrl('/'); }
}
