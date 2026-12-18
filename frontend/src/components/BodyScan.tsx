'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/Icons';
import { useScrollLock } from '@/hooks/useScrollLock';
import { fromTurn, loadEngine, poseShot, read, Turn, turnCover } from '@/lib/bodyscan';
import { SECTORS, setShots } from '@/lib/shots';
import type { Scan } from '@/lib/fit';

export type ScanResult = Scan;
const STEADY = 6;    // good frames in a row before the countdown starts

const why = (e: any) =>
  e?.name === 'UnsupportedError' ? 'This browser is too old for the camera scan. Update it, or open this page in Chrome, Safari or Firefox. You can also skip the camera and use your height and weight.'
  : e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'Camera access is off. Allow it in your browser settings, or use photos instead.'
  : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? "We couldn't find a camera on this device. You can use photos instead."
  : e?.name === 'NotReadableError' ? 'Another app is using your camera. Close it and try again.'
  : "The scan couldn't start. Check your connection and try again, or use photos instead.";

/** Full-screen camera scan: front view, then side view. Hands-free, with spoken prompts. Frames never leave the device. */
export default function BodyScan({ onDone, onClose, onPhotos }: { onDone: (r: ScanResult) => void; onClose: () => void; onPhotos: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const facingRef = useRef(facing); facingRef.current = facing;
  const [stage, setStage] = useState<'ready' | 'turning' | 'relaxed'>('ready');
  const skip = useRef<() => void>(() => {});
  const [cover, setCover] = useState(0);
  const [hint, setHint] = useState('Getting the scanner ready…');
  const [good, setGood] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [voice, setVoice] = useState(true);
  const voiceOn = useRef(true); voiceOn.current = voice;
  const done = useRef(onDone); done.current = onDone;
  // How far the camera points up or down, from the motion sensor (phones). Lets the scan undo the stretch of a leaning phone.
  const tilt = useRef(0);
  useEffect(() => {
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      const up = Math.asin(Math.max(-1, Math.min(1, Math.cos((e.beta * Math.PI) / 180) * Math.cos((e.gamma * Math.PI) / 180))));
      tilt.current = facingRef.current === 'user' ? up : -up;
    };
    window.addEventListener('deviceorientation', on);
    return () => window.removeEventListener('deviceorientation', on);
  }, []);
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
    setError(''); setGood(false); setCount(0); setStage('ready'); setCover(0);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!; v.srcObject = stream; await v.play();
        const pose = await loadEngine(); if (!live) return;
        say('Stand back so your whole body is in the frame. Face the camera and hold both arms straight out in front.', true);
        // Stage 1: facing the camera, steady, with a countdown. Stage 2: one slow turn all the way round.
        let steady = 0, startedAt = 0, shown = 0, turning = 0, lastPhi = -1, lastAt = 0, frames: Turn[] = [];
        const reset = () => { steady = 0; startedAt = 0; shown = 0; setCount(0); };
        // Stage 3: arms relaxed, one more slow turn, for the photoreal try-on's pictures (kept in memory on this device).
        let scan: ReturnType<typeof fromTurn> | null = null, relaxedAt = 0, raw0: number | null = null;
        const best: { score: number; url: string | null }[] = Array.from({ length: SECTORS }, () => ({ score: -1, url: null }));
        const end = () => { live = false; clearTimeout(timer); say('All done.', true); setShots(best.some((b) => b.url) ? { at: Date.now(), shots: best.map((b) => b.url) } : null); done.current(scan!); };
        skip.current = end;
        const finish = () => {
          scan = fromTurn(frames); relaxedAt = performance.now(); setStage('relaxed'); setCover(0);
          setHint('Last step: arms relaxed, turn slowly once more');
          say('Measured. Last step: relax your arms by your sides, and turn slowly once more.', true);
          timer = setTimeout(tick, 60);
        };
        const snap = (box: number[]) => {
          const [x0, y0, x1, y1] = box, h = Math.min(1296, y1 - y0), k = h / (y1 - y0), c = document.createElement('canvas');
          c.width = Math.round((x1 - x0) * k); c.height = Math.round(h); c.getContext('2d')!.drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
          return c.toDataURL('image/jpeg', 0.9);
        };
        const relaxed = () => {
          let s; try { s = poseShot(pose, v); } catch { s = null; }
          if (!s || !s.whole) { setGood(false); setHint('Keep your whole body in the frame'); }
          else if (!s.armsDown) { setGood(false); setHint('Relax your arms by your sides'); say('Relax your arms by your sides.'); }
          else {
            if (raw0 == null && !s.away) raw0 = s.raw; // they finish the turn facing the camera
            if (raw0 != null) {
              const rel = (((s.raw - raw0) % 360) + 360) % 360, k = Math.round(rel / 45) % SECTORS, off = Math.abs(((rel - k * 45 + 540) % 360) - 180);
              const back = k >= 3 && k <= 5, front = k <= 1 || k === 7, fits = (back && s.away) || (front && !s.away) || (!back && !front);
              const score = 1 - off / 22.5;
              if (fits && score > best[k].score + 0.08) best[k] = { score, url: snap(s.box) };
            }
            const n = best.filter((b) => b.url).length; setCover(n / SECTORS); setGood(true);
            setHint(n < SECTORS ? 'Keep turning slowly' : 'Done!');
          }
          const n = best.filter((b) => b.url).length, secs = (performance.now() - relaxedAt) / 1000;
          if (n >= SECTORS || (secs > 20 && n >= 5) || secs > 35) return end();
          timer = setTimeout(tick, 80);
        };
        const tick = () => {
          if (!live) return;
          if (relaxedAt) return relaxed();
          if (document.hidden) { reset(); timer = setTimeout(tick, 400); return; }
          const lean = Math.abs(tilt.current) > 0.44; // more than about 25 degrees
          let r; try { r = lean ? { ok: false, hint: 'Stand your phone more upright' } : read(pose, v, 'turn', tilt.current); } catch { r = { ok: false, hint: 'Hold on…' } as ReturnType<typeof read>; }
          const t = r.ok ? (r.sizes as Turn) : null;
          if (!turning) {
            const facingUs = !!t && t.phi < 20 && !t.away;
            if (facingUs) steady++; else { if (startedAt) say(r.ok ? 'Face the camera' : r.hint, true); reset(); }
            setGood(facingUs); setHint(startedAt ? 'Hold still' : r.ok && !facingUs ? 'Face the camera' : r.hint);
            if (!r.ok && !startedAt) say(r.hint);
            if (!startedAt && steady >= STEADY) { startedAt = performance.now(); say('Perfect. Hold still.', true); }
            if (startedAt) {
              const left = 3 - Math.floor((performance.now() - startedAt) / 1000);
              if (left > 0 && left !== shown) { shown = left; setCount(left); }
              if (left <= 0) {
                setCount(0); turning = performance.now(); setStage('turning'); setHint('Now turn slowly all the way round');
                say('Now, keeping your arms out in front, turn slowly all the way round.', true);
              }
            }
            if (t && turning) frames.push(t);
            timer = setTimeout(tick, 60); return;
          }
          // Turning: keep every clear frame. Too quick a turn leaves gaps and blurs the outline.
          const now = performance.now();
          if (t) {
            if (lastPhi >= 0 && now - lastAt < 250 && Math.abs(t.phi - lastPhi) > 22) say('Slower, please.');
            lastPhi = t.phi; lastAt = now; frames.push(t);
          } else say(r.hint);
          const c = turnCover(frames); setCover(c); setGood(!!t);
          setHint(t ? (c < 0.5 ? 'Keep turning, slowly' : c < 1 ? 'Nearly there, keep going' : 'Done!') : r.hint);
          const secs = (now - turning) / 1000;
          if ((c >= 1 && frames.length >= 30) || (secs > 15 && c >= 0.75) || (secs > 30 && c >= 0.6)) return finish();
          if (secs > 50) { live = false; setError("We couldn't see you from every side. Try again, turning slowly with your arms out in front, or use photos instead."); return; }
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
      {!error && stage === 'ready' && (
        <svg viewBox="0 0 100 220" aria-hidden className={`pointer-events-none absolute left-1/2 top-1/2 h-[70%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-300 ${good ? 'opacity-0' : 'opacity-40'}`} fill="none" stroke="#fff" strokeWidth="1.4" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round">
          {/* facing the camera, arms straight out towards it */}
          <path d="M50 6c9 0 13 7 13 15s-5 16-13 16-13-8-13-16S41 6 50 6zM43 37v6c-9 3-15 4-17 10-2 8 0 24 7 52l-4 105h16l5-88 5 88h16l-4-105c7-28 9-44 7-52-2-6-8-7-17-10v-6" />
          <circle cx="32" cy="58" r="7" /><circle cx="68" cy="58" r="7" />
        </svg>
      )}
      {!error && stage !== 'ready' && (
        <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2" aria-hidden>
          <svg viewBox="0 0 100 100" className="h-28 w-28 drop-shadow-lg">
            <circle cx="50" cy="50" r="42" fill="rgba(0,0,0,.45)" stroke="rgba(255,255,255,.25)" strokeWidth="7" />
            <circle cx="50" cy="50" r="42" fill="none" stroke="#34d399" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${cover * 264} 264`} transform="rotate(-90 50 50)" className="transition-[stroke-dasharray] duration-300" />
            <path d="M36 44a16 16 0 1 1 2 14" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><path d="M30 38l6 7 7-5" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="mt-2 text-center text-sm font-semibold">{Math.round(cover * 100)}%</p>
        </div>
      )}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-6 [padding-top:max(1.5rem,env(safe-area-inset-top))]">
        <div className="rounded-full bg-black/55 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] backdrop-blur">{stage === 'ready' ? '1 of 3 · Face the camera' : stage === 'turning' ? '2 of 3 · Turn slowly' : '3 of 3 · Arms relaxed'}</div>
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
              {stage === 'relaxed' && <button type="button" onClick={() => skip.current()} className={pill}>Skip, see my size</button>}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
