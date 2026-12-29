import { Injectable, computed, signal } from '@angular/core';
import type { Product } from '@/lib/api';

const KEY = 'dv_wishlist';
type Saved = Pick<Product, 'id' | 'slug' | 'name' | 'price' | 'mrp' | 'imageUrl' | 'color'> & { category: { name: string; slug: string } };

/** Saved-for-later list. Kept on this device only (there is no wishlist endpoint in the API). */
@Injectable({ providedIn: 'root' })
export class WishlistService {
  readonly items = signal<Saved[]>(this.read());
  readonly count = computed(() => this.items().length);
  private ids = computed(() => new Set(this.items().map((i) => i.id)));

  has(id: string) { return this.ids().has(id); }
  toggle(p: Product) {
    const next = this.has(p.id) ? this.items().filter((i) => i.id !== p.id)
      : [{ id: p.id, slug: p.slug, name: p.name, price: p.price, mrp: p.mrp, imageUrl: p.imageUrl, color: p.color, category: { name: p.category.name, slug: p.category.slug } }, ...this.items()];
    this.items.set(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  }
  remove(id: string) { const next = this.items().filter((i) => i.id !== id); this.items.set(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* */ } }
  private read(): Saved[] { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
}
