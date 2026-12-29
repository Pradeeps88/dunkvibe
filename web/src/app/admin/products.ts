import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { api, inr, Product } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';
import { ImageUpload } from '../shared/image-upload';

/** Every product, with stock per size (type a number and press Enter), photo, featured, price and archive controls. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, ImageUpload],
  template: `
    <div class="space-y-4">
      <div class="flex justify-end"><a routerLink="/admin/products/new" class="btn-pill"><span class="btn-pill-icon spin"><dv-icon name="plus" /></span>Add product</a></div>
      <div class="card overflow-x-auto">
        <h2 class="mb-4 text-lg font-bold">Inventory</h2>
        <table class="w-full min-w-[760px]">
          <thead><tr><th class="th">Photo</th><th class="th">Product</th><th class="th">Price</th><th class="th">Stock by size (edit &amp; press Enter)</th><th class="th">Controls</th></tr></thead>
          <tbody>
            @for (p of products(); track p.id) {
              <tr [class.opacity-40]="!p.isActive">
                <td class="td w-20"><dv-image-upload class="w-16" [value]="p.imageUrl" label="Add" [upload]="photo(p.id)" /></td>
                <td class="td"><div class="font-semibold">{{ p.name }}</div><div class="text-xs text-neutral-500">{{ p.category.name }}</div></td>
                <td class="td">{{ inr(p.price) }}@if (p.mrp > p.price) { <div class="text-xs text-neutral-400 line-through">{{ inr(p.mrp) }}</div> }</td>
                <td class="td"><div class="flex flex-wrap gap-2">
                  @for (v of p.variants; track v.id) {
                    <label class="flex items-center gap-1 text-xs"><span class="font-semibold">{{ v.size }}</span>
                      <input [value]="v.stock" inputmode="numeric" [attr.aria-label]="p.name + ' ' + v.size + ' stock'" class="w-14 rounded border px-1 py-0.5" [class]="v.stock <= 5 ? 'border-red-400 bg-red-50' : ''" (keydown.enter)="stock(v.id, $any($event.target).value)" />
                    </label>
                  }
                </div></td>
                <td class="td space-x-2 whitespace-nowrap text-xs">
                  <button class="underline" (click)="patch(p.id, { isFeatured: !p.isFeatured })">{{ p.isFeatured ? 'Unfeature' : 'Feature' }}</button>
                  <button class="underline" (click)="price(p)">Price</button>
                  <button class="underline" (click)="patch(p.id, { isActive: !p.isActive })">{{ p.isActive ? 'Archive' : 'Restore' }}</button>
                </td>
              </tr>
            } @empty { <tr><td colspan="5" class="td text-neutral-500">{{ loaded() ? 'No products yet.' : 'Loading…' }}</td></tr> }
          </tbody>
        </table>
      </div>
    </div>`,
})
export default class AdminProducts {
  private readonly toast = inject(ToastService);
  readonly inr = inr;
  readonly products = signal<Product[]>([]);
  readonly loaded = signal(false);
  constructor() { this.load(); }
  private load() { return api<Product[]>('/manage/products').then((p) => { this.products.set(p); this.loaded.set(true); }).catch((e: Error) => this.toast.show(e.message, 'err')); }
  photo = (id: string) => async (url: string) => { if (await this.patch(id, { imageUrl: url })) this.toast.show('Photo updated'); };
  async stock(id: string, value: string) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) return this.toast.show('Enter a valid stock number', 'err');
    try { await api(`/manage/variants/${id}/stock`, { method: 'PATCH', body: JSON.stringify({ stock: n }) }); this.toast.show('Stock updated'); this.load(); }
    catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  async patch(id: string, data: object) {
    try { await api(`/manage/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); this.load(); return true; }
    catch (e) { this.toast.show((e as Error).message, 'err'); return false; }
  }
  price(p: Product) {
    const v = prompt('New selling price (₹)', String(p.price));
    if (!v) return;
    const n = Number(v);
    if (!(n > 0)) return this.toast.show('Enter a valid price', 'err');
    if (n > p.mrp) return this.toast.show('Selling price cannot exceed MRP', 'err');
    this.patch(p.id, { price: n });
  }
}
