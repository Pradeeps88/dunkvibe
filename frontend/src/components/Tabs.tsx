'use client';
export default function Tabs({ tabs, active, onChange }: { tabs: string[]; active: string; onChange: (t: string) => void }) {
  return (
    <div className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {tabs.map((t) => (
        <button key={t} onClick={() => onChange(t)} className={`chip ${active === t ? 'chip-active shadow-lg' : 'bg-white'}`}>{t}</button>
      ))}
    </div>
  );
}
