'use client';
// Face capture for the 3D figure: a few seconds with the front camera, looking straight ahead and then turning to each
// side, as for trying on frames. Pictures and points stay on this device.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/Icons';
import { useScrollLock } from '@/hooks/useScrollLock';
import { buildFace, headPose, loadFaceEngine, SavedFace, Shot, toPixels } from '@/lib/face3d';

type Step = 'front' | 'side1' | 'side2' | 'making';
const SIDE_MIN = 18, SIDE_MAX = 45; // degrees of head turn that give a good side picture

export default function FaceCapture({ onDone, onClose }: { onDone: (f: SavedFace) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [step, setStep] = useState<Step>('front');
  const [hint, setHint] = useState('Starting the camera…');
  const [good, setGood] = useState(false);
  const [error, setError] = useState('');
  const done = useRef(onDone); done.current = onDone;
  useScrollLock(true);
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);

  useEffect(() => {
    let live = true, stream: MediaStream | null = null, timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        const eng0 = loadFaceEngine(); // fails at once on browsers that can't run it, before asking for the camera
        await Promise.race([eng0, new Promise((r) => setTimeout(r, 50))]);
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoCamera' });
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!; v.srcObject = stream; await v.play();
        const eng = await eng0; if (!live) return;
        let st: Step = 'front', steady = 0, firstSide = 0, front: Shot | null = null, last = 0;
        const sides: Shot[] = [], all: Shot[] = [];
        const best: Record<number, Shot | null> = { 1: null, [-1]: null };
        const go = (s: Step) => { st = s; setStep(s); steady = 0; };
        const snap = (pts: Float32Array, yaw: number): Shot => {
          const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0);
          return { pts, img: c, yaw };
        };
        const tick = () => {
          if (!live) return;
          const now = performance.now(), w = v.videoWidth, h = v.videoHeight;
          if (!w || document.hidden) { timer = setTimeout(tick, 200); return; }
          const r = eng.detectForVideo(v, Math.max(now, last + 1)); last = Math.max(now, last + 1);
          const say = (t: string, ok = false) => { setHint(t); setGood(ok); };
          if (r.faceLandmarks.length !== 1) { say(r.faceLandmarks.length ? 'Only one face in the frame, please' : 'Bring your face into the oval'); steady = 0; timer = setTimeout(tick, 80); return; }
          const pts = toPixels(r.faceLandmarks[0], w, h), pose = headPose(pts), size = pose.eyes / Math.min(w, h);
          let cx = 0, cy = 0; for (let i = 0; i < 468; i++) { cx += pts[i * 3] / 468 / w; cy += pts[i * 3 + 1] / 468 / h; }
          if (size < 0.09) say('Come a little closer');
          else if (size > 0.3) say('Move back a little');
          else if (Math.abs(cx - 0.5) > 0.16 || Math.abs(cy - 0.48) > 0.18) say('Centre your face in the oval');
          else if (Math.abs(pose.roll) > 9) say('Keep your head level');
          else if (st === 'front') {
            if (Math.abs(pose.yaw) > 8) say('Look straight at the camera');
            else { steady++; say('Hold still…', true); all.push({ pts, img: null as unknown as HTMLCanvasElement, yaw: pose.yaw });
              if (steady >= 6) { front = snap(pts, pose.yaw); go('side1'); say('Now turn your head slowly to one side'); } }
          } else if (st === 'side1' || st === 'side2') {
            const a = Math.abs(pose.yaw), sgn = Math.sign(pose.yaw);
            if (a < 35) all.push({ pts, img: null as unknown as HTMLCanvasElement, yaw: pose.yaw });
            const want = st === 'side1' ? 0 : -firstSide;
            if (a >= SIDE_MIN && a <= SIDE_MAX && (!want || sgn === want)) {
              const prev = best[sgn];
              if (!prev || Math.abs(a - 30) < Math.abs(Math.abs(prev.yaw) - 30)) best[sgn] = snap(pts, pose.yaw);
              steady++; say('Good, hold it there', true);
              if (steady >= 3) {
                sides.push(best[sgn]!);
                if (st === 'side1') { firstSide = sgn; go('side2'); say('And now slowly to the other side'); }
                else { go('making'); say('Building your 3D face…', true); live = false;
                  buildFace(front!, sides, all.filter((s, i) => i % 2 === 0).slice(-40)).then((f) => done.current(f)).catch(() => setError("We couldn't build your face. Try again in better light."));
                  return; }
              }
            } else { steady = 0; say(a > SIDE_MAX ? 'A little less' : st === 'side1' ? 'Turn your head slowly to one side' : 'Now slowly to the other side'); }
          }
          timer = setTimeout(tick, 70);
        };
        tick();
      } catch (e: any) {
        if (live) setError(
          e?.name === 'UnsupportedError' ? 'This browser is too old to build your face. Update it, or open this page in Chrome, Safari or Firefox.'
          : e?.name === 'NotAllowedError' ? 'Camera access is off. Allow it in your browser settings to add your face.'
          : e?.name === 'NoCamera' ? "This browser doesn't give websites the camera (some in-app browsers don't). Open this page in Chrome or Safari."
          : "The camera couldn't start. Check your connection and try again.");
      }
    })();
    return () => { live = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  const dots = ['front', 'side1', 'side2'] as const, at = step === 'making' ? 3 : dots.indexOf(step);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Add your face">
      <video ref={video} muted playsInline className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <defs><mask id="oval"><rect width="100" height="100" fill="white" /><ellipse cx="50" cy="47" rx="19" ry="26" fill="black" /></mask></defs>
        <rect width="100" height="100" fill="rgba(0,0,0,.55)" mask="url(#oval)" />
        <ellipse cx="50" cy="47" rx="19" ry="26" fill="none" stroke={good ? '#30a46c' : 'white'} strokeWidth="0.5" strokeDasharray={good ? '0' : '2 1.4'} />
      </svg>
      <div className="relative flex items-center justify-between p-4 pt-[calc(1rem+env(safe-area-inset-top))]">
        <p className="text-xs font-bold uppercase tracking-[0.18em]">Your face, in 3D</p>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full bg-white/15 p-2 backdrop-blur hover:bg-white/25"><CloseIcon /></button>
      </div>
      <div className="relative mt-auto p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center">
        <div className="mb-4 flex justify-center gap-2" aria-hidden>{dots.map((d, i) => <span key={d} className={`h-1.5 w-8 rounded-full ${i < at ? 'bg-[#30a46c]' : i === at ? 'bg-white' : 'bg-white/30'}`} />)}</div>
        <p aria-live="polite" className="text-lg font-semibold">{error || hint}</p>
        <p className="mx-auto mt-2 max-w-xs text-xs text-white/70">Good light on your face, glasses off, hair off your forehead. Your pictures stay on this device and are never uploaded.</p>
        {error && <button type="button" onClick={onClose} className="mt-4 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black">Close</button>}
      </div>
    </div>,
    document.body,
  );
}
