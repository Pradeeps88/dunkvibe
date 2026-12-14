'use client';
import { useEffect, useState } from 'react';
import { api, imgUrl, inr, Product } from '@/lib/api';
import ImageUpload from './ImageUpload';
import { useToast } from './Toast';

export default function InventoryPanel({ admin = false, reloadKey = 0 }: { admin?: boolean; reloadKey?: number }) {
  const [products, setProducts] = useState<Product[]>([]);
  const toast = useToast();
  const load = () => api<Product[]>('/manage/products').then(setProducts);
  useEffect(() => { load(); }, [reloadKey]);

  async function stock(id: string, value: string) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) return alert('Enter a valid stock number');
    try { await api(`/manage/variants/${id}/stock`, { method: 'PATCH', body: JSON.stringify({ stock: n }) }); load(); } catch (e: any) { alert(e.message); }
  }
  async function patch(id: string, data: object) {
    try { await api(`/manage/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); load(); } catch (e: any) { alert(e.message); }
  }
  return (
    <div className="card overflow-x-auto">
      <h2 className="mb-4 text-lg font-bold">Inventory</h2>
      <table className="w-full min-w-[760px]">
        <thead><tr><th className="th">Photo</th><th className="th">Product</th><th className="th">Price</th><th className="th">Stock by size (edit &amp; press Enter)</th>{admin && <th className="th">Controls</th>}</tr></thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id} className={p.isActive ? '' : 'opacity-40'}>
              <td className="td w-20">
                {admin ? (
                  <ImageUpload className="w-16" value={p.imageUrl} label="Add" onChange={async (url) => { await patch(p.id, { imageUrl: url }); toast('Photo updated'); }} />
                ) : p.imageUrl ? <img src={imgUrl(p.imageUrl)} alt="" className="aspect-[3/4] w-14 object-cover" /> : <div className="aspect-[3/4] w-14 bg-neutral-100" />}
              </td>
              <td className="td"><div className="font-semibold">{p.name}</div><div className="text-xs text-neutral-500">{p.category.name}</div></td>
              <td className="td">{inr(p.price)}</td>
              <td className="td"><div className="flex flex-wrap gap-2">{p.variants.map((v) => (
                <label key={v.id} className="flex items-center gap-1 text-xs">
                  <span className="font-semibold">{v.size}</span>
                  <input defaultValue={v.stock} className={`w-14 rounded border px-1 py-0.5 ${v.stock <= 5 ? 'border-red-400 bg-red-50' : ''}`}
                    onKeyDown={(e) => e.key === 'Enter' && stock(v.id, (e.target as HTMLInputElement).value)} />
                </label>
              ))}</div></td>
              {admin && (
                <td className="td space-x-2 whitespace-nowrap text-xs">
                  <button className="underline" onClick={() => patch(p.id, { isFeatured: !p.isFeatured })}>{p.isFeatured ? 'Unfeature' : 'Feature'}</button>
                  <button className="underline" onClick={() => { const v = prompt('New price (₹)', String(p.price)); if (v) patch(p.id, { price: Number(v) }); }}>Price</button>
                  <button className="underline" onClick={() => patch(p.id, { isActive: !p.isActive })}>{p.isActive ? 'Archive' : 'Restore'}</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
