import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Address, api } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { AddressForm } from '../shared/address-form';
import { Icon } from '../shared/icon';
import { Modal } from '../shared/modal';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AddressForm, Icon, Modal],
  template: `
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div><h1 class="font-display text-3xl">Saved addresses</h1>
        <p class="mt-1 text-sm text-neutral-500">Save up to 10 addresses. Your default one is filled in at checkout.</p></div>
      <button (click)="edit.set({ a: null })" class="btn-pill"><span class="btn-pill-icon spin"><dv-icon name="plus" /></span>Add new address</button>
    </div>

    @if (list() === null) { <div class="mt-6 grid gap-4 sm:grid-cols-2"><div class="skeleton h-40"></div><div class="skeleton h-40"></div></div> }
    @else if (!list()!.length) {
      <div class="card mt-6 flex flex-col items-center py-12 text-center">
        <dv-icon name="pin" size="36" class="text-neutral-300" />
        <p class="mt-3 font-medium">No saved addresses yet</p>
        <p class="text-sm text-neutral-500">Add one now for faster checkout.</p>
      </div>
    } @else {
      <div class="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
        @for (a of list(); track a.id) {
          <div class="card flex flex-col" [class]="a.isDefault ? '!border-neutral-900 ring-1 ring-inset ring-neutral-900' : ''">
            <div class="flex items-center gap-2">
              <span class="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider">{{ a.label }}</span>
              @if (a.isDefault) { <span class="rounded-full bg-neutral-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">Default</span> }
            </div>
            <div class="mt-3 break-words font-semibold [overflow-wrap:anywhere]">{{ a.fullName }}</div>
            <p class="mt-1 flex-1 break-words text-sm leading-relaxed text-neutral-600 [overflow-wrap:anywhere]">
              {{ a.line1 }}@if (a.line2) {, {{ a.line2 }}}@if (a.landmark) {, near {{ a.landmark }}}<br />{{ a.city }}, {{ a.state }} – {{ a.pincode }}<br />Mobile: {{ a.phone }}
            </p>
            <div class="mt-4 flex flex-wrap gap-4 border-t border-neutral-100 pt-3 text-sm font-medium">
              <button class="hover:underline" (click)="edit.set({ a })">Edit</button>
              @if (!a.isDefault) { <button class="hover:underline" (click)="act('/me/addresses/' + a.id + '/default', 'POST', 'Default address changed')">Set as default</button> }
              <button class="text-red-600 hover:underline" (click)="remove(a)">Delete</button>
            </div>
          </div>
        }
      </div>
    }

    @if (edit(); as e) {
      <dv-modal (closed)="edit.set(null)">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-display text-2xl">{{ e.a ? 'Edit address' : 'Add new address' }}</h2>
          <button type="button" (click)="edit.set(null)" aria-label="Close"><dv-icon name="close" /></button>
        </div>
        <dv-address-form [editing]="e.a" submitLabel="Save address" [cancellable]="true" (saved)="saved(!!e.a)" (cancel)="edit.set(null)" />
      </dv-modal>
    }`,
})
export default class AccountAddresses {
  private readonly toast = inject(ToastService);
  readonly list = signal<Address[] | null>(null);
  readonly edit = signal<{ a: Address | null } | null>(null);

  constructor() { this.load(); }
  private load() { api<Address[]>('/me/addresses').then((l) => this.list.set(l)).catch((e: Error) => { this.list.set([]); this.toast.show(e.message, 'err'); }); }
  saved(updated: boolean) { this.toast.show(updated ? 'Address updated' : 'Address added'); this.edit.set(null); this.load(); }
  async act(path: string, method: string, msg: string) {
    try { await api(path, { method }); this.toast.show(msg); this.load(); } catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  remove(a: Address) { if (confirm('Delete this address?')) this.act(`/me/addresses/${a.id}`, 'DELETE', 'Address deleted'); }
}
