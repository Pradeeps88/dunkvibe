import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { api } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';

export type MasterKind = 'categories' | 'sizes' | 'colors' | 'fabrics' | 'fits';
export const MASTER_META: Record<MasterKind, { title: string; singular: string; type?: string; hint: string; hasColor?: boolean; example: string }> = {
  categories: { title: 'Categories', singular: 'category', hint: 'Shown in the store navigation, shop filters and the product form.', example: 'Polos' },
  sizes: { title: 'Sizes', singular: 'size', type: 'SIZE', hint: 'Available when adding products. Order controls how sizes are displayed.', example: '4XL' },
  colors: { title: 'Colours', singular: 'colour', type: 'COLOR', hint: 'Colour options for products, with a swatch.', hasColor: true, example: 'Forest Green' },
  fabrics: { title: 'Fabrics', singular: 'fabric', type: 'FABRIC', hint: 'Fabric shown on the product page.', example: 'Bamboo Cotton' },
  fits: { title: 'Fits', singular: 'fit', type: 'FIT', hint: 'Fit shown on the product page (e.g. Oversized, Regular).', example: 'Boxy' },
};
interface Row { id: string; name: string; value?: string | null; sortOrder: number; isActive: boolean; _count?: { products: number } }

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="grid gap-4 md:grid-cols-3">
      @for (k of kinds; track k) {
        <a [routerLink]="['/admin/masters', k]" class="card group transition hover:-translate-y-0.5">
          <div class="font-display text-2xl">{{ meta[k].title }}</div>
          <p class="mt-1 text-sm text-neutral-500">{{ meta[k].hint }}</p>
          <span class="mt-4 inline-block text-xs font-semibold uppercase tracking-[0.2em] group-hover:underline">Manage →</span>
        </a>
      }
    </div>`,
})
export class MastersIndex { readonly meta = MASTER_META; readonly kinds = Object.keys(MASTER_META) as MasterKind[]; }

/** Add, rename, reorder, switch on/off and delete one master list (or the categories). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    @if (!m()) { <p class="text-neutral-500">Unknown master.</p> }
    @else {
      @let meta = m()!;
      <div class="space-y-6">
        <div><p class="text-sm text-neutral-500">{{ meta.hint }}</p>@if (rows()) { <p class="mt-1 text-xs text-neutral-400">{{ rows()!.length }} total · {{ active() }} active</p> }</div>
        <form (ngSubmit)="create()" class="card flex flex-wrap items-end gap-3">
          <div class="min-w-[200px] flex-1"><label class="field-label" for="m-new">New {{ meta.singular }}</label>
            <input id="m-new" class="input" name="name" [placeholder]="'e.g. ' + meta.example" [(ngModel)]="form.name" required /></div>
          @if (meta.hasColor) {
            <div><span class="field-label">Swatch</span>
              <div class="flex items-center gap-2"><input type="color" name="swatch" aria-label="Swatch colour" class="h-[46px] w-14 cursor-pointer rounded border border-neutral-200" [(ngModel)]="form.value" />
                <input class="input w-28 font-mono" name="hex" aria-label="Hex value" [(ngModel)]="form.value" /></div></div>
          }
          <button class="btn-pill"><span class="btn-pill-icon spin"><dv-icon name="plus" /></span>Add {{ meta.singular }}</button>
        </form>
        <div class="card overflow-x-auto p-0">
          <div class="flex items-center justify-between gap-3 border-b px-5 py-4">
            <h3 class="font-semibold">{{ meta.title }}</h3>
            <div class="relative w-full max-w-[240px]"><dv-icon name="search" size="16" class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input class="input input-search py-2.5" aria-label="Search" placeholder="Search…" [ngModel]="q()" (ngModelChange)="q.set($event)" /></div>
          </div>
          <table class="w-full min-w-[560px]">
            <thead><tr><th class="th w-24 pl-5">Order</th>@if (meta.hasColor) { <th class="th">Swatch</th> }<th class="th">Name</th>@if (isCat()) { <th class="th">Products</th> }<th class="th">Status</th><th class="th pr-5 text-right">Actions</th></tr></thead>
            <tbody>
              @if (!shown()) { @for (i of [1, 2, 3, 4]; track i) { <tr><td colspan="6" class="td px-5"><div class="skeleton h-6"></div></td></tr> } }
              @else {
                @for (r of shown(); track r.id; let idx = $index, last = $last) {
                  @let e = edit()[r.id];
                  <tr class="transition" [class]="r.isActive ? '' : 'bg-neutral-50 text-neutral-400'">
                    <td class="td pl-5"><div class="flex items-center gap-1">
                      <button type="button" aria-label="Move up" [disabled]="idx === 0 || !!q()" (click)="move(r, -1)" class="h-6 w-6 rounded border text-xs disabled:opacity-20">↑</button>
                      <button type="button" aria-label="Move down" [disabled]="last || !!q()" (click)="move(r, 1)" class="h-6 w-6 rounded border text-xs disabled:opacity-20">↓</button>
                    </div></td>
                    @if (meta.hasColor) {
                      <td class="td">@if (e) { <input type="color" aria-label="Swatch" [value]="e.value ?? r.value ?? '#000000'" (input)="editField(r.id, 'value', $any($event.target).value)" class="h-8 w-10" /> }
                        @else { <span class="inline-block h-7 w-7 rounded-full border border-neutral-200 shadow-inner" [style.background]="r.value ?? '#fff'" [title]="r.value ?? ''"></span> }</td>
                    }
                    <td class="td">
                      @if (e) { <input class="input py-1.5" aria-label="Name" [value]="e.name ?? r.name" (input)="editField(r.id, 'name', $any($event.target).value)" (keydown.enter)="save(r.id)" /> }
                      @else { <span class="font-medium text-neutral-900">{{ r.name }}</span>@if (meta.hasColor) { <span class="ml-2 font-mono text-xs text-neutral-400">{{ r.value }}</span> } }
                    </td>
                    @if (isCat()) { <td class="td">{{ r._count?.products ?? 0 }}</td> }
                    <td class="td">
                      <button (click)="patch(r.id, { isActive: !r.isActive })" role="switch" [attr.aria-checked]="r.isActive" [attr.aria-label]="r.name + (r.isActive ? ' active' : ' inactive')" class="relative h-5 w-9 rounded-full transition" [class]="r.isActive ? 'bg-green-500' : 'bg-neutral-300'">
                        <span class="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all" [class]="r.isActive ? 'left-[18px]' : 'left-0.5'"></span>
                      </button>
                    </td>
                    <td class="td whitespace-nowrap pr-5 text-right text-xs">
                      @if (e) { <button (click)="save(r.id)" class="mr-3 font-semibold text-green-700">Save</button><button (click)="stopEdit(r.id)" class="text-neutral-500">Cancel</button> }
                      @else { <button (click)="startEdit(r.id)" class="mr-3 font-semibold hover:underline">Edit</button><button (click)="remove(r)" class="text-red-600 hover:underline">Delete</button> }
                    </td>
                  </tr>
                } @empty { <tr><td colspan="6" class="td px-5 py-10 text-center text-neutral-500">No {{ meta.title.toLowerCase() }} found.</td></tr> }
              }
            </tbody>
          </table>
        </div>
        <p class="text-xs text-neutral-400">Items in use by products can’t be deleted — deactivate them to hide them from forms and the store.</p>
      </div>
    }`,
})
export class MasterManager {
  readonly type = input.required<string>(); // route param
  private readonly toast = inject(ToastService);
  readonly m = computed(() => MASTER_META[this.type() as MasterKind] ?? null);
  readonly isCat = computed(() => this.type() === 'categories');
  readonly rows = signal<Row[] | null>(null);
  readonly q = signal('');
  readonly edit = signal<Record<string, Partial<Row>>>({});
  readonly shown = computed(() => this.rows()?.filter((r) => r.name.toLowerCase().includes(this.q().toLowerCase())) ?? null);
  readonly active = computed(() => this.rows()?.filter((r) => r.isActive).length ?? 0);
  form = { name: '', value: '#111111' };
  private base() { return this.isCat() ? '/manage/categories' : '/manage/masters'; }

  constructor() { effect(() => { if (this.m()) { this.rows.set(null); this.edit.set({}); this.q.set(''); this.load(); } }); }
  private load() {
    const url = this.isCat() ? '/manage/categories' : `/manage/masters?type=${this.m()!.type}`;
    return api<Row[]>(url).then((r) => this.rows.set(r)).catch((e: Error) => this.toast.show(e.message, 'err'));
  }
  async create() {
    const m = this.m()!;
    try {
      await api(this.base(), { method: 'POST', body: JSON.stringify(this.isCat() ? { name: this.form.name } : { type: m.type, name: this.form.name, ...(m.hasColor ? { value: this.form.value } : {}) }) });
      this.form = { name: '', value: '#111111' }; this.toast.show(`${m.singular[0].toUpperCase() + m.singular.slice(1)} added`); this.load();
    } catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  async patch(id: string, data: Partial<Row>) {
    try { await api(`${this.base()}/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); this.load(); return true; }
    catch (e) { this.toast.show((e as Error).message, 'err'); return false; }
  }
  startEdit(id: string) { this.edit.update((e) => ({ ...e, [id]: {} })); }
  stopEdit(id: string) { this.edit.update(({ [id]: _, ...rest }) => rest); }
  editField(id: string, k: 'name' | 'value', v: string) { this.edit.update((e) => ({ ...e, [id]: { ...e[id], [k]: v } })); }
  async save(id: string) {
    const d = this.edit()[id]; if (!d) return;
    if (await this.patch(id, { ...(d.name !== undefined && { name: d.name }), ...(d.value !== undefined && { value: d.value }) })) { this.stopEdit(id); this.toast.show('Saved'); }
  }
  async remove(r: Row) {
    if (!confirm(`Delete "${r.name}"? This cannot be undone.`)) return;
    try { await api(`${this.base()}/${r.id}`, { method: 'DELETE' }); this.toast.show('Deleted'); this.load(); } catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  async move(r: Row, dir: -1 | 1) {
    const rows = this.rows(); if (!rows) return;
    const i = rows.findIndex((x) => x.id === r.id), j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const other = rows[j];
    await Promise.all([
      api(`${this.base()}/${r.id}`, { method: 'PATCH', body: JSON.stringify({ sortOrder: other.sortOrder === r.sortOrder ? r.sortOrder + dir : other.sortOrder }) }),
      api(`${this.base()}/${other.id}`, { method: 'PATCH', body: JSON.stringify({ sortOrder: r.sortOrder }) }),
    ]).catch((e: Error) => this.toast.show(e.message, 'err'));
    this.load();
  }
}
