import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Address, api, imgUrl, inr, Order, PaymentMethod } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { AddressForm } from '../shared/address-form';
import { DemoPayment } from '../shared/demo-payment';
import { Icon } from '../shared/icon';
import { Modal } from '../shared/modal';

const FREE_SHIPPING_ABOVE = 999, SHIPPING_FEE = 79; // keep in step with the API's orders controller

type PendingOrder = Order & { payment?: { demo?: boolean; key: string; gatewayOrderId: string; amount: number; currency: string } };
type CartLine = { id: string; quantity: number; variant: { size: string; product: { name: string; price: number; mrp: number; imageUrl?: string | null; color: string } } };
type Method = 'UPI' | 'ONLINE' | 'COD';
declare global { interface Window { Razorpay?: any } }

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((ok) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => ok(true); s.onerror = () => ok(false);
    document.body.appendChild(s);
  });
}
export const oneLine = (a: Address) => [a.line1, a.line2, a.landmark && `near ${a.landmark}`, `${a.city}, ${a.state} – ${a.pincode}`].filter(Boolean).join(', ');

const METHODS: { id: Method; title: string; sub: string; logos: string[] }[] = [
  { id: 'UPI', title: 'UPI', sub: 'Google Pay, PhonePe, Paytm, BHIM or any UPI app', logos: ['GPay', 'PhonePe', 'Paytm'] },
  { id: 'ONLINE', title: 'Cards, net banking & wallets', sub: 'Visa, Mastercard, RuPay, Amex, all major banks and wallets', logos: ['VISA', 'MC', 'RuPay'] },
  { id: 'COD', title: 'Cash on delivery', sub: 'Pay in cash or UPI when your order arrives', logos: [] },
];

/** Address → payment → confirmation. Orders and payments go through the API's existing order endpoints. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AddressForm, DemoPayment, Icon, Modal],
  template: `
    @if (done(); as o) {
      <div class="mx-auto flex max-w-lg animate-fade-up flex-col items-center px-4 py-24 text-center">
        <span class="flex h-20 w-20 animate-pop items-center justify-center rounded-full bg-emerald-600 text-4xl font-bold text-white">✓</span>
        <p class="eyebrow mt-8">Order confirmed</p>
        <h1 class="mt-3 font-display text-4xl md:text-6xl">You're all <em>set.</em></h1>
        <p class="mt-4 text-neutral-600">Order <b>#{{ o.orderNo }}</b> · {{ inr(o.total) }} · {{ o.paymentMode === 'COD' ? 'Cash on delivery' : 'Paid online' }}</p>
        @if (addr(); as a) { <p class="mt-1 text-sm text-neutral-500">Delivering to {{ a.fullName }}, {{ a.city }} – {{ a.pincode }}</p> }
        <p class="mt-1 text-sm text-neutral-500">We'll dispatch within 24 hours. Delivery in 3–6 business days.</p>
        <div class="mt-8 flex flex-wrap justify-center gap-3">
          <a routerLink="/account" class="btn px-8 py-4">View my orders</a>
          <a routerLink="/shop" class="btn-outline px-8 py-4 hover:bg-neutral-900 hover:text-white">Keep shopping</a>
        </div>
      </div>
    } @else if (cart() && !cart()!.length) {
      <div class="mx-auto max-w-md px-4 py-24 text-center">
        <h1 class="font-display text-4xl">Your bag is empty</h1>
        <p class="mt-3 text-neutral-500">Add something you love, then come back to check out.</p>
        <a routerLink="/shop" class="btn mt-8">Shop now</a>
      </div>
    } @else {
      <div class="bg-neutral-50 pb-16">
        @if (demo() && pending(); as p) { <dv-demo-payment [amount]="p.total" [start]="demo()!" [pay]="completeDemo" (closed)="demo.set(null)" /> }
        <div class="border-b border-neutral-200 bg-white py-5">
          <ol class="flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] sm:gap-4">
            @for (s of ['Bag', 'Address', 'Payment']; track s; let i = $index) {
              <li class="flex items-center gap-2 sm:gap-4">
                <span class="flex items-center gap-2" [class]="i <= at() ? 'text-neutral-900' : 'text-neutral-400'">
                  <span class="flex h-6 w-6 items-center justify-center rounded-full text-[10px]" [class]="i < at() ? 'bg-emerald-600 text-white' : i === at() ? 'bg-neutral-900 text-white' : 'border border-neutral-300'">{{ i < at() ? '✓' : i + 1 }}</span>{{ s }}
                </span>
                @if (i < 2) { <span class="h-px w-6 sm:w-14" [class]="i < at() ? 'bg-emerald-600' : 'bg-neutral-300'"></span> }
              </li>
            }
          </ol>
        </div>

        <div class="mx-auto grid max-w-6xl gap-6 px-4 pt-8 lg:grid-cols-[1fr_380px]">
          <div class="min-w-0 space-y-6">
            <section class="rounded-2xl border border-neutral-200 bg-white p-5 md:p-6">
              <div class="flex items-center justify-between gap-3">
                <h2 class="flex items-center gap-3 text-lg font-semibold"><span class="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-900 text-xs text-white">1</span>Delivery address</h2>
                @if (addr()) { <button (click)="tempSel.set(selId()); picker.set('list')" class="rounded-full border border-neutral-900 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider transition hover:bg-neutral-900 hover:text-white">Change</button> }
              </div>
              @if (addresses() === null) { <p class="mt-4 text-sm text-neutral-500">Loading your addresses…</p> }
              @else if (addr(); as a) {
                <div class="mt-4 rounded-xl bg-neutral-50 p-4">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-semibold">{{ a.fullName }}</span>
                    <span class="rounded bg-neutral-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">{{ a.label }}</span>
                    @if (a.isDefault) { <span class="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Default</span> }
                  </div>
                  <p class="mt-1.5 break-words text-sm leading-relaxed text-neutral-600 [overflow-wrap:anywhere]">{{ oneLine(a) }}</p>
                  <p class="mt-1 text-sm text-neutral-600">Mobile: <b class="text-neutral-900">{{ a.phone }}</b></p>
                  <button (click)="picker.set('add')" class="mt-3 text-sm font-semibold text-neutral-900 underline-offset-4 hover:underline">+ Add a new address</button>
                </div>
              } @else {
                <div class="mt-4">
                  <p class="mb-4 text-sm text-neutral-500">Where should we deliver? We'll save this address to your account for next time.</p>
                  <dv-address-form [makeDefault]="true" (saved)="onAdded($event)" />
                </div>
              }
            </section>

            <section class="rounded-2xl border border-neutral-200 bg-white p-5 md:p-6" [class]="addr() ? '' : 'pointer-events-none opacity-50'">
              <h2 class="flex items-center gap-3 text-lg font-semibold"><span class="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-900 text-xs text-white">2</span>Payment method</h2>
              <div class="mt-4 space-y-3">
                @for (m of methods; track m.id) {
                  <label class="flex cursor-pointer gap-4 rounded-xl border-2 p-4 transition" [class]="method() === m.id ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 hover:border-neutral-400'">
                    <input type="radio" name="pay" class="mt-1 h-4 w-4 accent-neutral-900" [checked]="method() === m.id" (change)="method.set(m.id)" />
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-semibold">{{ m.title }}@if (m.id === 'UPI') { <span class="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">Fastest</span> }</span>
                        <span class="flex gap-1">@for (l of m.logos; track l) { <span class="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-neutral-600">{{ l }}</span> }</span>
                      </span>
                      <span class="mt-0.5 block text-xs text-neutral-500">{{ m.sub }}</span>
                      @if (m.id === 'UPI' && method() === 'UPI' && upis().length) { <span class="mt-2 block text-xs text-neutral-600">Your saved UPI ID: <b>{{ upis()[0].upiId }}</b> <a routerLink="/account/payments" class="ml-1 underline">Manage</a></span> }
                      @if (m.id === 'COD' && method() === 'COD') { <span class="mt-2 block text-xs text-amber-700">Please keep exact change ready, or pay by UPI to the delivery partner.</span> }
                    </span>
                  </label>
                }
              </div>
              <p class="mt-4 text-xs leading-relaxed text-neutral-500">If an online payment fails and the items are still in your bag 10 minutes later, our automated assistant may call your registered mobile number once, in Hinglish, to help you finish. <a routerLink="/account" class="underline">Turn off</a></p>
              <p class="mt-4 flex items-center gap-2 text-xs text-neutral-500"><dv-icon name="shield" size="16" />Online payments open in Razorpay's secure window. We never see or store your card details.</p>
            </section>
          </div>

          <aside class="lg:sticky lg:top-24 lg:self-start">
            <div class="rounded-2xl border border-neutral-200 bg-white p-5 md:p-6">
              <h2 class="text-lg font-semibold">Order summary <span class="text-sm font-normal text-neutral-500">({{ count() }} item{{ count() === 1 ? '' : 's' }})</span></h2>
              <ul class="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
                @if (cart() === null) { <li class="text-sm text-neutral-500">Loading…</li> }
                @for (c of items(); track c.id) {
                  <li class="flex gap-3">
                    <span class="h-16 w-14 shrink-0 overflow-hidden rounded-lg" [style.background]="c.variant.product.color">
                      @if (c.variant.product.imageUrl) { <img [src]="imgUrl(c.variant.product.imageUrl)" alt="" class="h-full w-full object-cover" /> }
                    </span>
                    <span class="min-w-0 flex-1 text-sm">
                      <span class="line-clamp-1 font-medium">{{ c.variant.product.name }}</span>
                      <span class="block text-xs text-neutral-500">Size {{ c.variant.size }} · Qty {{ c.quantity }}</span>
                      <span class="font-semibold">{{ inr(c.variant.product.price * c.quantity) }}</span>
                    </span>
                  </li>
                }
              </ul>
              <dl class="mt-5 space-y-2 border-t border-neutral-100 pt-4 text-sm">
                <div class="flex justify-between"><dt class="text-neutral-500">Price (MRP)</dt><dd>{{ inr(mrp()) }}</dd></div>
                @if (mrp() > subtotal()) { <div class="flex justify-between"><dt class="text-neutral-500">Discount</dt><dd class="text-emerald-700">−{{ inr(mrp() - subtotal()) }}</dd></div> }
                <div class="flex justify-between"><dt class="text-neutral-500">Delivery</dt><dd>@if (shipping()) { {{ inr(shipping()) }} } @else { <span class="text-emerald-700">FREE</span> }</dd></div>
                @if (shipping() > 0) { <p class="text-xs text-neutral-500">Add {{ inr(freeAbove - subtotal()) }} more for free delivery.</p> }
                <div class="flex justify-between border-t border-dashed border-neutral-200 pt-3 text-base font-bold"><dt>Total</dt><dd>{{ inr(total()) }}</dd></div>
              </dl>
              @if (saved() > 0) { <p class="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800">You save {{ inr(saved()) }} on this order</p> }
              @if (err()) { <p class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ err() }}</p> }
              <button (click)="placeOrder()" [disabled]="busy() || !addr() || !cart()" class="btn mt-5 w-full py-4">{{ busy() ? 'Please wait…' : method() === 'COD' ? 'Place order · ' + inr(total()) : 'Pay ' + inr(total()) }}</button>
              <div class="mt-4 grid grid-cols-3 gap-2 text-center text-[10px] font-medium uppercase tracking-wider text-neutral-500">
                <span class="flex flex-col items-center gap-1"><dv-icon name="lock" size="16" />Secure payment</span>
                <span class="flex flex-col items-center gap-1"><dv-icon name="return" size="16" />Easy returns</span>
                <span class="flex flex-col items-center gap-1"><dv-icon name="truck" size="16" />Fast delivery</span>
              </div>
            </div>
          </aside>
        </div>

        @if (picker()) {
          <dv-modal (closed)="picker.set(null)">
            <div class="mb-4 flex items-center justify-between">
              <h2 class="font-display text-2xl">{{ picker() === 'list' ? 'Select delivery address' : 'Add a new address' }}</h2>
              <button (click)="picker.set(null)" aria-label="Close"><dv-icon name="close" /></button>
            </div>
            @if (picker() === 'list') {
              <div class="space-y-3">
                @for (a of addresses(); track a.id) {
                  <label class="flex cursor-pointer gap-3 rounded-xl border-2 p-4 transition" [class]="tempSel() === a.id ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 hover:border-neutral-400'">
                    <input type="radio" name="addr" class="mt-1 h-4 w-4 accent-neutral-900" [checked]="tempSel() === a.id" (change)="tempSel.set(a.id)" />
                    <span class="min-w-0 text-sm">
                      <span class="font-semibold">{{ a.fullName }}</span> <span class="ml-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase">{{ a.label }}</span>
                      <span class="mt-1 block break-words text-neutral-600 [overflow-wrap:anywhere]">{{ oneLine(a) }}</span>
                      <span class="block text-neutral-600">Mobile: {{ a.phone }}</span>
                    </span>
                  </label>
                }
              </div>
              <button (click)="picker.set('add')" class="mt-4 w-full rounded-xl border-2 border-dashed border-neutral-300 py-3 text-sm font-semibold transition hover:border-neutral-900">+ Add a new address</button>
              <button (click)="deliverHere()" class="btn mt-4 w-full">Deliver here</button>
            } @else {
              <dv-address-form [cancellable]="true" (saved)="onAdded($event)" (cancel)="picker.set(addresses()?.length ? 'list' : null)" />
            }
          </dv-modal>
        }
      </div>
    }`,
})
export default class Checkout {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly inr = inr; readonly imgUrl = imgUrl; readonly oneLine = oneLine; readonly methods = METHODS; readonly freeAbove = FREE_SHIPPING_ABOVE;
  readonly cart = signal<CartLine[] | null>(null);
  readonly addresses = signal<Address[] | null>(null);
  readonly upis = signal<PaymentMethod[]>([]);
  readonly selId = signal('');
  readonly picker = signal<'list' | 'add' | null>(null);
  readonly tempSel = signal('');
  readonly method = signal<Method>('UPI');
  readonly err = signal('');
  readonly busy = signal(false);
  readonly done = signal<Order | null>(null);
  readonly pending = signal<PendingOrder | null>(null);
  readonly demo = signal<'upi' | 'card' | null>(null);

  readonly addr = computed(() => this.addresses()?.find((a) => a.id === this.selId()) ?? null);
  readonly items = computed(() => this.cart() ?? []);
  readonly mrp = computed(() => this.items().reduce((t, c) => t + Math.max(c.variant.product.mrp, c.variant.product.price) * c.quantity, 0));
  readonly subtotal = computed(() => this.items().reduce((t, c) => t + c.variant.product.price * c.quantity, 0));
  readonly shipping = computed(() => (this.subtotal() >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE));
  readonly total = computed(() => this.subtotal() + this.shipping());
  readonly count = computed(() => this.items().reduce((t, c) => t + c.quantity, 0));
  readonly saved = computed(() => this.mrp() - this.subtotal() + (this.shipping() ? 0 : SHIPPING_FEE));
  readonly at = computed(() => (this.addr() ? 2 : 1));

  constructor() {
    api<CartLine[]>('/cart').then((c) => this.cart.set(c)).catch(() => this.cart.set([]));
    api<Address[]>('/me/addresses').then((l) => { this.addresses.set(l); this.selId.set((l.find((a) => a.isDefault) ?? l[0])?.id ?? ''); }).catch(() => this.addresses.set([]));
    api<PaymentMethod[]>('/me/payment-methods').then((l) => {
      this.upis.set(l.filter((p) => p.type === 'UPI'));
      const d = l.find((p) => p.isDefault); if (d) this.method.set(d.type === 'UPI' ? 'UPI' : 'ONLINE');
    }).catch(() => {});
  }

  onAdded(a: Address) {
    this.addresses.update((l) => [a, ...(l ?? []).map((x) => (a.isDefault ? { ...x, isDefault: false } : x))]);
    this.dropPending(); this.selId.set(a.id); this.picker.set(null);
  }
  deliverHere() { if (this.tempSel() !== this.selId()) this.dropPending(); this.selId.set(this.tempSel()); this.picker.set(null); }

  // An unpaid online order is tied to its address: cancel it if the address changes.
  private dropPending() {
    const p = this.pending();
    if (p) api(`/orders/mine/${p.id}/cancel`, { method: 'PATCH' }).catch(() => {});
    this.pending.set(null);
  }

  private createOrder(paymentMode: 'COD' | 'PREPAID') {
    const a = this.addr()!;
    const body = { address: `${a.fullName}, ${[a.line1, a.line2, a.landmark && `near ${a.landmark}`, a.state].filter(Boolean).join(', ')}`, city: a.city, pincode: a.pincode, phone: a.phone, paymentMode };
    return api<PendingOrder>('/orders', { method: 'POST', body: JSON.stringify(body) });
  }

  private finished(o: Order) { this.done.set(o); this.pending.set(null); this.auth.refreshCart(); window.scrollTo(0, 0); }

  async placeOrder() {
    this.err.set('');
    const a = this.addr();
    if (!a) { this.err.set('Please add a delivery address first.'); return; }
    this.busy.set(true);
    try {
      if (this.method() === 'COD') {
        const p = this.pending();
        if (p) { await api(`/orders/mine/${p.id}/cancel`, { method: 'PATCH' }).catch(() => {}); this.pending.set(null); }
        this.finished(await this.createOrder('COD')); return;
      }
      let o = this.pending();
      if (!o) { o = await this.createOrder('PREPAID'); this.pending.set(o); }
      if (!o.payment) { this.err.set('Online payment is not available right now. Please choose Cash on delivery.'); return; }
      if (o.payment.demo) { this.demo.set(this.method() === 'UPI' ? 'upi' : 'card'); return; }
      if (!(await loadRazorpay())) { this.err.set('Could not load the payment window. Check your connection and try again.'); return; }
      const order = o, upi = this.method() === 'UPI', vpa = this.upis()[0]?.upiId;
      const rzp = new window.Razorpay({
        key: order.payment!.key, order_id: order.payment!.gatewayOrderId, amount: order.payment!.amount, currency: order.payment!.currency,
        name: 'DUNK VIBES', description: `Order #${order.orderNo}`, image: '/brand/mark-black.png',
        prefill: { contact: a.phone, name: a.fullName, ...(upi && vpa ? { vpa, method: 'upi' } : {}) },
        theme: { color: '#111111' },
        ...(upi && { config: { display: { blocks: { upi: { name: 'Pay via UPI', instruments: [{ method: 'upi' }] } }, sequence: ['block.upi'], preferences: { show_default_blocks: false } } } }),
        handler: async (r: unknown) => {
          try { this.finished(await api<Order>(`/orders/mine/${order.id}/verify-payment`, { method: 'POST', body: JSON.stringify(r) })); }
          catch (e) { this.err.set(`${(e as Error).message}. If money was deducted, contact us with order #${order.orderNo}.`); }
        },
        modal: { ondismiss: () => this.err.set('Payment was not completed. Your order is saved — choose a method and try again.') },
      });
      rzp.on('payment.failed', (r: { error?: { description?: string } }) => {
        this.err.set(r?.error?.description || 'Payment failed. Please try again.');
        api(`/orders/mine/${order.id}/payment-failed`, { method: 'POST' }).catch(() => {}); // lets the follow-up call know
      });
      rzp.open();
    } catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }

  readonly completeDemo = async () => {
    const paid = await api<Order>(`/orders/mine/${this.pending()!.id}/demo-pay`, { method: 'POST' });
    this.demo.set(null); this.finished(paid);
  };
}
