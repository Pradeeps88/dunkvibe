import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { api } from '@/lib/api';
import { Icon } from '../shared/icon';
import { OtpInput, STRENGTH_COLOURS, strength } from '../shared/otp-input';

/** Password reset: email → emailed code + new password → done. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, OtpInput],
  template: `
    <div class="mx-auto max-w-md px-4 py-14">
      @switch (step()) {
        @case (1) {
          <form (ngSubmit)="send()" class="animate-fade-up space-y-5">
            <div>
              <h1 class="font-display text-4xl">Forgot password?</h1>
              <p class="mt-2 text-neutral-500">Enter the email linked to your account and we’ll email you a code to reset your password.</p>
            </div>
            <input type="email" name="email" class="input" placeholder="you@example.com" autocomplete="email" [(ngModel)]="email" required />
            @if (err()) { <p class="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ err() }}</p> }
            <button class="btn w-full py-4" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Email me a code' }}</button>
            <p class="text-center text-sm"><a routerLink="/login" class="text-neutral-500 hover:text-black">← Back to login</a></p>
          </form>
        }
        @case (2) {
          <form (ngSubmit)="reset()" class="animate-fade-up space-y-5">
            <div>
              <h1 class="font-display text-4xl">Reset password</h1>
              <p class="mt-2 text-sm text-neutral-500">If <b class="text-neutral-900">{{ email }}</b> is registered, you’ll receive a 6-digit code by email. Check spam too.
                <button type="button" (click)="step.set(1); err.set('')" class="ml-2 text-brand-accent underline">Change</button></p>
            </div>
            <dv-otp-input [(value)]="otp" [autofocus]="true" />
            @if (devOtp()) {
              <p class="rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800"><b>Development mode:</b> no email is sent. Your code is
                <button type="button" class="font-mono text-sm font-bold underline" (click)="otp.set(devOtp().split(''))">{{ devOtp() }}</button> (click to fill).</p>
            }
            <div>
              <div class="relative">
                <input class="input pr-12" name="a" [type]="show() ? 'text' : 'password'" autocomplete="new-password" placeholder="New password" [ngModel]="a()" (ngModelChange)="a.set($event)" required />
                <button type="button" (click)="show.set(!show())" class="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-neutral-400 hover:text-neutral-900" [attr.aria-label]="show() ? 'Hide password' : 'Show password'"><dv-icon [name]="show() ? 'eyeoff' : 'eye'" size="18" /></button>
              </div>
              <div class="mt-2 flex gap-1">@for (i of [0, 1, 2, 3]; track i) { <div class="h-1 flex-1 rounded-full transition-colors" [class]="i < score() ? colours[score() - 1] : 'bg-neutral-200'"></div> }</div>
            </div>
            <input class="input" name="b" [type]="show() ? 'text' : 'password'" autocomplete="new-password" placeholder="Confirm new password" [ngModel]="b()" (ngModelChange)="b.set($event)" required />
            @if (b() && a() !== b()) { <p class="-mt-3 text-xs text-red-600">Passwords do not match</p> }
            @if (err()) { <p class="animate-fade-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ err() }}</p> }
            <button class="btn w-full py-4" [disabled]="busy()">{{ busy() ? 'Updating…' : 'Reset password' }}</button>
            <p class="text-center text-sm text-neutral-500">Didn’t get it?
              @if (resendIn() > 0) { Resend in <b class="tabular-nums text-neutral-900">0:{{ pad(resendIn()) }}</b> }
              @else { <button type="button" (click)="send()" [disabled]="busy()" class="font-semibold text-brand-accent underline">Resend code</button> }
            </p>
          </form>
        }
        @default {
          <div class="animate-fade-up py-8 text-center">
            <div class="mx-auto flex h-16 w-16 animate-pop items-center justify-center rounded-full bg-green-100 text-3xl text-green-700">✓</div>
            <h1 class="mt-6 font-display text-4xl">Password updated</h1>
            <p class="mt-2 text-neutral-500">You’ve been signed out of all other devices. Sign in with your new password.</p>
            <a routerLink="/login" class="btn mt-8">Go to login</a>
          </div>
        }
      }
    </div>`,
})
export default class ForgotPassword implements OnDestroy {
  readonly step = signal<1 | 2 | 3>(1);
  readonly otp = signal<string[]>(Array(6).fill(''));
  readonly a = signal('');
  readonly b = signal('');
  readonly score = computed(() => strength(this.a()));
  readonly colours = STRENGTH_COLOURS;
  readonly show = signal(false);
  readonly err = signal('');
  readonly busy = signal(false);
  readonly resendIn = signal(0);
  readonly devOtp = signal('');
  email = '';
  private timer?: ReturnType<typeof setInterval>;
  pad = (n: number) => String(n).padStart(2, '0');

  async send() {
    this.email = this.email.trim();
    if (!/^\S+@\S+\.\S+$/.test(this.email)) return this.err.set('Enter a valid email address');
    this.err.set(''); this.busy.set(true);
    try {
      const r = await api<{ resendIn: number; devOtp?: string }>('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email: this.email }) });
      clearInterval(this.timer); this.resendIn.set(r.resendIn);
      this.timer = setInterval(() => { this.resendIn.update((n) => Math.max(0, n - 1)); if (!this.resendIn()) clearInterval(this.timer); }, 1000);
      this.devOtp.set(r.devOtp ?? ''); this.otp.set(Array(6).fill('')); this.step.set(2);
    } catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }

  async reset() {
    const code = this.otp().join('');
    if (code.length !== 6) return this.err.set('Enter the 6-digit code');
    if (this.score() < 3) return this.err.set('Password must be 8+ characters with letters and numbers');
    if (this.a() !== this.b()) return this.err.set('Passwords do not match');
    this.err.set(''); this.busy.set(true);
    try { await api('/auth/password/reset', { method: 'POST', body: JSON.stringify({ email: this.email, otp: code, password: this.a() }) }); this.step.set(3); }
    catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }
  ngOnDestroy() { clearInterval(this.timer); }
}
