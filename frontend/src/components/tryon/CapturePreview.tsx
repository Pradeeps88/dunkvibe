'use client';
// A captured try-on picture: kept in memory on this device only. The shopper can save it, share it with the
// system share sheet, add the size to their cart, or retake. Nothing is uploaded.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/hooks/useScrollLock';
import { CloseIcon } from '@/components/Icons';

export default function CapturePreview({ url, title, onClose, onAdd, adding }: { url: string; title: string; onClose: () => void; onAdd: () => void; adding: boolean }) {
  useScrollLock(true);
  const [canShare, setCanShare] = useState(false);
  const [msg, setMsg] = useState('');
  const file = async () => new File([await (await fetch(url)).blob()], 'dunkvibes-try-on.jpg', { type: 'image/jpeg' });
  useEffect(() => {
    let live = true;
    file().then((f) => { if (live) setCanShare(!!navigator.canShare?.({ files: [f] })); }).catch(() => {});
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { live = false; window.removeEventListener('keydown', esc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  const share = async () => {
    try { await navigator.share({ files: [await file()], title: 'My DUNK VIBES try-on' }); }
    catch (e) { if ((e as Error).name !== 'AbortError') setMsg("Couldn't open sharing. Save the picture instead."); }
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Your try-on picture" className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md animate-fade-up overflow-hidden rounded-t-3xl bg-white [padding-bottom:max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl sm:pb-5">
        <div className="flex items-center justify-between px-5 py-4">
          <div><p className="eyebrow">Your try-on</p><p className="mt-1 text-sm font-semibold">{title}</p></div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 hover:bg-neutral-100"><CloseIcon /></button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="You wearing the selected tee" className="mx-auto max-h-[58vh] w-auto bg-neutral-100 object-contain supports-[height:100dvh]:max-h-[58dvh]" />
        <div className="grid grid-cols-2 gap-2 px-5 pt-4">
          <a href={url} download="dunkvibes-try-on.jpg" className="btn-outline justify-center border-neutral-900 py-3 text-neutral-900 hover:bg-neutral-900 hover:text-white">Save</a>
          {canShare ? <button type="button" onClick={share} className="btn-outline justify-center border-neutral-900 py-3 text-neutral-900 hover:bg-neutral-900 hover:text-white">Share</button>
            : <button type="button" onClick={onClose} className="btn-outline justify-center border-neutral-900 py-3 text-neutral-900 hover:bg-neutral-900 hover:text-white">Retake</button>}
          <button type="button" onClick={onAdd} disabled={adding} className="btn col-span-2 py-3.5">{adding ? 'Adding…' : 'Add this size to cart'}</button>
        </div>
        {msg && <p className="px-5 pt-3 text-center text-xs text-red-600">{msg}</p>}
        <p className="px-5 pt-3 text-center text-[11px] text-neutral-500">This picture stays on your device until you save or share it.</p>
      </div>
    </div>,
    document.body,
  );
}
