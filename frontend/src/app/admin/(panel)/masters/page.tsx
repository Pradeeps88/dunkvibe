import Link from 'next/link';
import { MASTER_META, MasterKind } from '@/components/admin/MasterManager';
export default function Page() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {(Object.keys(MASTER_META) as MasterKind[]).map((k) => (
        <Link key={k} href={`/admin/masters/${k}`} className="card group transition hover:-translate-y-0.5">
          <div className="font-display text-2xl">{MASTER_META[k].title}</div>
          <p className="mt-1 text-sm text-neutral-500">{MASTER_META[k].hint}</p>
          <span className="mt-4 inline-block text-xs font-semibold uppercase tracking-[0.2em] group-hover:underline">Manage →</span>
        </Link>
      ))}
    </div>
  );
}
