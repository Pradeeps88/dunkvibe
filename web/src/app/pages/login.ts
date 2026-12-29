import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Role } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { Icon } from '../shared/icon';

const META: Record<Role, { title: string; sub: string; dest: string; tag: string }> = {
  CUSTOMER: { title: 'Welcome back', sub: 'Sign in to track orders, save your bag and check out faster.', dest: '/account', tag: 'Customer' },
  ADMIN: { title: 'Admin console', sub: 'Manage orders, products, stock, website images and users.', dest: '/admin', tag: 'Internal · Admin' },
};

/** Sign-in for either portal. `next` (a path on this site) is where the shopper returns to afterwards. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon],
  template: `
    <div class="mx-auto grid min-h-[calc(100svh-120px)] max-w-6xl items-stretch gap-8 px-4 py-10 md:grid-cols-2 md:gap-12 md:px-6 md:py-14">
      <div class="relative hidden min-h-[560px] overflow-hidden rounded-3xl bg-neutral-900 text-white md:block">
        @if (portal() === 'CUSTOMER') { <img src="/editorial/hero.jpg" alt="" class="kenburns absolute inset-0 h-full w-full object-cover" /> }
        @else { <div class="absolute inset-0 bg-gradient-to-br from-neutral-800 via-neutral-900 to-black"></div> }
        <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/20"></div>
        <div class="relative flex h-full flex-col justify-between p-10">
          <span class="w-fit rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.25em] backdrop-blur">{{ m().tag }}</span>
          <div>
            <img src="/brand/logo-white.png" alt="DUNK VIBES" width="882" height="402" class="h-20 w-auto" />
            <p class="mt-5 max-w-xs leading-relaxed text-white/80">{{ m().sub }}</p>
          </div>
        </div>
      </div>
      <div class="flex items-center">
        <div class="mx-auto w-full max-w-md animate-fade-up">
          <h1 class="font-display text-4xl md:text-5xl">{{ m().title }}</h1>
          <p class="mt-2 text-neutral-500">{{ portal() === 'CUSTOMER' ? 'Sign in to your DUNK VIBES account.' : 'Sign in with your admin credentials.' }}</p>
          <form (ngSubmit)="submit()" class="mt-8 space-y-5">
            <div>
              <label class="field-label" for="login-email">Email</label>
              <input id="login-email" name="email" class="input" type="email" autocomplete="email" placeholder="you@example.com" [(ngModel)]="email" required />
            </div>
            <div>
              <label class="field-label" for="login-password">Password</label>
              <div class="relative">
                <input id="login-password" name="password" class="input pr-12" [type]="show() ? 'text' : 'password'" autocomplete="current-password" placeholder="Enter your password" [(ngModel)]="password" required />
                <button type="button" (click)="show.set(!show())" class="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-neutral-400 hover:text-neutral-900" [attr.aria-label]="show() ? 'Hide password' : 'Show password'"><dv-icon [name]="show() ? 'eyeoff' : 'eye'" size="18" /></button>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <label class="flex w-fit cursor-pointer select-none items-center gap-2 text-sm text-neutral-600"><input type="checkbox" name="remember" [(ngModel)]="remember" class="h-4 w-4" />Keep me signed in</label>
              @if (portal() === 'CUSTOMER') { <a routerLink="/forgot-password" class="text-sm font-semibold text-brand-accent hover:underline">Forgot password?</a> }
            </div>
            @if (error()) { <p class="animate-fade-in rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ error() }}</p> }
            <button class="btn w-full py-4" [disabled]="busy()">
              @if (busy()) { <span class="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white"></span> } @else { Sign in }
            </button>
          </form>
          @if (portal() === 'CUSTOMER') {
            <div class="my-8 flex items-center gap-4 text-xs uppercase tracking-[0.2em] text-neutral-400"><span class="h-px flex-1 bg-neutral-200"></span>New here?<span class="h-px flex-1 bg-neutral-200"></span></div>
            <a routerLink="/register" [queryParams]="next() ? { next: next() } : {}" class="btn-outline w-full py-4 text-neutral-900 hover:bg-neutral-900 hover:text-white">Create an account</a>
          } @else {
            <div class="mt-6 flex justify-center text-xs text-neutral-400"><a routerLink="/login" class="hover:text-black">Customer login</a></div>
          }
        </div>
      </div>
    </div>`,
})
export default class Login {
  // bound from the route's data; the customer route has none, and component input binding then passes undefined
  readonly portal = input<Role, Role | undefined>('CUSTOMER', { transform: (v) => v ?? 'CUSTOMER' });
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly m = computed(() => META[this.portal()]);
  readonly next = signal(((n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : ''))(this.route.snapshot.queryParamMap.get('next')));
  email = ''; password = ''; remember = true;
  readonly show = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);

  async submit() {
    this.error.set(''); this.busy.set(true);
    try { await this.auth.login(this.email, this.password, this.portal(), this.remember); this.router.navigateByUrl(this.next() || this.m().dest); }
    catch (e) { this.error.set((e as Error).message); } finally { this.busy.set(false); }
  }
}
