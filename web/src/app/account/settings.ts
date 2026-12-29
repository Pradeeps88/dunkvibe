import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { api } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';

function score(pw: string) {
  let n = 0;
  if (pw.length >= 8) n++;
  if (pw.length >= 12) n++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) n++;
  if (/\d/.test(pw)) n++;
  if (/[^A-Za-z0-9]/.test(pw)) n++;
  return Math.min(4, n);
}
const LEVELS: [string, string][] = [['Too short', 'bg-red-500'], ['Weak', 'bg-red-500'], ['Fair', 'bg-amber-500'], ['Good', 'bg-lime-500'], ['Strong', 'bg-emerald-500']];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    <p class="text-[11px] font-semibold uppercase tracking-[0.35em] text-[#a8843f]">My account</p>
    <h1 class="mt-2 font-display text-4xl md:text-5xl">Settings</h1>
    <p class="mt-2 text-sm text-neutral-500">Manage your password and sign-in.</p>
    <div class="mt-8 grid max-w-3xl gap-6">
      <form (ngSubmit)="change()" class="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <div class="flex items-center gap-4 border-b border-neutral-100 bg-gradient-to-r from-[#c8a15a]/10 to-transparent px-6 py-5">
          <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b0b0b] text-[#e8cd8a]"><dv-icon name="shield" /></span>
          <div><h2 class="font-semibold">Change password</h2><p class="text-xs text-neutral-500">Use at least 8 characters, mixing letters, numbers and symbols.</p></div>
        </div>
        <div class="space-y-5 p-6">
          @for (k of keys; track k[0]) {
            <div>
              <label class="block">
                <span class="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.15em] text-neutral-500">{{ k[1] }}</span>
                <span class="relative block">
                  <input class="input pr-12" [name]="k[0]" [attr.name]="k[0]" [type]="show()[k[0]] ? 'text' : 'password'" [attr.autocomplete]="k[2]" required [attr.minlength]="k[0] === 'current' ? 1 : 8"
                    [ngModel]="f()[k[0]]" (ngModelChange)="set(k[0], $event)" [class.!border-red-400]="k[0] === 'confirm' && mismatch()" />
                  <button type="button" (click)="toggle(k[0])" class="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-neutral-400 hover:text-neutral-900" [attr.aria-label]="show()[k[0]] ? 'Hide password' : 'Show password'"><dv-icon [name]="show()[k[0]] ? 'eyeoff' : 'eye'" size="18" /></button>
                </span>
              </label>
              @if (k[0] === 'next' && level() >= 0) {
                <div class="mt-2 flex items-center gap-3">
                  <div class="grid flex-1 grid-cols-4 gap-1">@for (i of [1, 2, 3, 4]; track i) { <span class="h-1.5 rounded-full transition-all duration-300" [class]="i <= max(level(), 1) ? levels[level()][1] : 'bg-neutral-200'"></span> }</div>
                  <span class="w-16 text-right text-[11px] font-semibold text-neutral-500">{{ levels[level()][0] }}</span>
                </div>
              }
              @if (k[0] === 'confirm') {
                @if (mismatch()) { <p class="mt-1.5 text-xs text-red-500">Passwords don't match yet</p> }
                @else if (f().confirm) { <p class="mt-1.5 text-xs text-emerald-600">✓ Passwords match</p> }
              }
            </div>
          }
          <div class="flex flex-wrap items-center gap-4 pt-1">
            <button class="btn-pill" [disabled]="busy() || mismatch()"><span class="btn-pill-icon"><dv-icon name="check" /></span>{{ busy() ? 'Updating…' : 'Update password' }}</button>
            <p class="text-xs text-neutral-500">Changing your password signs you out on all devices.</p>
          </div>
        </div>
      </form>
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm">
        <div class="flex items-center gap-4">
          <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600"><dv-icon name="logout" /></span>
          <div><h2 class="font-semibold">Sign out</h2><p class="text-sm text-neutral-500">Log out of DUNK VIBES on this device.</p></div>
        </div>
        <button class="btn-outline text-red-600 hover:!border-red-600 hover:!bg-red-600 hover:!text-white" (click)="logout('/')">Logout</button>
      </div>
    </div>`,
})
export default class AccountSettings {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  readonly keys: ['current' | 'next' | 'confirm', string, string][] = [['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['confirm', 'Confirm new password', 'new-password']];
  readonly levels = LEVELS; readonly max = Math.max;
  readonly f = signal({ current: '', next: '', confirm: '' });
  readonly show = signal({ current: false, next: false, confirm: false });
  readonly busy = signal(false);
  readonly level = computed(() => { const p = this.f().next; return p ? (p.length < 8 ? 0 : score(p)) : -1; });
  readonly mismatch = computed(() => this.f().confirm.length > 0 && this.f().confirm !== this.f().next);

  set(k: 'current' | 'next' | 'confirm', v: string) { this.f.update((f) => ({ ...f, [k]: v })); }
  toggle(k: 'current' | 'next' | 'confirm') { this.show.update((s) => ({ ...s, [k]: !s[k] })); }
  logout(to: string) { this.auth.logout(); this.router.navigateByUrl(to); }

  async change() {
    const f = this.f();
    if (f.next !== f.confirm) return this.toast.show('New passwords do not match', 'err');
    this.busy.set(true);
    try {
      await api('/me/password', { method: 'POST', body: JSON.stringify({ currentPassword: f.current, newPassword: f.next }) });
      this.toast.show('Password changed. Please sign in again.');
      this.logout('/login');
    } catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(false); }
  }
}
