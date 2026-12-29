import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { api, Category, imgUrl, Product } from '@/lib/api';
import { rankForShopper, taste } from '@/lib/taste';
import { Icon } from '../shared/icon';
import { ProductCard, ProductSkeleton } from '../shared/product-card';
import { Reveal } from '../shared/reveal';
import { UrlPipe } from '../shared/url.pipe';
import { loadManifest } from '../fitting-room/registry';

const LOOKS = [
  { img: '/editorial/look-blue-tee.jpg', title: 'Clear skies', sub: 'Blue tee and baggy light jeans', href: '/shop?category=jeans' },
  { img: '/editorial/look-maroon-tee.jpg', title: 'Off-duty denim', sub: 'Maroon tee and straight blue jeans', href: '/shop?category=jeans' },
  { img: '/editorial/look-layers.jpg', title: 'Smart, relaxed', sub: 'Black DV tee and straight blue jeans', href: '/shop?category=t-shirts' },
  { img: '/editorial/look-olive-tee.jpg', title: 'Weekend uniform', sub: 'Olive tee and baggy light jeans', href: '/shop?category=t-shirts' },
];
const VALUES = [['truck', 'Complimentary shipping', 'On orders above ₹999'], ['return', '7-day returns', 'Effortless exchanges'], ['shield', 'Secure checkout', 'COD & online payments'], ['star', 'Premium fabrics', '240 GSM combed cotton']];
const TICKER = ['Free shipping above ₹999', '7-day easy returns', 'Cash on delivery available', 'Live 3D fitting room', 'Secure UPI & card payments'];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, ProductCard, ProductSkeleton, Reveal, UrlPipe],
  templateUrl: './home.html',
})
export default class Home {
  readonly site = signal<Record<string, string>>({ hero: '/editorial/hero.jpg', story: '/editorial/story.jpg', lookbook: '/editorial/flatlay.jpg' });
  readonly featured = signal<Product[] | null>(null);
  readonly latest = signal<Product[] | null>(null);
  readonly cats = signal<Category[]>([]);
  readonly picks = signal<Product[]>([]);
  readonly fittingSlug = signal<string | null>(null);
  readonly looks = LOOKS; readonly values = VALUES; readonly ticker = [...TICKER, ...TICKER];
  readonly imgUrl = imgUrl;
  readonly four = [0, 1, 2, 3];
  readonly bestsellers = computed(() => {
    const f = this.featured() ?? [], l = this.latest() ?? [];
    return [...f, ...l.filter((p) => !f.some((x) => x.id === p.id))].slice(0, 8);
  });

  constructor() {
    api<Record<string, string>>('/site').then((s) => this.site.update((d) => ({ ...d, ...s }))).catch(() => {});
    api<{ items: Product[] }>('/products?featured=true&limit=8').then((r) => this.featured.set(r.items)).catch(() => this.featured.set([]));
    api<{ items: Product[] }>('/products?limit=12').then((r) => {
      this.latest.set(r.items);
      if (taste.hasSignal()) this.picks.set(rankForShopper(r.items).slice(0, 4));
    }).catch(() => this.latest.set([]));
    api<Category[]>('/categories').then((c) => this.cats.set(c)).catch(() => {});
    loadManifest().then((m) => this.fittingSlug.set(Object.keys(m.products)[0] ?? null)).catch(() => {});
  }
}
