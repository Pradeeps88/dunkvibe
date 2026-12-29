import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { api } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    <h1 class="font-display text-3xl">My profile</h1>
    <p class="mt-1 text-sm text-neutral-500">Your name appears on your orders and in the menu.@if (since()) { Member since {{ since() }}. }</p>
    <form (ngSubmit)="save()" class="card mt-6 max-w-xl space-y-4">
      <label class="block"><span class="field-label">Full name</span>
        <input class="input" name="name" [(ngModel)]="f.name" minlength="2" maxlength="60" autocomplete="name" required /></label>
      <label class="block"><span class="field-label">Email</span>
        <input class="input cursor-not-allowed opacity-60" [value]="auth.user()?.email ?? ''" disabled />
        <span class="mt-1 block text-xs text-neutral-400">Email is your login ID and can't be changed.</span></label>
      <label class="block"><span class="field-label">Mobile number</span>
        <span class="flex"><span class="flex items-center rounded-l-xl border border-r-0 border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-500">+91</span>
          <input class="input rounded-l-none" name="phone" inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" title="10-digit mobile number" autocomplete="tel-national" placeholder="9876543210" [ngModel]="f.phone" (ngModelChange)="f.phone = $event.replace(nonDigit, '')" /></span></label>
      <button class="btn-pill" [disabled]="busy()"><span class="btn-pill-icon"><dv-icon name="check" /></span>{{ busy() ? 'Saving…' : 'Save changes' }}</button>
    </form>`,
})
export default class AccountProfile {
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly since = signal('');
  readonly busy = signal(false);
  readonly nonDigit = /\D/g;
  f = { name: this.auth.user()?.name ?? '', phone: '' };

  constructor() {
    api<{ name: string; phone: string | null; createdAt: string }>('/me/profile').then((p) => {
      this.f = { name: p.name, phone: p.phone ?? '' };
      this.since.set(new Date(p.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }));
    }).catch(() => {});
  }

  async save() {
    this.busy.set(true);
    try {
      await api('/me/profile', { method: 'PATCH', body: JSON.stringify({ name: this.f.name, ...(this.f.phone ? { phone: this.f.phone } : {}) }) });
      await this.auth.refreshUser();
      this.toast.show('Profile updated');
    } catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(false); }
  }
}
