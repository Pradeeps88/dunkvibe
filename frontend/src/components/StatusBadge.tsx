const C: Record<string, string> = {
  PLACED: 'bg-blue-100 text-blue-700', CONFIRMED: 'bg-indigo-100 text-indigo-700', SHIPPED: 'bg-amber-100 text-amber-700',
  DELIVERED: 'bg-green-100 text-green-700', CANCELLED: 'bg-red-100 text-red-700',
};
export default function StatusBadge({ s }: { s: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${C[s] ?? 'bg-neutral-100'}`}>{s}</span>;
}
