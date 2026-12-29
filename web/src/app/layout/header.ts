import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { RouteService } from '../core/route.service';
import { lockScroll } from '../core/scroll-lock';
import { Icon } from '../shared/icon';
import { UrlPipe } from '../shared/url.pipe';
import { WishlistService } from '../core/wishlist.service';
import { ACCOUNT_NAV, initials } from '../shared/account-nav';
import { UserMenu } from './user-menu';
import { SearchPanel } from './search-panel';
import { loadCatalogue, slugFromHref, subCount, SUBSECTIONS, Sub } from '@/lib/subsections';
import type { Product } from '@/lib/api';

// Top edge of the homepage hero; the clear header fades from it into the photo.
const HERO_TOP = '#111111';
const FOOTER_BG = '#0a0a0a';
const NAV: [string, string][] = [['Home', '/'], ['T-Shirts', '/shop?category=t-shirts'], ['Jeans', '/shop?category=jeans'], ['Fitting room', '/try-on'], ['Find my size', '/fit']];

@Component({
  selector: 'dv-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, UrlPipe, UserMenu, SearchPanel],
  host: { '(window:scroll)': 'onScroll()', '(window:resize)': 'onScroll()' },
  templateUrl: './header.html',
})
export class Header {
  readonly auth = inject(AuthService);
  readonly route = inject(RouteService);
  private readonly router = inject(Router);
  readonly nav = NAV.map(([label, href]) => ({ label, href, subs: SUBSECTIONS[slugFromHref(href)] as Sub[] | undefined, cat: slugFromHref(href) }));
  readonly accountNav = ACCOUNT_NAV;
  readonly wish = inject(WishlistService);
  readonly initials = initials;

  readonly open = signal(false);
  readonly search = signal(false);
  readonly scrolled = signal(false);
  readonly nearEnd = signal(false);
  readonly bump = signal(false);
  readonly closedMenu = signal('');
  readonly catalogue = signal<Product[] | null>(null);

  readonly hidden = computed(() => { const p = this.route.path(); return (p.startsWith('/admin') && p !== '/admin/login') || p.startsWith('/try-on'); });
  readonly clear = computed(() => this.route.path() === '/' && !this.scrolled() && !this.search());
  private raf = 0;

  constructor() {
    loadCatalogue().then((c) => this.catalogue.set(c)).catch(() => this.catalogue.set([]));
    effect(() => { this.route.path(); this.open.set(false); this.search.set(false); queueMicrotask(() => this.measure()); });

    // one scroll lock while the drawer or search is open
    let unlock: (() => void) | null = null;
    effect(() => {
      const want = this.open() || this.search();
      if (want && !unlock) unlock = lockScroll();
      else if (!want && unlock) { unlock(); unlock = null; }
    });
    inject(DestroyRef).onDestroy(() => unlock?.());

    let prev = 0, t: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const n = this.auth.cartCount();
      if (n > prev) { this.bump.set(true); clearTimeout(t); t = setTimeout(() => this.bump.set(false), 400); }
      prev = n;
    });

    // Status bar / Dynamic Island strip and rubber-band colour follow the header: black over the hero, white elsewhere,
    // black again near the footer.
    effect(() => {
      const top = this.clear() ? HERO_TOP : this.route.path().startsWith('/try-on') ? '#000000' : '#ffffff';
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
      meta.content = top;
      document.documentElement.style.backgroundColor = this.nearEnd() ? FOOTER_BG : top;
    });
  }

  onScroll() { if (!this.raf) this.raf = requestAnimationFrame(() => this.measure()); }
  private measure() {
    this.raf = 0;
    const y = window.scrollY;
    this.scrolled.set(y > 10);
    this.nearEnd.set(y > 0 && y + window.innerHeight > document.documentElement.scrollHeight - 160);
  }

  count(cat: string, s: Sub) { return subCount(this.catalogue(), cat, s); }
  pick(h: string) { this.closedMenu.set(h); (document.activeElement as HTMLElement | null)?.blur(); }
  drawerClick(e: Event) { if ((e.target as HTMLElement).closest('a,button')) this.open.set(false); }
  logout() { this.auth.logout(); this.router.navigateByUrl('/'); }
}
