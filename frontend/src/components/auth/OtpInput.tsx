'use client';
import { useRef, KeyboardEvent, ClipboardEvent, useEffect } from 'react';

export default function OtpInput({ value, onChange, autoFocus }: { value: string[]; onChange: (v: string[]) => void; autoFocus?: boolean }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { if (autoFocus) boxes.current[0]?.focus(); }, [autoFocus]);
  const set = (i: number, v: string) => { const d = v.replace(/\D/g, '').slice(-1); const n = [...value]; n[i] = d; onChange(n); if (d && i < 5) boxes.current[i + 1]?.focus(); };
  const key = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !value[i] && i > 0) boxes.current[i - 1]?.focus();
    if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < 5) boxes.current[i + 1]?.focus();
  };
  const paste = (e: ClipboardEvent) => {
    const d = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (d) { e.preventDefault(); onChange([...d.padEnd(6, ' ')].map((c) => c.trim())); boxes.current[Math.min(d.length, 5)]?.focus(); }
  };
  return (
    <div className="flex justify-between gap-2" onPaste={paste}>
      {value.map((d, i) => (
        <input key={i} ref={(el) => { boxes.current[i] = el; }} value={d} inputMode="numeric" maxLength={1} autoComplete={i === 0 ? 'one-time-code' : 'off'}
          onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => key(i, e)}
          className={`h-14 w-12 border-2 text-center text-xl font-semibold outline-none transition focus:border-black sm:w-14 ${d ? 'border-neutral-900' : 'border-neutral-200'}`} />
      ))}
    </div>
  );
}
