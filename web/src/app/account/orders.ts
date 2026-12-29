import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { api, inr, Order } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { ProductImage } from '../shared/product-image';
import { StatusBadge } from '../shared/status-badge';

type Consent = { enabled: boolean; phone: string | null; paymentCalls: boolean; accountPhone: string | null };

/** The shopper's orders (cancel while not yet shipped) and their follow-up call preferences. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ProductImage, StatusBadge],
  template: `
    <h1 class="font-display text-3xl">My orders</h1>
    <p class="mt-1 text-sm text-neutral-500">Track, cancel or review everything you've ordered.</p>
    @if (orders() === null) { <div class="mt-4 space-y-4"><div class="skeleton h-32"></div><div class="skeleton h-32"></div></div> }
    @else if (!orders()!.length) {
      <div class="card mt-4 flex flex-col items-center py-12 text-center">
        <p class="font-medium">No orders yet</p><p class="text-sm text-neutral-500">When you place an order it shows up here.</p>
        <a routerLink="/shop" class="btn mt-6">Start shopping</a>
      </div>
    }
    <div class="mt-4 space-y-4">
      @for (o of orders(); track o.id) {
        <div class="card">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div><span class="font-semibold">#{{ o.orderNo }}</span> <span class="text-sm text-neutral-500">{{ o.createdAt | date: 'medium' }}</span></div>
            <dv-status [s]="o.status" />
          </div>
          <ul class="mt-4 space-y-3">
            @for (i of o.items; track i.id) {
              <li class="flex items-center gap-3">
                <div class="w-14 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/5"><dv-product-image [p]="$any(i.variant?.product ?? { name: i.productName, color: '#cccccc', imageUrl: null })" /></div>
                <div class="min-w-0 flex-1 text-sm">
                  @if (i.variant) { <a [routerLink]="['/product', i.variant.product.slug]" class="line-clamp-1 font-medium hover:text-brand-accent">{{ i.productName }}</a> }
                  @else { <div class="line-clamp-1 font-medium">{{ i.productName }}</div> }
                  <div class="text-neutral-500">Size {{ i.size }} · Qty {{ i.quantity }}</div>
                </div>
                <div class="text-sm font-semibold">{{ inr(i.price * i.quantity) }}</div>
              </li>
            }
          </ul>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span class="font-bold">Total {{ inr(o.total) }} · {{ o.paymentMode === 'COD' ? 'Cash on delivery' : 'Prepaid' }}</span>
            @if (o.status === 'PLACED' || o.status === 'CONFIRMED') { <button (click)="cancel(o.id)" class="text-sm text-red-600 underline">Cancel order</button> }
          </div>
        </div>
      }
    </div>

    <section class="card mt-8 space-y-3">
      <h2 class="font-semibold">AI follow-up calls</h2>
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-50 p-4">
        <div class="min-w-0 text-sm">
          <div class="font-medium">Payment help calls</div>
          <p class="text-neutral-600">If an online payment fails and the items are still in your bag after 10 minutes, our assistant calls @if (consent()?.accountPhone) { <b>{{ consent()!.accountPhone }}</b> } @else { your registered mobile number } once, in Hinglish.</p>
        </div>
        @if (consent(); as c) { <button [class]="c.paymentCalls ? 'btn-outline hover:bg-neutral-900 hover:text-white' : 'btn'" [disabled]="busy()" (click)="paymentCalls(!c.paymentCalls)">{{ c.paymentCalls ? 'Turn off' : 'Turn on' }}</button> }
      </div>
      <div class="pt-2 text-sm font-medium">Cart reminder calls (optional)</div>
      <p class="text-sm text-neutral-600">One Hindi/Hinglish call if items sit in your bag for a day. Off unless you opt in.</p>
      @if (consent()?.enabled) {
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-sm">Enabled for {{ consent()!.phone }}</span>
          <button class="btn" [disabled]="busy()" (click)="reminders(false)">{{ busy() ? 'Saving…' : 'Turn off future calls' }}</button>
        </div>
      } @else {
        <div class="flex flex-wrap gap-3">
          <input class="input min-w-48 flex-1" name="phone" inputmode="tel" placeholder="Indian mobile number" [(ngModel)]="phone" />
          <button class="btn" [disabled]="busy()" (click)="reminders(true)">{{ busy() ? 'Saving…' : 'Opt in' }}</button>
        </div>
      }
      @if (err()) { <p class="text-sm text-red-600" role="alert">{{ err() }}</p> }
    </section>`,
})
export default class AccountOrders {
  private readonly toast = inject(ToastService);
  readonly inr = inr;
  readonly orders = signal<Order[] | null>(null);
  readonly consent = signal<Consent | null>(null);
  readonly busy = signal(false);
  readonly err = signal('');
  phone = '';

  constructor() {
    this.load();
    api<Consent>('/recovery/consent').then((c) => { this.consent.set(c); this.phone = c.phone ?? ''; }).catch((e: Error) => this.err.set(e.message));
  }
  private load() { api<Order[]>('/orders/mine').then((o) => this.orders.set(o)).catch((e: Error) => { this.orders.set([]); this.toast.show(e.message, 'err'); }); }

  async cancel(id: string) {
    if (!confirm('Cancel this order?')) return;
    try { await api(`/orders/mine/${id}/cancel`, { method: 'PATCH' }); this.toast.show('Order cancelled'); this.load(); }
    catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  async paymentCalls(enabled: boolean) {
    this.err.set(''); this.busy.set(true);
    try { await api('/recovery/payment-calls', { method: 'POST', body: JSON.stringify({ enabled }) }); this.consent.update((c) => c && { ...c, paymentCalls: enabled }); }
    catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }
  async reminders(enabled: boolean) {
    this.err.set(''); this.busy.set(true);
    try {
      const phone = this.phone.trim().replace(/[\s()-]/g, '');
      await api('/recovery/consent', { method: 'POST', body: JSON.stringify({ enabled, ...(enabled ? { phone } : {}) }) });
      if (!enabled) this.phone = '';
      this.consent.update((c) => c && { ...c, enabled, phone: enabled ? phone : null });
    } catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }
}
