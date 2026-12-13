'use client';
import { FormEvent, useState } from 'react';
import { Address, api } from '@/lib/api';

export const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

/** Add-address form that saves to the customer's account and hands back the saved address. */
export default function AddressForm({ onSaved, onCancel, makeDefault = false, submitLabel = 'Save and deliver here' }:
  { onSaved: (a: Address) => void; onCancel?: () => void; makeDefault?: boolean; submitLabel?: string }) {
  const [f, setF] = useState({ label: 'Home', fullName: '', phone: '', line1: '', line2: '', landmark: '', pincode: '', city: '', state: '', isDefault: makeDefault });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: any) => setF((c) => ({ ...c, [k]: v }));
  const inp = (k: keyof typeof f, ph: string, extra: any = {}) => (
    <input className="input" placeholder={ph} value={f[k] as string} onChange={(e) => set(k, e.target.value)} {...extra} />
  );

  async function save(e: FormEvent) {
    e.preventDefault(); e.stopPropagation(); setErr(''); setBusy(true);
    try {
      const a = await api<Address>('/me/addresses', { method: 'POST', body: JSON.stringify({ ...f, line2: f.line2 || undefined, landmark: f.landmark || undefined }) });
      onSaved(a);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="flex gap-2">
        {['Home', 'Work', 'Other'].map((l) => <button type="button" key={l} onClick={() => set('label', l)} className={`chip ${f.label === l ? 'chip-active' : ''}`}>{l}</button>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {inp('fullName', 'Full name', { required: true, minLength: 2, autoComplete: 'name' })}
        {inp('phone', '10-digit mobile number', { required: true, inputMode: 'numeric', maxLength: 10, pattern: '[6-9][0-9]{9}', title: '10-digit mobile number', autoComplete: 'tel-national' })}
      </div>
      {inp('line1', 'House no, building, street', { required: true, minLength: 3, autoComplete: 'address-line1' })}
      <div className="grid gap-3 sm:grid-cols-2">
        {inp('line2', 'Area, colony (optional)', { autoComplete: 'address-line2' })}
        {inp('landmark', 'Landmark (optional)')}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {inp('pincode', 'Pincode', { required: true, inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}', title: '6-digit pincode', autoComplete: 'postal-code' })}
        {inp('city', 'City', { required: true, autoComplete: 'address-level2' })}
        <select className="input col-span-2 sm:col-span-1" value={f.state} onChange={(e) => set('state', e.target.value)} required>
          <option value="">State</option>{STATES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isDefault} onChange={(e) => set('isDefault', e.target.checked)} /> Make this my default address</label>
      {err && <p className="bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className="px-4 text-sm font-medium text-neutral-500 hover:text-neutral-900">Cancel</button>}
      </div>
    </form>
  );
}
