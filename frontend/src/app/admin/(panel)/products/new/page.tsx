'use client';
import { useRouter } from 'next/navigation';
import { NewProduct } from '@/components/admin/panels';
export default function Page() { const r = useRouter(); return <NewProduct onCreated={() => r.push('/admin/products')} />; }
