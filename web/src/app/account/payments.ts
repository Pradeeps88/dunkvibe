import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { api, PaymentMethod } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';
import { Modal } from '../shared/modal';

const BRANDS = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'];
const SKIN: Record<string, string> = {
  Visa: 'from-[#1a1f71] via-[#2a3a9e] to-[#0e1240]', Mastercard: 'from-[#1c1c1c] via-[#3a2a1a] to-[#0a0a0a]',
  RuPay: 'from-[#0b5d4b] via-[#127a5f] to-[#06392e]', Amex: 'from-[#2e77bb] via-[#4a94d4] to-[#1b4f80]', Other: 'from-neutral-700 via-neutral-800 to-black',
};
const UPI_APPS: [RegExp, string][] = [[/@ok(axis|hdfcbank|icici|sbi)$/, 'Google Pay'], [/@ybl$|@ibl$|@axl$/, 'PhonePe'], [/@paytm$|@pt(yes|axis|hdfc|sbi)$/, 'Paytm'], [/@apl$|@yapl$/, 'Amazon Pay']];
const upiApp = (id = '') => UPI_APPS.find(([r]) => r.test(id.toLowerCase()))?.[1] ?? 'UPI';
const empty = (type: 'UPI' | 'CARD') => ({ type, upiId: '', cardBrand: 'Visa', cardLast4: '', cardExpiry: '', nameOnCard: '', isDefault: false });

/** A drawn card face: only the last 4 digits are ever known. */
@Component({
  selector: 'dv-card-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative aspect-[1.586] w-full overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-xl" [class]="skin()">
      <div class="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/10"></div>
      <div class="pointer-events-none absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-white/5"></div>
      <div class="relative flex h-full flex-col justify-between">
        <div class="flex items-start justify-between">
          <div class="h-8 w-11 rounded-md bg-gradient-to-br from-yellow-200 via-yellow-400 to-yellow-600 shadow-inner"><div class="m-1.5 h-5 rounded-sm border border-yellow-700/40"></div></div>
          @if (isDefault()) { <span class="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider backdrop-blur">★ Default</span> }
        </div>
        <div class="whitespace-nowrap font-mono text-base tracking-[0.12em] xl:text-lg">•••• •••• •••• {{ last4() || '••••' }}</div>
        <div class="flex items-end justify-between">
          <div class="min-w-0"><div class="text-[9px] uppercase tracking-widest opacity-60">Card holder</div><div class="truncate text-sm font-medium uppercase tracking-wide">{{ name() || 'Your name' }}</div></div>
          <div class="mx-3 shrink-0"><div class="text-[9px] uppercase tracking-widest opacity-60">Expires</div><div class="text-sm font-medium">{{ expiry() || 'MM/YY' }}</div></div>
          @switch (brand()) {
            @case ('Mastercard') { <span class="flex"><span class="h-7 w-7 rounded-full bg-[#eb001b]"></span><span class="-ml-3 h-7 w-7 rounded-full bg-[#f79e1b]/90"></span></span> }
            @case ('Visa') { <span class="text-2xl font-black italic tracking-tight">VISA</span> }
            @case ('RuPay') { <span class="text-xl font-black italic">Ru<span class="text-orange-400">Pay</span></span> }
            @case ('Amex') { <span class="border border-white/80 px-1.5 text-sm font-black tracking-widest">AMEX</span> }
            @default { <span class="text-sm font-semibold uppercase tracking-widest">Card</span> }
          }
        </div>
      </div>
    </div>`,
})
export class CardFace {
  readonly brand = input('Other'); readonly last4 = input<string | null | undefined>(''); readonly expiry = input<string | null | undefined>('');
  readonly name = input<string | null | undefined>(''); readonly isDefault = input(false);
  readonly skin = computed(() => SKIN[this.brand()] ?? SKIN['Other']);
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, NgTemplateOutlet, Icon, Modal, CardFace],
  template: `
    <h1 class="font-display text-3xl">Payment methods</h1>
    <p class="mt-1 text-sm text-neutral-500">Save your favourite ways to pay for a faster checkout.</p>
    <div class="mt-5 grid gap-3 sm:grid-cols-3">
      @for (t of perks; track t[1]) {
        <div class="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
          <span class="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100"><dv-icon [name]="t[0]" size="18" /></span>
          <div><div class="text-sm font-semibold">{{ t[1] }}</div><div class="text-xs text-neutral-500">{{ t[2] }}</div></div>
        </div>
      }
    </div>

    @if (list() === null) { <div class="mt-10 grid gap-5 sm:grid-cols-2"><div class="skeleton h-40"></div><div class="skeleton h-40"></div></div> }
    @else {
      <section class="mt-10">
        <div class="mb-4 flex items-baseline justify-between"><h2 class="text-lg font-semibold">UPI</h2><span class="text-xs text-neutral-500">{{ upis().length }} saved</span></div>
        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          @for (p of upis(); track p.id) {
            <div>
              <div class="relative flex min-h-[150px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-700 to-cyan-900 p-5 text-white shadow-xl">
                <div class="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10"></div>
                <div class="relative flex items-start justify-between">
                  <span class="rounded-lg bg-white px-2 py-1 text-xs font-black italic tracking-tight text-emerald-800">UPI<span class="text-orange-500">▶</span></span>
                  @if (p.isDefault) { <span class="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider backdrop-blur">★ Default</span> }
                </div>
                <div class="relative"><div class="text-[10px] uppercase tracking-widest opacity-70">{{ upiApp(p.upiId ?? '') }}</div><div class="truncate text-lg font-semibold">{{ p.upiId }}</div></div>
              </div>
              <ng-container *ngTemplateOutlet="actions; context: { $implicit: p }" />
            </div>
          }
          <button (click)="f.set(blank('UPI'))" class="group flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-neutral-300 p-5 text-center transition hover:border-neutral-900 hover:bg-neutral-50">
            <span class="flex h-11 w-11 items-center justify-center rounded-full bg-neutral-900 text-white transition group-hover:scale-110"><dv-icon name="plus" /></span>
            <span class="font-semibold">Add UPI ID</span><span class="text-xs text-neutral-500">Google Pay, PhonePe, Paytm & more</span>
          </button>
        </div>
      </section>

      <section class="mt-10">
        <div class="mb-4 flex items-baseline justify-between"><h2 class="text-lg font-semibold">Saved cards</h2><span class="text-xs text-neutral-500">{{ cards().length }} saved</span></div>
        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          @for (p of cards(); track p.id) {
            <div>
              <dv-card-face [brand]="p.cardBrand ?? 'Other'" [last4]="p.cardLast4" [expiry]="p.cardExpiry" [name]="p.nameOnCard" [isDefault]="p.isDefault" />
              <ng-container *ngTemplateOutlet="actions; context: { $implicit: p }" />
            </div>
          }
          <button (click)="f.set(blank('CARD'))" class="group flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-neutral-300 p-5 text-center transition hover:border-neutral-900 hover:bg-neutral-50">
            <span class="flex h-11 w-11 items-center justify-center rounded-full bg-neutral-900 text-white transition group-hover:scale-110"><dv-icon name="plus" /></span>
            <span class="font-semibold">Add debit / credit card</span><span class="text-xs text-neutral-500">Visa, Mastercard, RuPay, Amex</span>
          </button>
        </div>
      </section>

      <section class="mt-10">
        <h2 class="mb-4 text-lg font-semibold">Other ways to pay at checkout</h2>
        <div class="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          @for (o of others; track o[0]) {
            <div class="flex items-center gap-4 p-4">
              <div class="flex-1"><div class="text-sm font-semibold">{{ o[0] }}</div><div class="text-xs text-neutral-500">{{ o[1] }}</div></div>
              <span class="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Available</span>
            </div>
          }
        </div>
      </section>
    }
    <p class="mt-8 flex items-center gap-2 text-xs text-neutral-500"><dv-icon name="shield" size="16" />We never store your full card number or CVV. Payments are processed securely by Razorpay.</p>

    <ng-template #actions let-p>
      <div class="mt-3 flex items-center justify-between px-1 text-sm">
        @if (p.isDefault) { <span class="flex items-center gap-1.5 font-medium text-emerald-700"><span class="h-2 w-2 rounded-full bg-emerald-500"></span>Used first at checkout</span> }
        @else { <button class="font-medium underline-offset-4 hover:underline" (click)="act('/me/payment-methods/' + p.id + '/default', 'POST', 'Default payment method updated')">Make default</button> }
        <button class="text-neutral-500 transition hover:text-red-600" (click)="remove(p.id)">Remove</button>
      </div>
    </ng-template>

    @if (f(); as m) {
      <dv-modal (closed)="f.set(null)">
        <form (ngSubmit)="save()" class="space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-2xl">{{ m.type === 'UPI' ? 'Add UPI ID' : 'Add a card' }}</h2>
            <button type="button" (click)="f.set(null)" aria-label="Close"><dv-icon name="close" /></button>
          </div>
          <div class="grid grid-cols-2 gap-1 rounded-full bg-neutral-100 p-1">
            @for (t of types; track t[0]) { <button type="button" (click)="m.type = t[0]" class="rounded-full py-2 text-sm font-medium transition" [class]="m.type === t[0] ? 'bg-white shadow' : 'text-neutral-500'">{{ t[1] }}</button> }
          </div>
          @if (m.type === 'UPI') {
            <input class="input" name="upi" placeholder="yourname@okaxis" [(ngModel)]="m.upiId" required pattern="[\\w.\\-]{2,}@[a-zA-Z]{2,}" title="UPI ID like name@bank" />
            <p class="text-xs text-neutral-500">Find your UPI ID in your Google Pay, PhonePe or Paytm app under your profile.@if (m.upiId.includes('@')) { Detected: <b>{{ upiApp(m.upiId) }}</b> }</p>
          } @else {
            <dv-card-face [brand]="m.cardBrand" [last4]="m.cardLast4" [expiry]="m.cardExpiry" [name]="m.nameOnCard" />
            <div class="flex flex-wrap gap-2">@for (b of brands; track b) { <button type="button" (click)="m.cardBrand = b" class="chip" [class.chip-active]="m.cardBrand === b">{{ b }}</button> }</div>
            <div class="grid grid-cols-2 gap-3">
              <input class="input" name="last4" placeholder="Last 4 digits" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required [ngModel]="m.cardLast4" (ngModelChange)="m.cardLast4 = digits($event)" />
              <input class="input" name="exp" placeholder="Expiry MM/YY" inputmode="numeric" pattern="(0[1-9]|1[0-2])/[0-9]{2}" required [ngModel]="m.cardExpiry" (ngModelChange)="m.cardExpiry = expiry($event)" />
            </div>
            <input class="input" name="holder" placeholder="Name on card (optional)" [(ngModel)]="m.nameOnCard" />
            <p class="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Enter only the last 4 digits. DUNK VIBES will never ask for your full card number, CVV or OTP.</p>
          }
          <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="def" [(ngModel)]="m.isDefault" /> Use this first at checkout</label>
          <button class="btn-pill w-full" [disabled]="busy()"><span class="btn-pill-icon"><dv-icon name="check" /></span>{{ busy() ? 'Saving…' : 'Save securely' }}</button>
        </form>
      </dv-modal>
    }`,
})
export default class AccountPayments {
  private readonly toast = inject(ToastService);
  readonly list = signal<PaymentMethod[] | null>(null);
  readonly f = signal<ReturnType<typeof empty> | null>(null);
  readonly busy = signal(false);
  readonly upis = computed(() => this.list()?.filter((p) => p.type === 'UPI') ?? []);
  readonly cards = computed(() => this.list()?.filter((p) => p.type === 'CARD') ?? []);
  readonly brands = BRANDS; readonly upiApp = upiApp; readonly blank = empty;
  readonly types: ['UPI' | 'CARD', string][] = [['UPI', 'UPI ID'], ['CARD', 'Debit / Credit card']];
  readonly perks = [['lock', '100% secure', 'Encrypted by Razorpay'], ['arrow', 'Faster checkout', 'Pick a saved method'], ['shield', 'No card data stored', 'Only last 4 digits']];
  readonly others = [['Cash on delivery', 'Pay in cash or UPI when your order arrives'], ['Net banking', 'All major Indian banks supported'], ['Wallets', 'Paytm, PhonePe, Amazon Pay, Mobikwik'], ['EMI & Pay later', 'On eligible cards and apps, chosen at payment']];
  digits = (v: string) => v.replace(/\D/g, '');
  expiry = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 4); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };

  constructor() { this.load(); }
  private load() { api<PaymentMethod[]>('/me/payment-methods').then((l) => this.list.set(l)).catch((e: Error) => { this.list.set([]); this.toast.show(e.message, 'err'); }); }

  async save() {
    const f = this.f(); if (!f) return;
    this.busy.set(true);
    const body = f.type === 'UPI' ? { type: 'UPI', upiId: f.upiId.trim(), isDefault: f.isDefault }
      : { type: 'CARD', cardBrand: f.cardBrand, cardLast4: f.cardLast4, cardExpiry: f.cardExpiry, nameOnCard: f.nameOnCard || undefined, isDefault: f.isDefault };
    try { await api('/me/payment-methods', { method: 'POST', body: JSON.stringify(body) }); this.toast.show('Payment method saved'); this.f.set(null); this.load(); }
    catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(false); }
  }
  async act(path: string, method: string, msg: string) {
    try { await api(path, { method }); this.toast.show(msg); this.load(); } catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  remove(id: string) { if (confirm('Remove this payment method?')) this.act(`/me/payment-methods/${id}`, 'DELETE', 'Payment method removed'); }
}
