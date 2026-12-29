import { ChangeDetectionStrategy, Component, OnInit, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Address, api } from '@/lib/api';

export const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

export type AddressFields = Omit<Address, 'id'>;
export const emptyAddress = (isDefault = false): AddressFields =>
  ({ label: 'Home', fullName: '', phone: '', line1: '', line2: '', landmark: '', pincode: '', city: '', state: '', isDefault });

/** Add or edit an address on the shopper's account; emits the saved address. */
@Component({
  selector: 'dv-address-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <form (ngSubmit)="save()" class="space-y-3">
      <div class="flex gap-2">
        @for (l of ['Home', 'Work', 'Other']; track l) { <button type="button" class="chip" [class.chip-active]="f.label === l" (click)="f.label = l">{{ l }}</button> }
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <input class="input" name="fullName" placeholder="Full name" [(ngModel)]="f.fullName" required minlength="2" autocomplete="name" />
        <input class="input" name="phone" placeholder="10-digit mobile number" [(ngModel)]="f.phone" required inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" title="10-digit mobile number" autocomplete="tel-national" />
      </div>
      <input class="input" name="line1" placeholder="House no, building, street" [(ngModel)]="f.line1" required minlength="3" autocomplete="address-line1" />
      <div class="grid gap-3 sm:grid-cols-2">
        <input class="input" name="line2" placeholder="Area, colony (optional)" [(ngModel)]="f.line2" autocomplete="address-line2" />
        <input class="input" name="landmark" placeholder="Landmark (optional)" [(ngModel)]="f.landmark" />
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <input class="input" name="pincode" placeholder="Pincode" [(ngModel)]="f.pincode" required inputmode="numeric" maxlength="6" pattern="[0-9]{6}" title="6-digit pincode" autocomplete="postal-code" />
        <input class="input" name="city" placeholder="City" [(ngModel)]="f.city" required autocomplete="address-level2" />
        <select class="input col-span-2 sm:col-span-1" name="state" [(ngModel)]="f.state" required>
          <option value="">State</option>@for (s of states; track s) { <option [value]="s">{{ s }}</option> }
        </select>
      </div>
      <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="isDefault" [(ngModel)]="f.isDefault" /> Make this my default address</label>
      @if (err()) { <p class="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ err() }}</p> }
      <div class="flex flex-wrap gap-3">
        <button class="btn" [disabled]="busy()">{{ busy() ? 'Saving…' : submitLabel() }}</button>
        @if (cancellable()) { <button type="button" (click)="cancel.emit()" class="px-4 text-sm font-medium text-neutral-500 hover:text-neutral-900">Cancel</button> }
      </div>
    </form>`,
})
export class AddressForm implements OnInit {
  readonly editing = input<Address | null>(null);
  readonly makeDefault = input(false);
  readonly submitLabel = input('Save and deliver here');
  readonly cancellable = input(false);
  readonly saved = output<Address>();
  readonly cancel = output<void>();
  readonly states = STATES;
  readonly err = signal('');
  readonly busy = signal(false);
  f: AddressFields = emptyAddress();

  ngOnInit() {
    const a = this.editing();
    if (a) { const { id: _, ...rest } = a; this.f = { ...rest, line2: rest.line2 ?? '', landmark: rest.landmark ?? '' }; }
    else this.f = emptyAddress(this.makeDefault());
  }

  async save() {
    this.err.set(''); this.busy.set(true);
    const id = this.editing()?.id;
    try {
      const a = await api<Address>(id ? `/me/addresses/${id}` : '/me/addresses', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...this.f, line2: this.f.line2 || undefined, landmark: this.f.landmark || undefined }),
      });
      this.saved.emit(a);
    } catch (e) { this.err.set((e as Error).message); } finally { this.busy.set(false); }
  }
}
