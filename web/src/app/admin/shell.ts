import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { RouteService } from '../core/route.service';
import { lockScroll } from '../core/scroll-lock';
import { Icon } from '../shared/icon';

type Item = { label: string; href: string; icon: string; children?: { label: string; href: string }[] };
const MENU: { section: string; items: Item[] }[] = [
  { section: 'Overview', items: [{ label: 'Dashboard', href: '/admin', icon: 'home' }] },
  { section: 'Sales', items: [{ label: 'Orders', href: '/admin/orders', icon: 'bag' }] },
  { section: 'Catalogue', items: [
    { label: 'Products', href: '/admin/products', icon: 'package', children: [{ label: 'All products', href: '/admin/products' }, { label: 'Add product', href: '/admin/products/new' }] },
    { label: 'Masters', href: '/admin/masters', icon: 'menu', children: [
      { label: 'Categories', href: '/admin/masters/categories' }, { label: 'Sizes', href: '/admin/masters/sizes' },
      { label: 'Colours', href: '/admin/masters/colors' }, { label: 'Fabrics', href: '/admin/masters/fabrics' }, { label: 'Fits', href: '/admin/masters/fits' },
    ] },
  ] },
  { section: 'Content', items: [{ label: 'Website images', href: '/admin/website', icon: 'camera' }] },
  { section: 'Settings', items: [{ label: 'Users', href: '/admin/users', icon: 'user' }, { label: 'Audit log', href: '/admin/audit', icon: 'shield' }] },
];

/** Admin console frame: dark sidebar (a drawer on phones), title bar with the signed-in admin's menu. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, RouterOutlet, Icon],
  host: { '(document:mousedown)': 'outside($event)', '(document:keydown.escape)': 'mobile.set(false); menu.set(false)' },
  template: `
    <ng-template #sidebar>
      <div class="flex h-full flex-col bg-neutral-950 px-3 py-6">
        <a routerLink="/admin" class="mb-8 block px-3"><img src="/brand/logo-white.png" alt="DUNK VIBES" width="882" height="402" class="h-12 w-auto" /></a>
        <nav aria-label="Admin" class="flex-1 space-y-6 overflow-y-auto overscroll-contain">
          @for (s of menuItems; track s.section) {
            <div>
              <div class="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.25em] text-neutral-500">{{ s.section }}</div>
              <ul class="space-y-0.5">
                @for (i of s.items; track i.href) {
                  <li>
                    @if (i.children) {
                      <button (click)="toggle(i.href)" [attr.aria-expanded]="!!open()[i.href]" class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition" [class]="isActive(i.href) ? 'text-white' : 'text-neutral-400 hover:bg-white/5 hover:text-white'">
                        <dv-icon [name]="i.icon" size="18" stroke="1.6" /><span class="flex-1 text-left">{{ i.label }}</span><dv-icon name="chevron" size="14" class="transition-transform duration-300" [class.-rotate-90]="!open()[i.href]" />
                      </button>
                      <ul class="overflow-hidden transition-all duration-300" [class]="open()[i.href] ? 'max-h-80 opacity-100' : 'max-h-0 opacity-0'">
                        @for (c of i.children; track c.href) {
                          <li><a [routerLink]="c.href" class="relative flex items-center py-2 pl-11 pr-3 text-[13px] transition" [class]="route.path() === c.href ? 'text-white' : 'text-neutral-500 hover:text-white'">
                            <span class="absolute left-[21px] h-1.5 w-1.5 rounded-full" [class]="route.path() === c.href ? 'bg-brand-accent' : 'bg-neutral-700'"></span>{{ c.label }}</a></li>
                        }
                      </ul>
                    } @else {
                      <a [routerLink]="i.href" class="relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition" [class]="isActive(i.href) ? 'bg-white/10 text-white' : 'text-neutral-400 hover:bg-white/5 hover:text-white'">
                        @if (isActive(i.href)) { <span class="absolute inset-y-0 left-0 w-0.5 bg-brand-accent"></span> }<dv-icon [name]="i.icon" size="18" stroke="1.6" /> {{ i.label }}
                      </a>
                    }
                  </li>
                }
              </ul>
            </div>
          }
        </nav>
      </div>
    </ng-template>

    <div class="min-h-screen bg-neutral-50">
      <aside class="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block"><ng-container [ngTemplateOutlet]="sidebar" /></aside>
      <div [attr.aria-hidden]="!mobile()" class="fixed inset-0 z-50 transition-[visibility] duration-300 lg:hidden" [class]="mobile() ? 'visible' : 'pointer-events-none invisible'">
        <div (click)="mobile.set(false)" class="absolute inset-0 bg-black/50 transition-opacity" [class]="mobile() ? 'opacity-100' : 'opacity-0'"></div>
        <aside class="absolute inset-y-0 left-0 w-72 bg-neutral-950 pt-[env(safe-area-inset-top)] transition-transform duration-300" [class]="mobile() ? 'translate-x-0' : '-translate-x-full'">
          <button (click)="mobile.set(false)" aria-label="Close menu" class="absolute right-3 top-6 z-10 text-white"><dv-icon name="close" /></button>
          <ng-container [ngTemplateOutlet]="sidebar" />
        </aside>
      </div>
      <div class="lg:pl-64">
        <header class="sticky top-0 z-30 box-content flex h-16 items-center gap-4 border-b border-neutral-200 bg-white px-4 pt-[env(safe-area-inset-top)] md:px-8">
          <button class="lg:hidden" aria-label="Open menu" (click)="mobile.set(true)"><dv-icon name="menu" /></button>
          <div class="min-w-0">
            <div class="truncate text-[11px] text-neutral-400">Admin@for (c of crumbs(); track $index) { / {{ c }} }</div>
            <h1 class="truncate font-display text-xl capitalize leading-tight md:text-2xl">{{ title() }}</h1>
          </div>
          <div class="ml-auto flex items-center gap-2 md:gap-4">
            <a routerLink="/" target="_blank" class="hidden items-center gap-2 px-3 py-2 text-xs font-medium uppercase tracking-[0.15em] text-neutral-500 transition hover:text-black sm:flex"><dv-icon name="arrow" size="16" /> View store</a>
            <div class="relative" #menuBox>
              <button (click)="menu.set(!menu())" class="flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-2 transition hover:bg-neutral-100" aria-haspopup="menu" [attr.aria-expanded]="menu()">
                <span class="flex h-9 w-9 items-center justify-center rounded-full bg-brand-accent text-sm font-semibold text-white">{{ auth.user()?.name?.[0] }}</span>
                <span class="hidden text-left md:block"><span class="block text-sm font-medium leading-tight">{{ auth.user()?.name }}</span><span class="block text-[11px] text-neutral-500">Administrator</span></span>
                <dv-icon name="chevron" size="14" class="text-neutral-400 transition-transform" [class.rotate-180]="menu()" />
              </button>
              <div role="menu" class="absolute right-0 top-full mt-2 w-64 origin-top-right overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl transition-all duration-200" [class]="menu() ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'">
                <div class="border-b px-4 py-3"><div class="text-sm font-semibold">{{ auth.user()?.name }}</div><div class="truncate text-xs text-neutral-500">{{ auth.user()?.email }}</div></div>
                <a routerLink="/" target="_blank" role="menuitem" class="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-neutral-50 sm:hidden"><dv-icon name="arrow" size="18" /> View store</a>
                <a routerLink="/admin/users" role="menuitem" class="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-neutral-50"><dv-icon name="user" size="18" /> Manage users</a>
                <button role="menuitem" (click)="logout()" class="flex w-full items-center gap-3 border-t px-4 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"><dv-icon name="logout" size="18" /> Logout</button>
              </div>
            </div>
          </div>
        </header>
        <main class="animate-fade-in p-4 md:p-8"><router-outlet /></main>
      </div>
    </div>`,
})
export default class AdminShell {
  readonly auth = inject(AuthService);
  readonly route = inject(RouteService);
  private readonly router = inject(Router);
  private readonly el = inject(ElementRef<HTMLElement>);
  readonly menuItems = MENU;
  readonly mobile = signal(false);
  readonly menu = signal(false);
  readonly open = signal<Record<string, boolean>>({});
  readonly crumbs = computed(() => this.route.path().split('/').filter(Boolean).slice(1).map((c) => c.replace(/-/g, ' ')));
  readonly title = computed(() => this.crumbs().at(-1) ?? 'dashboard');
  private unlock: (() => void) | null = null;

  constructor() {
    effect(() => {
      const p = this.route.path();
      this.mobile.set(false); this.menu.set(false);
      for (const s of MENU) for (const i of s.items) if (i.children && this.isActive(i.href, p)) this.open.update((o) => ({ ...o, [i.href]: true }));
    });
    effect(() => { if (this.mobile()) this.unlock ??= lockScroll(); else { this.unlock?.(); this.unlock = null; } });
  }
  isActive(h: string, p = this.route.path()) { return h === '/admin' ? p === '/admin' : p === h || p.startsWith(h + '/'); }
  toggle(h: string) { this.open.update((o) => ({ ...o, [h]: !o[h] })); }
  outside(e: MouseEvent) { const box = (this.el.nativeElement as HTMLElement).querySelector('[aria-haspopup="menu"]')?.parentElement; if (this.menu() && box && !box.contains(e.target as Node)) this.menu.set(false); }
  logout() { this.auth.logout(); this.router.navigateByUrl('/admin/login'); }
}
