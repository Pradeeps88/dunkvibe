'use client';
import { useRef, useState } from 'react';
import { imgUrl, uploadImage } from '@/lib/api';

// Click or drag-and-drop an image; uploads it and returns the stored URL.
export default function ImageUpload({ value, onChange, aspect = 'aspect-[3/4]', label = 'Upload image', className = '' }:
  { value?: string | null; onChange: (url: string) => void | Promise<void>; aspect?: string; label?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState('');

  async function handle(file?: File) {
    if (!file) return;
    setErr(''); setBusy(true);
    try { await onChange(await uploadImage(file)); } catch (e: any) { setErr(e.message); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  return (
    <div className={className}>
      <button type="button" onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files[0]); }}
        className={`group relative block w-full overflow-hidden border-2 border-dashed bg-neutral-50 transition ${aspect} ${drag ? 'border-neutral-900 bg-neutral-100' : 'border-neutral-300 hover:border-neutral-900'}`}>
        {value && <img src={imgUrl(value)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className={`absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-xs font-semibold transition ${value ? 'bg-black/55 text-white opacity-0 group-hover:opacity-100' : 'text-neutral-500'}`}>
          {busy ? <span className="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
            {value ? 'Replace image' : label}<span className="font-normal opacity-70">JPG, PNG, WEBP · max 5 MB</span>
          </>}
        </div>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={(e) => handle(e.target.files?.[0])} />
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}
