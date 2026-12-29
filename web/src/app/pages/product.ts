import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title, Meta } from '@angular/platform-browser';
import { api, inr, Product } from '@/lib/api';
import { addOne } from '@/lib/cart';
import { taste } from '@/lib/taste';
import { canAdvise, FitProfile, loadFit, pickFor } from '@/lib/fit';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { WishlistService } from '../core/wishlist.service';
import { Icon } from '../shared/icon';
import { hasVideo, ProductImage } from '../shared/product-image';
import { ProductCard } from '../shared/product-card';
import { Reveal } from '../shared/reveal';
import { loadManifest, resolveGarment, Resolved } from '../fitting-room/registry';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgTemplateOutlet, Icon, ProductImage, ProductCard, Reveal],
  templateUrl: './product.html',
})
export default class ProductPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly wish = inject(WishlistService);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly qp = toSignal(this.route.queryParamMap, { requireSync: true });
  readonly slug = computed(() => this.params().get('slug') ?? '');

  readonly p = signal<Product | null>(null);
  readonly related = signal<Product[]>([]);
  readonly err = signal('');
  readonly size = signal('');
  readonly hover = signal(false);
  readonly shake = signal(false);
  readonly busy = signal<'' | 'cart' | 'buy'>('');
  readonly tab = signal(0);
  readonly garment = signal<Resolved | null>(null);
  readonly fit: FitProfile | null = loadFit();
  readonly inr = inr;
  readonly tabs = ['Details', 'Fabric & care', 'Shipping'];

  readonly v = computed(() => this.p()?.variants.find((x) => x.size === this.size()) ?? null);
  readonly off = computed(() => { const p = this.p(); return p ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0; });
  readonly mine = computed(() => { const p = this.p(); return p && this.fit && canAdvise(p) ? pickFor(p, this.fit) : null; });
  readonly mineInStock = computed(() => { const m = this.mine(), p = this.p(); return !!m?.size && !!p?.variants.some((x) => x.size === m.size && x.stock > 0); });
  readonly zoom = computed(() => !hasVideo(this.p()?.imageUrl));
  readonly canAdvise = computed(() => { const p = this.p(); return !!p && canAdvise(p); });
  readonly tryOnQuery = computed(() => ({ product: this.p()?.slug, ...(this.size() && { size: this.size() }) }));

  constructor() {
    effect(() => { const s = this.slug(); untracked(() => this.load(s)); });
  }

  private async load(slug: string) {
    this.p.set(null); this.err.set(''); this.related.set([]); this.garment.set(null);
    try {
      const x = await api<Product>(`/products/${encodeURIComponent(slug)}`);
      this.p.set(x); taste.view(x);
      this.title.setTitle(`${x.name} · DUNK VIBES`);
      this.meta.updateTag({ name: 'description', content: x.description.slice(0, 155) });
      const pre = this.qp().get('size'), scan = this.fit && canAdvise(x) ? pickFor(x, this.fit).size : null;
      this.size.set([pre, scan].find((s) => s && x.variants.some((v) => v.size === s && v.stock > 0)) ?? '');
      loadManifest().then((m) => this.garment.set(resolveGarment(m, x))).catch(() => this.garment.set(null));
      api<{ items: Product[] }>(`/products?category=${x.category.slug}&limit=5`).then((r) => this.related.set(r.items.filter((i) => i.id !== x.id).slice(0, 4))).catch(() => {});
    } catch (e) { this.err.set((e as Error).message); }
  }

  async add(buyNow = false) {
    const u = this.auth.user(), p = this.p(), v = this.v();
    if (!u) { this.router.navigate(['/login'], { queryParams: { next: this.router.url } }); return; }
    if (u.role !== 'CUSTOMER') { this.toast.show('Only customer accounts can shop', 'err'); return; }
    if (!p || !v) { this.shake.set(true); setTimeout(() => this.shake.set(false), 500); this.toast.show('Please select a size', 'err'); return; }
    this.busy.set(buyNow ? 'buy' : 'cart');
    try {
      const cart = await api<{ variantId: string; quantity: number }[]>('/cart');
      const existing = cart.find((c) => c.variantId === v.id)?.quantity ?? 0;
      // buy now: make sure this size is in the bag (without adding a duplicate), then go to checkout
      if (!buyNow || existing === 0) await addOne(v.id);
      this.auth.refreshCart(); taste.addToBag(p);
      if (buyNow) { this.router.navigateByUrl('/checkout'); return; }
      this.toast.show(`${p.name} (${v.size}) added to your bag`);
    } catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(''); }
  }
}
