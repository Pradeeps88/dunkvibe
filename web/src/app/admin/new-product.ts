import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { api, Category, MasterItem } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';
import { ImageUpload } from '../shared/image-upload';

type Masters = Record<'SIZE' | 'COLOR' | 'FABRIC' | 'FIT', MasterItem[]>;
const blank = () => ({ name: '', description: '', price: '', mrp: '', categoryId: '', color: '', fabric: '', fit: '', imageUrl: '', stock: '20', featured: false });

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, ImageUpload],
  template: `
    <form (ngSubmit)="submit()" class="grid gap-6 lg:grid-cols-3">
      <div class="space-y-6 lg:col-span-2">
        <div class="card space-y-4">
          <h3 class="font-semibold">Basic details</h3>
          <label class="block"><span class="field-label">Product name</span><input class="input" name="name" [(ngModel)]="f.name" required /></label>
          <label class="block"><span class="field-label">Description</span><textarea rows="4" class="input" name="desc" [(ngModel)]="f.description" required></textarea></label>
        </div>
        <div class="card grid gap-4 md:grid-cols-3">
          <h3 class="font-semibold md:col-span-3">Pricing</h3>
          <label class="block"><span class="field-label">Selling price (₹)</span><input type="number" min="1" class="input" name="price" [ngModel]="f.price" (ngModelChange)="f.price = $event; prices.set([$event, f.mrp])" required /></label>
          <label class="block"><span class="field-label">MRP (₹)</span><input type="number" min="1" class="input" name="mrp" [ngModel]="f.mrp" (ngModelChange)="f.mrp = $event; prices.set([f.price, $event])" required /></label>
          <div><span class="field-label">Discount</span><div class="input bg-neutral-100 font-semibold text-green-700">{{ off() > 0 ? off() + '% off' : '—' }}</div></div>
        </div>
        <div class="card space-y-4">
          <div class="flex items-center justify-between"><h3 class="font-semibold">Sizes &amp; stock</h3><a routerLink="/admin/masters/sizes" class="text-xs underline">Manage sizes</a></div>
          <div class="flex flex-wrap gap-2">
            @for (s of m().SIZE; track s.id) {
              <button type="button" (click)="toggleSize(s.name)" [attr.aria-pressed]="sizes().includes(s.name)" class="h-11 min-w-11 rounded-lg border-2 px-3 text-sm font-semibold transition" [class]="sizes().includes(s.name) ? 'border-black bg-black text-white' : 'border-neutral-200 hover:border-black'">{{ s.name }}</button>
            } @empty { <p class="text-sm text-neutral-500">No sizes yet — add them in Masters → Sizes.</p> }
          </div>
          <label class="block"><span class="field-label">Initial stock per size</span><input type="number" min="0" class="input max-w-[160px]" name="stock" [(ngModel)]="f.stock" required />
            <span class="mt-1 block text-[11px] text-neutral-400">You can adjust stock per size later from All products.</span></label>
        </div>
      </div>
      <div class="space-y-6">
        <div class="card"><h3 class="mb-3 font-semibold">Product photo</h3><dv-image-upload [value]="image()" [upload]="setImage" /></div>
        <div class="card space-y-4">
          <h3 class="font-semibold">Organisation</h3>
          <label class="block"><span class="field-label">Category</span>
            <select class="input" name="cat" [(ngModel)]="f.categoryId" required>@for (c of cats(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select></label>
          <div><span class="field-label">Colour</span>
            <div class="flex flex-wrap gap-2">
              @for (c of m().COLOR; track c.id) {
                <button type="button" [title]="c.name" [attr.aria-label]="c.name" [attr.aria-pressed]="f.color === c.value" (click)="f.color = f.color === c.value ? '' : c.value ?? ''" class="h-8 w-8 rounded-full border transition" [class]="f.color === c.value ? 'scale-110 ring-2 ring-black ring-offset-2' : 'border-neutral-300 hover:scale-110'" [style.background]="c.value"></button>
              }
            </div>
            @if (f.color) { <span class="mt-1 block text-xs text-neutral-500">{{ colourName(f.color) }}</span> }
          </div>
          <label class="block"><span class="field-label">Fabric</span><select class="input" name="fabric" [(ngModel)]="f.fabric"><option value="">Select fabric</option>@for (i of m().FABRIC; track i.id) { <option [value]="i.name">{{ i.name }}</option> }</select></label>
          <label class="block"><span class="field-label">Fit</span><select class="input" name="fit" [(ngModel)]="f.fit"><option value="">Select fit</option>@for (i of m().FIT; track i.id) { <option [value]="i.name">{{ i.name }}</option> }</select></label>
          <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="featured" [(ngModel)]="f.featured" /> Show in Bestsellers</label>
        </div>
        <button class="btn-pill w-full" [disabled]="busy()"><span class="btn-pill-icon"><dv-icon name="check" /></span>{{ busy() ? 'Saving…' : 'Create product' }}</button>
      </div>
    </form>`,
})
export default class AdminNewProduct {
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  readonly cats = signal<Category[]>([]);
  readonly m = signal<Masters>({ SIZE: [], COLOR: [], FABRIC: [], FIT: [] });
  readonly sizes = signal<string[]>([]);
  readonly image = signal('');
  readonly busy = signal(false);
  readonly prices = signal<[string, string]>(['', '']);
  readonly off = computed(() => { const [p, m] = this.prices().map(Number); return p && m ? Math.round(((m - p) / m) * 100) : 0; });
  f = blank();

  constructor() {
    api<Category[]>('/categories').then((c) => { this.cats.set(c); this.f.categoryId ||= c[0]?.id ?? ''; }).catch(() => {});
    api<MasterItem[]>('/masters').then((all) => {
      const g: Masters = { SIZE: [], COLOR: [], FABRIC: [], FIT: [] };
      all.forEach((i) => g[i.type as keyof Masters]?.push(i));
      this.m.set(g);
      this.sizes.set(g.SIZE.filter((s) => ['S', 'M', 'L', 'XL'].includes(s.name)).map((s) => s.name));
    }).catch(() => {});
  }
  setImage = (url: string) => { this.f.imageUrl = url; this.image.set(url); };
  toggleSize(s: string) { this.sizes.update((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s])); }
  colourName(v: string) { return this.m().COLOR.find((c) => c.value === v)?.name; }

  async submit() {
    const f = this.f;
    if (!f.imageUrl) return this.toast.show('Upload a product photo', 'err');
    if (!this.sizes().length) return this.toast.show('Select at least one size', 'err');
    if (Number(f.price) > Number(f.mrp)) return this.toast.show('Selling price cannot exceed MRP', 'err');
    this.busy.set(true);
    try {
      const order = this.m().SIZE.map((s) => s.name);
      await api('/manage/products', { method: 'POST', body: JSON.stringify({
        name: f.name, description: f.description, price: Number(f.price), mrp: Number(f.mrp), categoryId: f.categoryId, imageUrl: f.imageUrl, isFeatured: f.featured,
        ...(f.color && { color: f.color }), ...(f.fabric && { fabric: f.fabric }), ...(f.fit && { fit: f.fit }),
        variants: [...this.sizes()].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((size) => ({ size, stock: Number(f.stock) })),
      }) });
      this.toast.show('Product created'); this.router.navigateByUrl('/admin/products');
    } catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(false); }
  }
}
