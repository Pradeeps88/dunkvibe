import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { api, imgUrl, inr, Order, Product } from '@/lib/api';
import { StatusBadge } from '../shared/status-badge';

type Stats = { revenue: number; orders: number; customers: number; products: number; lowStock: number; byStatus: Record<string, number> };
const STATUSES = ['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, StatusBadge],
  template: `
    @if (!s()) { <div class="grid grid-cols-2 gap-4 md:grid-cols-5">@for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton h-24"></div> }</div> }
    @else {
      <div class="space-y-6">
        <div class="grid grid-cols-2 gap-4 md:grid-cols-5">
          @for (t of tiles(); track t[0]; let i = $index) { <div class="card animate-fade-up" [style.animation-delay.ms]="i * 60"><div class="text-[10px] uppercase tracking-[0.2em] text-neutral-500">{{ t[0] }}</div><div class="mt-2 font-display text-3xl">{{ t[1] }}</div></div> }
        </div>
        <div class="grid gap-6 lg:grid-cols-3">
          <div class="card lg:col-span-2">
            <h3 class="mb-4 font-semibold">Recent orders</h3>
            @if (!orders().length) { <p class="text-sm text-neutral-500">No orders yet.</p> }
            <div class="divide-y">
              @for (o of orders(); track o.id) {
                <div class="flex items-center justify-between gap-3 py-3 text-sm">
                  <div class="min-w-0"><div class="truncate font-semibold">#{{ o.orderNo }}</div><div class="truncate text-xs text-neutral-500">{{ o.user?.name }} · {{ o.createdAt | date: 'mediumDate' }}</div></div>
                  <div class="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3"><span class="font-semibold">{{ inr(o.total) }}</span><dv-status [s]="o.status" /></div>
                </div>
              }
            </div>
          </div>
          <div class="card">
            <h3 class="mb-4 font-semibold">Orders by status</h3>
            <div class="space-y-3">
              @for (k of statuses; track k) {
                @let n = s()!.byStatus[k] ?? 0;
                <div><div class="flex justify-between text-xs"><span>{{ k }}</span><span class="font-semibold">{{ n }}</span></div>
                  <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div class="h-full bg-neutral-900 transition-all duration-700" [style.width.%]="s()!.orders ? (n / s()!.orders) * 100 : 0"></div></div></div>
              }
            </div>
          </div>
        </div>
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="card">
            <h3 class="mb-4 font-semibold">Low stock</h3>
            @if (!low().length) { <p class="text-sm text-neutral-500">All sizes well stocked.</p> }
            @for (l of low(); track l.v.id) {
              <div class="flex items-center gap-3 border-t py-2 text-sm first:border-0">
                @if (l.p.imageUrl) { <img [src]="imgUrl(l.p.imageUrl)" alt="" class="h-12 w-9 rounded object-cover" /> } @else { <div class="h-12 w-9 rounded bg-neutral-100"></div> }
                <div class="flex-1">{{ l.p.name }} <span class="text-neutral-500">· {{ l.v.size }}</span></div>
                <span class="font-semibold text-red-600">{{ l.v.stock }} left</span>
              </div>
            }
          </div>
          <div class="card">
            <h3 class="mb-4 font-semibold">Catalogue</h3>
            @if (noPhoto() > 0) { <p class="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{{ noPhoto() }} active product(s) have no photo — add one under Products.</p> }
            <div class="grid grid-cols-5 gap-2">@for (p of withPhoto(); track p.id) { <img [src]="imgUrl(p.imageUrl)" [alt]="p.name" [title]="p.name" class="aspect-[3/4] w-full rounded object-cover" /> }</div>
          </div>
        </div>
      </div>
    }`,
})
export default class AdminDashboard {
  readonly inr = inr; readonly imgUrl = imgUrl; readonly statuses = STATUSES;
  readonly s = signal<Stats | null>(null);
  readonly orders = signal<Order[]>([]);
  readonly products = signal<Product[]>([]);
  readonly tiles = computed(() => { const s = this.s()!; return [['Revenue', inr(s.revenue)], ['Orders', s.orders], ['Customers', s.customers], ['Active products', s.products], ['Low-stock sizes', s.lowStock]]; });
  readonly low = computed(() => this.products().flatMap((p) => p.variants.filter((v) => v.stock <= 5).map((v) => ({ p, v }))).slice(0, 6));
  readonly noPhoto = computed(() => this.products().filter((p) => p.isActive && !p.imageUrl).length);
  readonly withPhoto = computed(() => this.products().filter((p) => p.imageUrl).slice(0, 10));
  constructor() {
    api<Stats>('/admin/stats').then((s) => this.s.set(s)).catch(() => {});
    api<Order[]>('/orders').then((o) => this.orders.set(o.slice(0, 6))).catch(() => {});
    api<Product[]>('/manage/products').then((p) => this.products.set(p)).catch(() => {});
  }
}
