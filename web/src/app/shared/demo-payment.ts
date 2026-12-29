import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { inr } from '@/lib/api';
import { lockScroll } from '../core/scroll-lock';

type Tab = 'upi' | 'card' | 'netbanking';

/**
 * Simulated payment window, used only while the API runs in PAYMENT_DEMO mode (no Razorpay keys).
 * The order is real; the payment is not. Nothing typed here is sent anywhere.
 */
@Component({
  selector: 'dv-demo-payment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <div class="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Test payment" class="m-auto w-full max-w-[400px] animate-fade-up overflow-hidden rounded-xl bg-white text-neutral-900 shadow-2xl">
        <div class="flex items-center justify-between bg-[#111] px-5 py-4 text-white">
          <div class="flex items-center gap-3"><img src="/brand/mark-white.png" alt="" class="h-8 w-8 object-contain" /><div><div class="text-sm font-semibold">DUNK VIBES</div><div class="text-[11px] text-neutral-400">Secure checkout</div></div></div>
          <div class="text-right"><div class="text-lg font-bold text-[#e8cd8a]">{{ inr(amount()) }}</div><button (click)="closed.emit()" class="text-[11px] text-neutral-400 hover:text-white">✕ Close</button></div>
        </div>
        <div class="bg-amber-100 px-5 py-2 text-center text-[11px] font-semibold text-amber-900">TEST MODE · no money will be charged and nothing you enter is sent</div>
        @switch (step()) {
          @case ('form') {
            <form (ngSubmit)="submit()" class="p-5">
              <div class="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-neutral-100 p-1 text-xs font-semibold">
                @for (t of tabs; track t[0]) { <button type="button" (click)="tab.set(t[0])" class="rounded-md py-2 transition" [class]="tab() === t[0] ? 'bg-white shadow' : 'text-neutral-500'">{{ t[1] }}</button> }
              </div>
              @if (tab() === 'upi') {
                <div class="space-y-3">
                  <div class="grid grid-cols-4 gap-2 text-center text-[11px] font-semibold">
                    @for (a of ['GPay', 'PhonePe', 'Paytm', 'BHIM']; track a) { <button type="button" (click)="upi = 'yourname@' + a.toLowerCase()" class="rounded-md border border-neutral-200 py-3 transition hover:border-[#111]">{{ a }}</button> }
                  </div>
                  <label class="block text-xs font-semibold text-neutral-500" for="demo-upi">Or enter UPI ID</label>
                  <input id="demo-upi" name="upi" [class]="field" placeholder="example@upi" [(ngModel)]="upi" pattern="[\\w.\\-]{2,}@[a-zA-Z]{2,}" title="Enter a UPI ID like name@bank" required />
                </div>
              } @else if (tab() === 'card') {
                <div class="space-y-3">
                  <input name="num" [class]="field" placeholder="Card number" inputmode="numeric" maxlength="19" [ngModel]="card.number" (ngModelChange)="card.number = cardNo($event)" required />
                  <div class="grid grid-cols-2 gap-3">
                    <input name="exp" [class]="field" placeholder="MM / YY" maxlength="5" [ngModel]="card.expiry" (ngModelChange)="card.expiry = expiry($event)" required />
                    <input name="cvv" [class]="field" placeholder="CVV" type="password" inputmode="numeric" maxlength="4" [(ngModel)]="card.cvv" required />
                  </div>
                  <input name="holder" [class]="field" placeholder="Name on card" [(ngModel)]="card.name" required />
                </div>
              } @else {
                <div class="grid grid-cols-2 gap-2 text-sm">
                  @for (b of ['SBI', 'HDFC', 'ICICI', 'Axis', 'Kotak', 'Other banks']; track b) {
                    <label class="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 transition" [class]="bank === b ? 'border-[#111] bg-neutral-50' : 'border-neutral-200'">
                      <input type="radio" name="bank" [value]="b" [(ngModel)]="bank" required /> {{ b }}
                    </label>
                  }
                </div>
              }
              <button class="mt-5 w-full rounded-full bg-[#111] py-3.5 text-sm font-bold text-white transition hover:bg-[#c8a15a] hover:text-[#111]">Pay {{ inr(amount()) }}</button>
              <p class="mt-3 text-center text-[11px] text-neutral-400">Test payment · nothing is charged</p>
            </form>
          }
          @case ('processing') {
            <div class="flex flex-col items-center gap-4 p-12"><div class="h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-[#c8a15a]"></div><p class="text-sm font-semibold">Processing payment…</p></div>
          }
          @default {
            <div class="p-8 text-center">
              <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-2xl text-red-600">!</div>
              <h3 class="mt-4 font-semibold">Payment failed</h3><p class="mt-2 text-sm text-neutral-500">{{ error() }}</p>
              <button (click)="step.set('form')" class="mt-6 w-full rounded-full bg-[#111] py-3 text-sm font-bold text-white">Try again</button>
            </div>
          }
        }
      </div>
    </div>`,
})
export class DemoPayment implements OnInit, OnDestroy {
  readonly amount = input.required<number>();
  readonly start = input<Tab>('upi');
  readonly pay = input.required<() => Promise<void>>();
  readonly closed = output<void>();
  readonly tab = signal<Tab>('upi');
  readonly step = signal<'form' | 'processing' | 'result'>('form');
  readonly error = signal('');
  readonly tabs: [Tab, string][] = [['upi', 'UPI'], ['card', 'Card'], ['netbanking', 'Netbanking']];
  readonly field = 'w-full rounded-md border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-[#111]';
  readonly inr = inr;
  upi = ''; bank = ''; card = { number: '', expiry: '', cvv: '', name: '' };
  private readonly unlock = lockScroll();

  cardNo = (v: string) => v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
  expiry = (v: string) => v.replace(/\D/g, '').slice(0, 4).replace(/^(\d{2})(\d)/, '$1/$2');
  ngOnInit() { this.tab.set(this.start()); }
  ngOnDestroy() { this.unlock(); }
  submit() {
    this.step.set('processing'); this.error.set('');
    setTimeout(() => this.pay()().catch((e: Error) => { this.error.set(e.message); this.step.set('result'); }), 1500);
  }
}
