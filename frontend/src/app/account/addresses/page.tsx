'use client';
import { FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Address, api } from '@/lib/api';
import { useToast } from '@/components/Toast';
import { CheckIcon, CloseIcon, PinIcon, PlusIcon } from '@/components/Icons';
import { useScrollLock } from '@/hooks/useScrollLock';

const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
type Form = Omit<Address, 'id'>;
const EMPTY: Form = { label: 'Home', fullName: '', phone: '', line1: '', line2: '', landmark: '', city: '', state: '', pincode: '', isDefault: false };

export default function AddressesPage() {
  const toast = useToast();
  const [list, setList] = useState<Address[] | null>(null);
  const [edit, setEdit] = useState<{ id?: string; f: Form } | null>(null);
  const [busy, setBusy] = useState(false);
  useScrollLock(!!edit);
  const load = () => api<Address[]>('/me/addresses').then(setList);
  useEffect(() => { load(); }, []);

  async function save(e: FormEvent) {
    e.preventDefault(); if (!edit) return; setBusy(true);
    const { f } = edit;
    const body = JSON.stringify({ ...f, line2: f.line2 || undefined, landmark: f.landmark || undefined });
    try {
      await api(edit.id ? `/me/addresses/${edit.id}` : '/me/addresses', { method: edit.id ? 'PATCH' : 'POST', body });
      toast(edit.id ? 'Address updated' : 'Address added'); setEdit(null); load();
    } catch (err: any) { toast(err.message, 'err'); } finally { setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); toast(msg); load(); } catch (err: any) { toast(err.message, 'err'); }
  }
  const set = (k: keyof Form, v: any) => edit && setEdit({ ...edit, f: { ...edit.f, [k]: v } });
  const inp = (k: keyof Form, ph: string, extra: any = {}) => (
    <input className="input" placeholder={ph} value={(edit?.f[k] as string) ?? ''} onChange={(e) => set(k, e.target.value)} {...extra} />
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="font-display text-3xl">Saved addresses</h1>
          <p className="mt-1 text-sm text-neutral-500">Save up to 10 addresses. Your default one is filled in at checkout.</p></div>
        <button onClick={() => setEdit({ f: { ...EMPTY } })}
          className="btn-pill">
          <span className="btn-pill-icon spin"><PlusIcon /></span>
          Add new address
        </button>
      </div>

      {list === null ? <p className="mt-8 text-neutral-500">Loading…</p> : list.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center py-12 text-center">
          <PinIcon width="36" height="36" className="text-neutral-300" />
          <p className="mt-3 font-medium">No saved addresses yet</p>
          <p className="text-sm text-neutral-500">Add one now for faster checkout.</p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
          {list.map((a) => (
            <div key={a.id} className={`card flex flex-col ${a.isDefault ? '!border-neutral-900 ring-1 ring-inset ring-neutral-900' : ''}`}>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider">{a.label}</span>
                {a.isDefault && <span className="rounded-full bg-neutral-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">Default</span>}
              </div>
              <div className="mt-3 break-words font-semibold [overflow-wrap:anywhere]">{a.fullName}</div>
              <p className="mt-1 flex-1 break-words text-sm leading-relaxed text-neutral-600 [overflow-wrap:anywhere]">
                {a.line1}{a.line2 && `, ${a.line2}`}{a.landmark && `, near ${a.landmark}`}<br />{a.city}, {a.state} – {a.pincode}<br />Mobile: {a.phone}
              </p>
              <div className="mt-4 flex flex-wrap gap-4 border-t border-neutral-100 pt-3 text-sm font-medium">
                <button className="hover:underline" onClick={() => { const { id, ...f } = a; setEdit({ id, f: { ...f, line2: f.line2 ?? '', landmark: f.landmark ?? '' } }); }}>Edit</button>
                {!a.isDefault && <button className="hover:underline" onClick={() => act(() => api(`/me/addresses/${a.id}/default`, { method: 'POST' }), 'Default address changed')}>Set as default</button>}
                <button className="text-red-600 hover:underline" onClick={() => confirm('Delete this address?') && act(() => api(`/me/addresses/${a.id}`, { method: 'DELETE' }), 'Address deleted')}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Portal to <body> so the backdrop covers the whole screen, not just the animated page area. */}
      {edit && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setEdit(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))] sm:[padding-bottom:1.5rem] w-full max-w-lg space-y-3 overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">{edit.id ? 'Edit address' : 'Add new address'}</h2>
              <button type="button" onClick={() => setEdit(null)} aria-label="Close"><CloseIcon /></button>
            </div>
            <div className="flex gap-2">
              {['Home', 'Work', 'Other'].map((l) => (
                <button type="button" key={l} onClick={() => set('label', l)} className={`chip ${edit.f.label === l ? 'chip-active' : ''}`}>{l}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {inp('fullName', 'Full name', { required: true, minLength: 2 })}
              {inp('phone', 'Mobile number', { required: true, inputMode: 'numeric', maxLength: 10, pattern: '[6-9][0-9]{9}', title: '10-digit mobile number' })}
            </div>
            {inp('line1', 'House no, building, street', { required: true, minLength: 3 })}
            {inp('line2', 'Area, colony (optional)')}
            {inp('landmark', 'Landmark (optional)')}
            <div className="grid grid-cols-2 gap-3">
              {inp('pincode', 'Pincode', { required: true, inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}', title: '6-digit pincode' })}
              {inp('city', 'City', { required: true })}
            </div>
            <select className="input" value={edit.f.state} onChange={(e) => set('state', e.target.value)} required>
              <option value="">Select state</option>{STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.f.isDefault} onChange={(e) => set('isDefault', e.target.checked)} /> Make this my default address</label>
            <button className="btn-pill w-full" disabled={busy}><span className="btn-pill-icon"><CheckIcon /></span>{busy ? 'Saving…' : 'Save address'}</button>
          </form>
        </div>,
        document.body,
      )}
    </div>
  );
}
