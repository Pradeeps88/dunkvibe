'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/Icons';
import { useScrollLock } from '@/hooks/useScrollLock';
import { loadEngine, middle, read, View, Widths } from '@/lib/bodyscan';

export type ScanResult = { front: Widths; side: Widths };
const STEADY = 6;    // good frames in a row before the countdown starts
const SAMPLES = 10;  // frames measured per view; the middle value is used
const GRACE = 4;     // bad frames allowed during a countdown before it restarts

const why = (e: any) =>
  e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'Camera access is off. Allow it in your browser settings, or use photos instead.'
  : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? "We couldn't find a camera on this device. You can use photos instead."
  : e?.name === 'NotReadableError' ? 'Another app is using your camera. Close it and try again.'
  : "The scan couldn't start. Check your connection and try again, or use photos instead.";

/** Full-screen camera scan: front view, then side view. Hands-free, with spoken prompts. Frames never leave the device. */
export default function BodyScan({ onDone, onClose, onPhotos }: { onDone: (r: ScanResult) => void; onClose: () => void; onPhotos: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [view, setView] = useState<View>('front');
  const [hint, setHint] = useState('Getting the scanner ready…');
  const [good, setGood] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [voice, setVoice] = useState(true);
  const voiceOn = useRef(true); voiceOn.current = voice;
  const done = useRef(onDone); done.current = onDone;
  const front = useRef<Widths | null>(null);
  const said = useRef({ text: '', at: 0 });
  useScrollLock(true);

  const say = useCallback((text: string, force = false) => {
    if (!voiceOn.current || !('speechSynthesis' in window)) return;
    const now = Date.now();
    if (!force && (now - said.current.at < 3500 || (text === said.current.text && now - said.current.at < 9000))) return;
    said.current = { text, at: now };
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.rate = 1.02; speechSynthesis.speak(u);
  }, []);
  useEffect(() => { if (!voice && 'speechSynthesis' in window) speechSynthesis.cancel(); }, [voice]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  useEffect(() => {
    let live = true, stream: MediaStream | null = null, timer: ReturnType<typeof setTimeout>;
    setError(''); setGood(false); setCount(0);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!; v.srcObject = stream; await v.play();
        const pose = await loadEngine(); if (!live) return;
        let current: View = front.current ? 'side' : 'front';
        setView(current); say(current === 'front' ? 'Stand back so your whole body is in the frame. Face the camera, arms slightly away from your sides.' : 'Turn to your side, arms relaxed.', true);
        let steady = 0, bad = 0, startedAt = 0, shown = 0; let samples: Widths[] = [];
        const reset = () => { steady = 0; bad = 0; startedAt = 0; shown = 0; samples = []; setCount(0); };
        const tick = () => {
          if (!live) return;
          if (document.hidden) { reset(); timer = setTimeout(tick, 400); return; }
          let r; try { r = read(pose, v, current); } catch { r = { ok: false, hint: 'Hold on…' } as ReturnType<typeof read>; }
          if (r.ok) { steady++; bad = 0; } else if (startedAt && bad++ < GRACE) { /* brief wobble: keep counting */ } else { if (startedAt) say(r.hint, true); reset(); }
          setGood(r.ok || !!startedAt); setHint(startedAt ? 'Hold still' : r.hint);
          if (!r.ok && !startedAt) say(r.hint);
          if (!startedAt && steady >= STEADY) { startedAt = performance.now(); say('Perfect. Hold still.', true); }
          if (startedAt) {
            const left = 3 - Math.floor((performance.now() - startedAt) / 1000);
            if (left > 0 && left !== shown) { shown = left; setCount(left); }
            if (left <= 0) { setCount(0); if (r.widths) samples.push(r.widths); }
            if (samples.length >= SAMPLES) {
              const m = middle(samples);
              if (current === 'front') { front.current = m; current = 'side'; setView('side'); setHint('Now turn to your side'); reset(); say('Great. Now turn to your side, arms relaxed.', true); timer = setTimeout(tick, 1800); return; }
              say('All done.', true); live = false; done.current({ front: front.current!, side: m }); return;
            }
          }
          timer = setTimeout(tick, 60);
        };
        tick();
      } catch (e) { if (live) setError(why(e)); }
    })();
    return () => { live = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  }, [facing, attempt, say]);

  const pill = 'flex h-11 items-center justify-center gap-2 rounded-full bg-black/55 px-4 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/75';
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Body scan" className="fixed inset-0 z-[100] bg-black text-white">
      <video ref={video} muted playsInline autoPlay className={`absolute inset-0 h-full w-full object-contain ${facing === 'user' ? '-scale-x-100' : ''}`} />
      <div className={`pointer-events-none absolute inset-3 rounded-[2rem] border-2 transition-colors duration-300 ${good ? 'border-emerald-400' : 'border-white/35'}`} />
      {!error && (
        <svg viewBox="0 0 100 220" aria-hidden className={`pointer-events-none absolute left-1/2 top-1/2 h-[70%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-300 ${good ? 'opacity-0' : 'opacity-40'}`} fill="none" stroke="#fff" strokeWidth="1.4" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round">
          {view === 'front'
            ? <path d="M50 6c9 0 13 7 13 15s-5 16-13 16-13-8-13-16S41 6 50 6zM43 37v6c-9 3-17 4-20 12L7 108l7 3 17-40 2 34-4 105h16l5-88 5 88h16l-4-105 2-34 17 40 7-3-16-53c-3-8-11-9-20-12v-6" />
            : <path d="M52 6c9 0 13 7 13 15s-4 16-12 16-14-8-14-16S43 6 52 6zM45 37c-6 6-9 16-8 30 1 13 3 22 2 34-1 14 1 30 2 46l1 60-2 5h22l-4-9-2-56c2-16 6-32 5-46-1-13 3-24 2-36-1-13-4-22-9-28" />}
        </svg>
      )}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-6 [padding-top:max(1.5rem,env(safe-area-inset-top))]">
        <div className="rounded-full bg-black/55 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] backdrop-blur">{view === 'front' ? '1 of 2 · Front' : '2 of 2 · Side'}</div>
        <button type="button" onClick={onClose} aria-label="Close scan" className={`${pill} w-11 !px-0`}><CloseIcon /></button>
      </div>
      {count > 0 && <div key={count} className="animate-pop pointer-events-none absolute inset-0 flex items-center justify-center font-display text-[9rem] leading-none drop-shadow-2xl">{count}</div>}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 p-6 text-center [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))]">
        {error ? (
          <div className="max-w-sm rounded-3xl bg-white p-6 text-neutral-900">
            <p className="text-sm leading-relaxed">{error}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn">Try again</button><button type="button" onClick={onPhotos} className="btn-outline hover:bg-neutral-900 hover:text-white">Use photos</button></div>
          </div>
        ) : (
          <>
            <p aria-live="polite" className={`max-w-md rounded-2xl px-5 py-3 text-lg font-semibold backdrop-blur ${good ? 'bg-emerald-500/85' : 'bg-black/60'}`}>{hint}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} className={pill}>Use {facing === 'user' ? 'back' : 'front'} camera</button>
              <button type="button" onClick={() => setVoice((x) => !x)} aria-pressed={voice} className={pill}>Voice {voice ? 'on' : 'off'}</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
