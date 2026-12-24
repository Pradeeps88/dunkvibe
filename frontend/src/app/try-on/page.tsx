'use client';
// The AR fitting room page: loads the live catalogue, then the try-on (client-only: it needs the camera and WebGL).
import { Suspense, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { api, Product } from '@/lib/api';

const ARTryOn = dynamic(() => import('@/components/tryon/ARTryOn'), {
  ssr: false,
  loading: () => <div className="h-[calc(100vh-72px)] bg-neutral-950" aria-busy="true" />,
});

function Room() {
  const q = useSearchParams();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<{ items: Product[] }>('/products?limit=48').then((r) => setProducts(r.items)).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="p-20 text-center"><p className="text-lg">The shop couldn&apos;t load: {err}</p><button type="button" onClick={() => window.location.reload()} className="btn mt-6">Try again</button></div>;
  if (!products) return <div className="h-[calc(100vh-72px)] bg-neutral-950" aria-busy="true" />;
  return <ARTryOn products={products} initialSlug={q.get('product') ?? undefined} initialSize={q.get('size') ?? undefined} initialJeans={q.get('jeans') ?? undefined} />;
}

export default function TryOnPage() {
  return <Suspense fallback={<div className="h-[calc(100vh-72px)] bg-neutral-950" />}><Room /></Suspense>;
}
