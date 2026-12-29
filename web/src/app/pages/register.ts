import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { api } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { Icon } from '../shared/icon';
import { OtpInput, STRENGTH_COLOURS, strength } from '../shared/otp-input';

/** Sign-up in two steps: details, then the 6-digit code emailed to the address. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, OtpInput],
  template: `
    <div class="mx-auto max-w-md px-4 py-14">
      <ol class="mb-8 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.2em]">
        @for (t of ['Your details', 'Verify email']; track t; let i = $index) {
          <li class="flex flex-1 items-center gap-3">
            <span class="flex h-7 w-7 items-center justify-center rounded-full border text-xs transition" [class]="step() > i ? 'border-black bg-black text-white' : 'border-neutral-300 text-neutral-400'">{{ step() > i + 1 ? '✓' : i + 1 }}</span>
            <span [class.text-neutral-400]="step() <= i">{{ t }}</span>
            @if (i === 0) { <span class="h-px flex-1 transition-colors" [class]="step() === 2 ? 'bg-black' : 'bg-neutral-200'"></span> }
          </li>
        }
      </ol>

      @if (step() === 1) {
        <form (ngSubmit)="details()" class="animate-fade-up space-y-4">
          <h1 class="font-display text-4xl">Create account</h1>
          <p class="text-neutral-500">Join the club and get 10% off your first order.</p>
          <input class="input" name="name" placeholder="Full name" autocomplete="name" [(ngModel)]="f.name" required />
          <input class="input" name="email" type="email" placeholder="Email" autocomplete="email" [(ngModel)]="f.email" required />
          <div class="flex">
            <span class="flex items-center rounded-l-xl border border-r-0 border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-600">+91</span>
            <input class="input rounded-l-none" name="phone" inputmode="numeric" autocomplete="tel-national" placeholder="10-digit mobile number" maxlength="10" [ngModel]="f.phone" (ngModelChange)="f.phone = digits($event)" required />
          </div>
          <div>
            <div class="relative">
              <input class="input pr-12" name="password" [type]="show() ? 'text' : 'password'" autocomplete="new-password" placeholder="Password (8+ chars, letters & numbers)" [(ngModel)]="f.password" (ngModelChange)="pw.set($event)" required />
              <button type="button" (click)="show.set(!show())" class="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-neutral-400 hover:text-neutral-900" [attr.aria-label]="show() ? 'Hide password' : 'Show password'"><dv-icon [name]="show() ? 'eyeoff' : 'eye'" size="18" /></button>
            </div>
            <div class="mt-2 flex gap-1">@for (i of [0, 1, 2, 3]; track i) { <div class="h-1 flex-1 rounded-full transition-colors duration-300" [class]="i < score() ? colours[score() - 1] : 'bg-neutral-200'"></div> }</div>
          </div>
          @if (err()) { <p class="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ err() }}</p> }
          <button class="btn w-full py-4" [disabled]="busy()">{{ busy() ? 'Sending code…' : 'Continue — email me a code' }}</button>
          <p class="text-center text-sm">Already have an account? <a routerLink="/login" [queryParams]="next ? { next } : {}" class="font-semibold text-brand-accent hover:underline">Login</a></p>
        </form>
      } @else {
        <form (ngSubmit)="verify()" class="animate-fade-up space-y-6">
          <div>
            <h1 class="font-display text-4xl">Verify your email</h1>
            <p class="mt-2 text-neutral-500">Enter the 6-digit code we emailed to <b class="text-neutral-900">{{ f.email }}</b>. Check your spam folder if you don’t see it.
              <button type="button" (click)="step.set(1); err.set('')" class="ml-2 text-sm text-brand-accent underline">Change</button></p>
          </div>
          <dv-otp-input [(value)]="otp" [autofocus]="true" />
          @if (devOtp()) {
            <p class="rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800"><b>Development mode:</b> no email is sent. Your code is
              <button type="button" class="font-mono text-sm font-bold underline" (click)="otp.set(devOtp().split(''))">{{ devOtp() }}</button> (click to fill).</p>
          }
          @if (err()) { <p class="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ err() }}</p> }
          <button class="btn w-full py-4" [disabled]="busy() || code().length !== 6">{{ busy() ? 'Verifying…' : 'Verify & create account' }}</button>
          <p class="text-center text-sm text-neutral-500">Didn’t get it?
            @if (resendIn() > 0) { Resend in <b class="tabular-nums text-neutral-900">0:{{ pad(resendIn()) }}</b> }
            @else { <button type="button" (click)="sendOtp()" [disabled]="busy()" class="font-semibold text-brand-accent underline">Resend code</button> }
          </p>
        </form>
      }
    </div>`,
})
export default class Register implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly next = ((n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : ''))(inject(ActivatedRoute).snapshot.queryParamMap.get('next'));
  readonly step = signal<1 | 2>(1);
  readonly show = signal(false);
  readonly err = signal('');
  readonly busy = signal(false);
  readonly resendIn = signal(0);
  readonly devOtp = signal('');
  readonly otp = signal<string[]>(Array(6).fill(''));
  readonly code = computed(() => this.otp().join(''));
  readonly pw = signal('');
  readonly score = computed(() => strength(this.pw()));
  readonly colours = STRENGTH_COLOURS;
  f = { name: '', email: '', phone: '', password: '' };
  private timer?: ReturnType<typeof setInterval>;

  digits = (v: string) => v.replace(/\D/g, '');
  pad = (n: number) => String(n).padStart(2, '0');

  details() {
    if (!/^[6-9]\d{9}$/.test(this.f.phone)) return this.err.set('Enter a valid 10-digit mobile number');
    if (this.score() < 3) return this.err.set('Password must be 8+ characters with letters and numbers');
    this.sendOtp();
  }

  async sendOtp() {
    this.err.set(''); this.busy.set(true);
    try {
      const r = await api<{ resendIn: number; devOtp?: string }>('/auth/otp/send', { method: 'POST', body: JSON.stringify({ email: this.f.email }) });
      this.countdown(r.resendIn); this.devOtp.set(r.devOtp ?? ''); this.otp.set(Array(6).fill('')); this.step.set(2);
    } catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }

  async verify() {
    if (this.code().length !== 6) return this.err.set('Enter the 6-digit code');
    this.err.set(''); this.busy.set(true);
    try { await this.auth.register({ ...this.f, otp: this.code() }); this.router.navigateByUrl(this.next || '/shop'); }
    catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }

  private countdown(s: number) {
    clearInterval(this.timer); this.resendIn.set(s);
    this.timer = setInterval(() => { this.resendIn.update((n) => Math.max(0, n - 1)); if (!this.resendIn()) clearInterval(this.timer); }, 1000);
  }
  ngOnDestroy() { clearInterval(this.timer); }
}
