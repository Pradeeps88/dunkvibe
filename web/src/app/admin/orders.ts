import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { api, inr, Order } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { StatusBadge } from '../shared/status-badge';

const NEXT: Record<string, string[]> = { PLACED: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['SHIPPED', 'CANCELLED'], SHIPPED: ['DELIVERED'] };

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, StatusBadge],
  template: `
    <div class="card overflow-x-auto">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h2 class="text-lg font-bold">Orders</h2>
        <select class="input max-w-[180px]" aria-label="Filter by status" [value]="filter()" (change)="setFilter($any($event.target).value)">
          <option value="">All statuses</option>@for (s of statuses; track s) { <option [value]="s">{{ s }}</option> }
        </select>
      </div>
      <table class="w-full min-w-[760px]">
        <thead><tr><th class="th">Order</th><th class="th">Customer</th><th class="th">Items</th><th class="th">Total</th><th class="th">Status</th><th class="th">Action</th></tr></thead>
        <tbody>
          @for (o of orders(); track o.id) {
            <tr>
              <td class="td"><div class="font-semibold">#{{ o.orderNo }}</div><div class="text-xs text-neutral-500">{{ o.createdAt | date: 'medium' }}</div></td>
              <td class="td">{{ o.user?.name }}<div class="text-xs text-neutral-500">{{ o.city }} {{ o.pincode }} · {{ o.phone }}</div></td>
              <td class="td min-w-[220px] text-xs">@for (i of o.items; track i.id) { <div>{{ i.productName }} ({{ i.size }}) × {{ i.quantity }}</div> }</td>
              <td class="td font-semibold">{{ inr(o.total) }}<div class="text-xs font-normal">{{ o.paymentMode }}@if (o.paymentStatus) { · {{ o.paymentStatus }} }</div></td>
              <td class="td"><dv-status [s]="o.status" /></td>
              <td class="td space-x-1 whitespace-nowrap">@for (s of next(o.status); track s) { <button (click)="update(o.id, s)" class="rounded px-2 py-1 text-xs font-semibold" [class]="s === 'CANCELLED' ? 'bg-red-50 text-red-700' : 'bg-neutral-900 text-white'">{{ s }}</button> }</td>
            </tr>
          } @empty { <tr><td class="td text-neutral-500" colspan="6">{{ loaded() ? 'No orders.' : 'Loading…' }}</td></tr> }
        </tbody>
      </table>
    </div>`,
})
export default class AdminOrders {
  private readonly toast = inject(ToastService);
  readonly inr = inr;
  readonly statuses = ['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
  readonly orders = signal<Order[]>([]);
  readonly loaded = signal(false);
  readonly filter = signal('');
  next = (s: string) => NEXT[s] ?? [];
  constructor() { this.load(); }
  setFilter(v: string) { this.filter.set(v); this.load(); }
  private load() { api<Order[]>(`/orders${this.filter() ? `?status=${this.filter()}` : ''}`).then((o) => { this.orders.set(o); this.loaded.set(true); }).catch((e: Error) => this.toast.show(e.message, 'err')); }
  async update(id: string, status: string) {
    try { await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); this.toast.show(`Order marked ${status.toLowerCase()}`); this.load(); }
    catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
}
