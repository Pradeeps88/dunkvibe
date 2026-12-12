'use client';
import { useEffect, useState, FormEvent } from 'react';
import { PlusIcon, CheckIcon } from '@/components/Icons';
import Link from 'next/link';
import { api, Category, imgUrl, inr, MasterItem, Order, Product, User } from '@/lib/api';
import ImageUpload from '@/components/ImageUpload';
import StatusBadge from '@/components/StatusBadge';
import { useToast } from '@/components/Toast';

export function Stats() {
  const [s, setS] = useState<any>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => {
    api('/admin/stats').then(setS);
    api<Order[]>('/orders').then((o) => setOrders(o.slice(0, 6)));
    api<Product[]>('/manage/products').then(setProducts);
  }, []);
  if (!s) return <div className="grid grid-cols-2 gap-4 md:grid-cols-5">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-24" />)}</div>;
  const tiles = [['Revenue', inr(s.revenue)], ['Orders', s.orders], ['Customers', s.customers], ['Active products', s.products], ['Low-stock sizes', s.lowStock]];
  const low = products.flatMap((p) => p.variants.filter((v) => v.stock <= 5).map((v) => ({ p, v }))).slice(0, 6);
  const noPhoto = products.filter((p) => p.isActive && !p.imageUrl);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {tiles.map(([l, v], i) => <div key={l} className="card animate-fade-up" style={{ animationDelay: `${i * 60}ms` }}><div className="text-[10px] uppercase tracking-[0.2em] text-neutral-500">{l}</div><div className="mt-2 font-display text-3xl">{v}</div></div>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <h3 className="mb-4 font-semibold">Recent orders</h3>
          {orders.length === 0 ? <p className="text-sm text-neutral-500">No orders yet.</p> : (
            <div className="divide-y">{orders.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0"><div className="truncate font-semibold">#{o.orderNo}</div><div className="truncate text-xs text-neutral-500">{o.user?.name} · {new Date(o.createdAt).toLocaleDateString()}</div></div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3"><span className="font-semibold">{inr(o.total)}</span><StatusBadge s={o.status} /></div>
              </div>
            ))}</div>
          )}
        </div>
        <div className="card">
          <h3 className="mb-4 font-semibold">Orders by status</h3>
          <div className="space-y-3">{['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((k) => {
            const n = s.byStatus[k] ?? 0; const pct = s.orders ? (n / s.orders) * 100 : 0;
            return <div key={k}><div className="flex justify-between text-xs"><span>{k}</span><span className="font-semibold">{n}</span></div>
              <div className="mt-1 h-1.5 bg-neutral-100"><div className="h-full bg-neutral-900 transition-all duration-700" style={{ width: `${pct}%` }} /></div></div>;
          })}</div>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h3 className="mb-4 font-semibold">Low stock</h3>
          {low.length === 0 ? <p className="text-sm text-neutral-500">All sizes well stocked.</p> : low.map(({ p, v }) => (
            <div key={v.id} className="flex items-center gap-3 border-t py-2 text-sm first:border-0">
              {p.imageUrl ? <img src={imgUrl(p.imageUrl)} alt="" className="h-12 w-9 object-cover" /> : <div className="h-12 w-9 bg-neutral-100" />}
              <div className="flex-1">{p.name} <span className="text-neutral-500">· {v.size}</span></div>
              <span className="font-semibold text-red-600">{v.stock} left</span>
            </div>
          ))}
        </div>
        <div className="card">
          <h3 className="mb-4 font-semibold">Catalogue</h3>
          {noPhoto.length > 0 && <p className="mb-3 bg-amber-50 px-3 py-2 text-xs text-amber-800">{noPhoto.length} active product(s) have no photo — add one under Products.</p>}
          <div className="grid grid-cols-5 gap-2">{products.filter((p) => p.imageUrl).slice(0, 10).map((p) => (
            <img key={p.id} src={imgUrl(p.imageUrl)} alt={p.name} title={p.name} className="aspect-[3/4] w-full object-cover" />
          ))}</div>
        </div>
      </div>
    </div>
  );
}

export function SiteImages() {
  const toast = useToast();
  const [site, setSite] = useState<Record<string, string>>({});
  useEffect(() => { api('/site').then(setSite); }, []);
  const slots: [string, string, string, string][] = [
    ['hero', 'Home hero', 'Full-screen campaign image at the top of the home page. Landscape, 2000px+ wide.', 'aspect-[16/9]'],
    ['story', 'Brand story', 'Portrait image next to “Less noise. Better basics.”', 'aspect-[4/5]'],
    ['lookbook', 'Lookbook banner', 'Wide banner image behind “Everyday, elevated.”', 'aspect-[16/9]'],
  ];
  async function save(key: string, value: string) {
    try { setSite(await api('/manage/site', { method: 'PATCH', body: JSON.stringify({ key, value }) })); toast('Website image updated'); }
    catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <div className="grid gap-6 md:grid-cols-3">
      {slots.map(([key, title, hint, aspect]) => (
        <div key={key} className="card">
          <h3 className="font-semibold">{title}</h3>
          <p className="mb-4 mt-1 text-xs text-neutral-500">{hint}</p>
          <ImageUpload value={site[key]} aspect={aspect} onChange={(url) => save(key, url)} />
        </div>
      ))}
      <p className="text-xs text-neutral-500 md:col-span-3">Changes go live on the home page immediately. Product photos are managed under <b>Products</b>.</p>
    </div>
  );
}

export function UsersPanel() {
  const [users, setUsers] = useState<(User & { isActive: boolean; createdAt: string })[]>([]);
  const [role, setRole] = useState('');
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'ADMIN' });
  const load = () => api(`/users${role ? `?role=${role}` : ''}`).then(setUsers);
  useEffect(() => { load(); }, [role]); // eslint-disable-line

  async function create(e: FormEvent) {
    e.preventDefault();
    try { await api('/users', { method: 'POST', body: JSON.stringify(f) }); setF({ name: '', email: '', password: '', role: 'ADMIN' }); load(); }
    catch (e: any) { alert(e.message); }
  }
  async function patch(id: string, data: object) {
    try { await api(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); load(); } catch (e: any) { alert(e.message); }
  }
  return (
    <div className="space-y-6">
      <form onSubmit={create} className="card grid gap-3 md:grid-cols-5">
        <input className="input" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input className="input" type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input className="input" type="password" placeholder="Temp password (8+)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option>ADMIN</option><option>CUSTOMER</option></select>
        <button className="btn-pill"><span className="btn-pill-icon spin"><PlusIcon /></span>Add user</button>
      </form>
      <div className="card overflow-x-auto">
        <div className="mb-3 flex justify-between"><h2 className="text-lg font-bold">Users</h2>
          <select className="input max-w-[160px]" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option><option>CUSTOMER</option><option>ADMIN</option></select>
        </div>
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th">Status</th><th className="th"></th></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}>
              <td className="td">{u.name}</td><td className="td">{u.email}</td>
              <td className="td"><select className="rounded border px-1 text-xs" value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}><option>CUSTOMER</option><option>ADMIN</option></select></td>
              <td className="td">{u.isActive ? 'Active' : 'Disabled'}</td>
              <td className="td"><button className="text-xs underline" onClick={() => patch(u.id, { isActive: !u.isActive })}>{u.isActive ? 'Disable' : 'Enable'}</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

export function NewProduct({ onCreated }: { onCreated: () => void }) {
  const toast = useToast();
  const [cats, setCats] = useState<Category[]>([]);
  const [m, setM] = useState<Record<string, MasterItem[]>>({ SIZE: [], COLOR: [], FABRIC: [], FIT: [] });
  const empty = { name: '', description: '', price: '', mrp: '', categoryId: '', color: '', fabric: '', fit: '', imageUrl: '', stock: '20', featured: false };
  const [f, setF] = useState(empty);
  const [sizes, setSizes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Category[]>('/categories').then((c) => { setCats(c); setF((x) => ({ ...x, categoryId: x.categoryId || c[0]?.id || '' })); });
    api<MasterItem[]>('/masters').then((all) => {
      const g: Record<string, MasterItem[]> = { SIZE: [], COLOR: [], FABRIC: [], FIT: [] };
      all.forEach((i) => g[i.type]?.push(i)); setM(g);
      setSizes(g.SIZE.filter((s) => ['S', 'M', 'L', 'XL'].includes(s.name)).map((s) => s.name));
    });
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.imageUrl) return toast('Upload a product photo', 'err');
    if (!sizes.length) return toast('Select at least one size', 'err');
    if (Number(f.price) > Number(f.mrp)) return toast('Selling price cannot exceed MRP', 'err');
    setBusy(true);
    try {
      const order = m.SIZE.map((s) => s.name);
      await api('/manage/products', { method: 'POST', body: JSON.stringify({
        name: f.name, description: f.description, price: Number(f.price), mrp: Number(f.mrp), categoryId: f.categoryId,
        imageUrl: f.imageUrl, isFeatured: f.featured,
        ...(f.color && { color: f.color }), ...(f.fabric && { fabric: f.fabric }), ...(f.fit && { fit: f.fit }),
        variants: [...sizes].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((size) => ({ size, stock: Number(f.stock) })),
      }) });
      setF({ ...empty, categoryId: f.categoryId }); toast('Product created'); onCreated();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  const L = ({ t, children, hint }: { t: string; children: any; hint?: string }) => (
    <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-neutral-500">{t}</span>{children}{hint && <span className="mt-1 block text-[11px] text-neutral-400">{hint}</span>}</label>
  );
  const Select = ({ k, items, ph }: { k: 'fabric' | 'fit'; items: MasterItem[]; ph: string }) => (
    <select className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
      <option value="">{ph}</option>{items.map((i) => <option key={i.id} value={i.name}>{i.name}</option>)}
    </select>
  );
  const off = f.price && f.mrp ? Math.round(((Number(f.mrp) - Number(f.price)) / Number(f.mrp)) * 100) : 0;

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <div className="card space-y-4">
          <h3 className="font-semibold">Basic details</h3>
          <L t="Product name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></L>
          <L t="Description"><textarea rows={4} className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required /></L>
        </div>
        <div className="card grid gap-4 md:grid-cols-3">
          <h3 className="font-semibold md:col-span-3">Pricing</h3>
          <L t="Selling price (₹)"><input type="number" min={1} className="input" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} required /></L>
          <L t="MRP (₹)"><input type="number" min={1} className="input" value={f.mrp} onChange={(e) => setF({ ...f, mrp: e.target.value })} required /></L>
          <L t="Discount"><div className="input bg-neutral-100 font-semibold text-green-700">{off > 0 ? `${off}% off` : '—'}</div></L>
        </div>
        <div className="card space-y-4">
          <div className="flex items-center justify-between"><h3 className="font-semibold">Sizes &amp; stock</h3><Link href="/admin/masters/sizes" className="text-xs underline">Manage sizes</Link></div>
          <div className="flex flex-wrap gap-2">
            {m.SIZE.map((s) => { const on = sizes.includes(s.name); return (
              <button type="button" key={s.id} onClick={() => setSizes(on ? sizes.filter((x) => x !== s.name) : [...sizes, s.name])}
                className={`h-11 min-w-11 border-2 px-3 text-sm font-semibold transition ${on ? 'border-black bg-black text-white' : 'border-neutral-200 hover:border-black'}`}>{s.name}</button>
            ); })}
            {m.SIZE.length === 0 && <p className="text-sm text-neutral-500">No sizes yet — add them in Masters → Sizes.</p>}
          </div>
          <L t="Initial stock per size" hint="You can adjust stock per size later from All products."><input type="number" min={0} className="input max-w-[160px]" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} required /></L>
        </div>
      </div>
      <div className="space-y-6">
        <div className="card">
          <h3 className="mb-3 font-semibold">Product photo</h3>
          <ImageUpload value={f.imageUrl} onChange={(url) => setF({ ...f, imageUrl: url })} />
        </div>
        <div className="card space-y-4">
          <h3 className="font-semibold">Organisation</h3>
          <L t="Category"><select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} required>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></L>
          <L t="Colour">
            <div className="flex flex-wrap gap-2">
              {m.COLOR.map((c) => (
                <button type="button" key={c.id} title={c.name} onClick={() => setF({ ...f, color: f.color === c.value ? '' : c.value ?? '' })}
                  className={`h-8 w-8 rounded-full border transition ${f.color === c.value ? 'scale-110 ring-2 ring-black ring-offset-2' : 'border-neutral-300 hover:scale-110'}`} style={{ background: c.value ?? '' }} />
              ))}
            </div>
            {f.color && <span className="mt-1 block text-xs text-neutral-500">{m.COLOR.find((c) => c.value === f.color)?.name}</span>}
          </L>
          <L t="Fabric"><Select k="fabric" items={m.FABRIC} ph="Select fabric" /></L>
          <L t="Fit"><Select k="fit" items={m.FIT} ph="Select fit" /></L>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })} /> Show in Bestsellers</label>
        </div>
        <button className="btn-pill w-full" disabled={busy}><span className="btn-pill-icon"><CheckIcon /></span>{busy ? 'Saving…' : 'Create product'}</button>
      </div>
    </form>
  );
}

export function Audit() {
  const [logs, setLogs] = useState<any[]>([]);
  useEffect(() => { api('/admin/audit').then(setLogs); }, []);
  return (
    <div className="card overflow-x-auto"><h2 className="mb-3 text-lg font-bold">Audit log</h2>
      <table className="w-full min-w-[560px]"><thead><tr><th className="th">When</th><th className="th">Who</th><th className="th">Action</th><th className="th">Entity</th></tr></thead>
        <tbody>{logs.map((l) => <tr key={l.id}><td className="td">{new Date(l.createdAt).toLocaleString()}</td><td className="td">{l.user.name} ({l.user.role})</td><td className="td">{l.action}</td><td className="td text-xs">{l.entity} {l.entityId}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

