'use client';
import { useParams } from 'next/navigation';
import MasterManager, { MASTER_META, MasterKind } from '@/components/admin/MasterManager';
export default function Page() {
  const { type } = useParams<{ type: string }>();
  if (!(type in MASTER_META)) return <p>Unknown master.</p>;
  return <MasterManager kind={type as MasterKind} />;
}
