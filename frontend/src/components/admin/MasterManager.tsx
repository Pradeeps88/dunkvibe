'use client';
import { FormEvent, useEffect, useState } from 'react';
import { SearchIcon, PlusIcon } from '@/components/Icons';
import { api } from '@/lib/api';
import { useToast } from '@/components/Toast';

export type MasterKind = 'categories' | 'sizes' | 'colors' | 'fabrics' | 'fits';
export const MASTER_META: Record<MasterKind, { title: string; singular: string; type?: string; hint: string; hasColor?: boolean }> = {
  categories: { title: 'Categories', singular: 'category', hint: 'Shown in the store navigation, shop filters and the product form.' },
  sizes: { title: 'Sizes', singular: 'size', type: 'SIZE', hint: 'Available when adding products. Order controls how sizes are displayed.' },
  colors: { title: 'Colours', singular: 'colour', type: 'COLOR', hint: 'Colour options for products, with a swatch.', hasColor: true },
  fabrics: { title: 'Fabrics', singular: 'fabric', type: 'FABRIC', hint: 'Fabric shown on the product page.' },
  fits: { title: 'Fits', singular: 'fit', type: 'FIT', hint: 'Fit shown on the product page (e.g. Oversized, Regular).' },
};

interface Row { id: string; name: string; value?: string | null; sortOrder: number; isActive: boolean; _count?: { products: number } }

export default function MasterManager({ kind }: { kind: MasterKind }) {
  const m = MASTER_META[kind];
  const toast = useToast();
  const isCat = kind === 'categories';
  const listUrl = isCat ? '/manage/categories' : `/manage/masters?type=${m.type}`;
  const base = isCat ? '/manage/categories' : '/manage/masters';
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState('');
  const [form, setForm] = useState({ name: '', value: '#111111' });
  const [edit, setEdit] = useState<Record<string, Partial<Row>>>({});

  const load = () => api<Row[]>(listUrl).then(setRows).catch((e) => toast(e.message, 'err'));
  useEffect(() => { setRows(null); load(); }, [kind]); // eslint-disable-line

  async function create(e: FormEvent) {
    e.preventDefault();
    try {
      await api(base, { method: 'POST', body: JSON.stringify(isCat ? { name: form.name } : { type: m.type, name: form.name, ...(m.hasColor ? { value: form.value } : {}) }) });
      setForm({ name: '', value: '#111111' }); toast(`${m.singular[0].toUpperCase() + m.singular.slice(1)} added`); load();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  async function patch(id: string, data: Partial<Row>) {
    try { await api(`${base}/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); load(); return true; } catch (e: any) { toast(e.message, 'err'); return false; }
  }
  async function save(id: string) {
    const d = edit[id]; if (!d) return;
    if (await patch(id, { ...(d.name !== undefined && { name: d.name }), ...(d.value !== undefined && { value: d.value }), ...(d.sortOrder !== undefined && { sortOrder: Number(d.sortOrder) }) })) {
      setEdit(({ [id]: _, ...rest }) => rest); toast('Saved');
    }
  }
  async function remove(r: Row) {
    if (!confirm(`Delete "${r.name}"? This cannot be undone.`)) return;
    try { await api(`${base}/${r.id}`, { method: 'DELETE' }); toast('Deleted'); load(); } catch (e: any) { toast(e.message, 'err'); }
  }
  async function move(r: Row, dir: -1 | 1) {
    if (!rows) return;
    const i = rows.findIndex((x) => x.id === r.id); const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const other = rows[j];
    await Promise.all([
      api(`${base}/${r.id}`, { method: 'PATCH', body: JSON.stringify({ sortOrder: other.sortOrder === r.sortOrder ? r.sortOrder + dir : other.sortOrder }) }),
      api(`${base}/${other.id}`, { method: 'PATCH', body: JSON.stringify({ sortOrder: r.sortOrder }) }),
    ]).catch((e) => toast(e.message, 'err'));
    load();
  }

  const shown = rows?.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())) ?? null;
  const active = rows?.filter((r) => r.isActive).length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm text-neutral-500">{m.hint}</p>
          {rows && <p className="mt-1 text-xs text-neutral-400">{rows.length} total · {active} active</p>}</div>
      </div>

      <form onSubmit={create} className="card flex flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-neutral-500">New {m.singular}</label>
          <input className="input" placeholder={`e.g. ${({ categories: 'Polos', sizes: '4XL', colors: 'Forest Green', fabrics: 'Bamboo Cotton', fits: 'Boxy' } as any)[kind]}`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        {m.hasColor && (
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-neutral-500">Swatch</label>
            <div className="flex items-center gap-2"><input type="color" className="h-[46px] w-14 cursor-pointer border border-neutral-200" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
              <input className="input w-28 font-mono" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
          </div>
        )}
        <button className="btn-pill"><span className="btn-pill-icon spin"><PlusIcon /></span>Add {m.singular}</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h3 className="font-semibold">{m.title}</h3>
          <div className="relative w-full max-w-[240px]"><SearchIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" width="16" height="16" /><input className="input input-search py-2.5" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        <table className="w-full min-w-[560px]">
          <thead><tr><th className="th w-24 pl-5">Order</th>{m.hasColor && <th className="th">Swatch</th>}<th className="th">Name</th>{isCat && <th className="th">Products</th>}<th className="th">Status</th><th className="th pr-5 text-right">Actions</th></tr></thead>
          <tbody>
            {!shown && Array.from({ length: 4 }).map((_, i) => <tr key={i}><td colSpan={6} className="td px-5"><div className="skeleton h-6" /></td></tr>)}
            {shown?.length === 0 && <tr><td colSpan={6} className="td px-5 py-10 text-center text-neutral-500">No {m.title.toLowerCase()} found.</td></tr>}
            {shown?.map((r, idx) => {
              const e = edit[r.id]; const editing = !!e;
              return (
                <tr key={r.id} className={`transition ${r.isActive ? '' : 'bg-neutral-50 text-neutral-400'}`}>
                  <td className="td pl-5">
                    <div className="flex items-center gap-1">
                      <button type="button" disabled={idx === 0 || !!q} onClick={() => move(r, -1)} className="h-6 w-6 border text-xs disabled:opacity-20">↑</button>
                      <button type="button" disabled={idx === shown.length - 1 || !!q} onClick={() => move(r, 1)} className="h-6 w-6 border text-xs disabled:opacity-20">↓</button>
                    </div>
                  </td>
                  {m.hasColor && (
                    <td className="td">{editing ? <input type="color" value={e.value ?? r.value ?? '#000000'} onChange={(ev) => setEdit({ ...edit, [r.id]: { ...e, value: ev.target.value } })} className="h-8 w-10" />
                      : <span className="inline-block h-7 w-7 rounded-full border border-neutral-200 shadow-inner" style={{ background: r.value ?? '#fff' }} title={r.value ?? ''} />}</td>
                  )}
                  <td className="td">
                    {editing ? <input autoFocus className="input py-1.5" value={e.name ?? r.name} onChange={(ev) => setEdit({ ...edit, [r.id]: { ...e, name: ev.target.value } })} onKeyDown={(ev) => ev.key === 'Enter' && save(r.id)} />
                      : <span className="font-medium text-neutral-900">{r.name}</span>}
                    {m.hasColor && !editing && <span className="ml-2 font-mono text-xs text-neutral-400">{r.value}</span>}
                  </td>
                  {isCat && <td className="td">{r._count?.products ?? 0}</td>}
                  <td className="td">
                    <button onClick={() => patch(r.id, { isActive: !r.isActive })} className={`relative h-5 w-9 rounded-full transition ${r.isActive ? 'bg-green-500' : 'bg-neutral-300'}`} title={r.isActive ? 'Active — click to deactivate' : 'Inactive — click to activate'}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${r.isActive ? 'left-[18px]' : 'left-0.5'}`} />
                    </button>
                  </td>
                  <td className="td whitespace-nowrap pr-5 text-right text-xs">
                    {editing ? (<>
                      <button onClick={() => save(r.id)} className="mr-3 font-semibold text-green-700">Save</button>
                      <button onClick={() => setEdit(({ [r.id]: _, ...rest }) => rest)} className="text-neutral-500">Cancel</button>
                    </>) : (<>
                      <button onClick={() => setEdit({ ...edit, [r.id]: {} })} className="mr-3 font-semibold hover:underline">Edit</button>
                      <button onClick={() => remove(r)} className="text-red-600 hover:underline">Delete</button>
                    </>)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-400">Items in use by products can’t be deleted — deactivate them to hide them from forms and the store.</p>
    </div>
  );
}
