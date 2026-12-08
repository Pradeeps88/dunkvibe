'use client';
import Link from 'next/link';
import InventoryPanel from '@/components/InventoryPanel';
export default function Page() {
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Link href="/admin/products/new" className="btn">+ Add product</Link></div>
      <InventoryPanel admin />
    </div>
  );
}
