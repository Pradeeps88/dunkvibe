'use client';
// Photoreal try-on: the shopper's own scan pictures, dressed in the chosen tee and jeans by an AI try-on model, as a
// spin of up to eight angles. Nothing leaves the device until they agree; results are kept on the device per outfit.
import { useEffect, useRef, useState } from 'react';
import { clearAll, get, loadShots, put, SECTORS, setShots, ShotSet } from '@/lib/shots';

type Job = { image: string; product: string; category: 'tops' | 'bottoms' };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One garment on one picture: start the job, then ask every two seconds until it's done (at most 90 s). */
async function dress(job: Job): Promise<string> {
  const r = await fetch('/api/tryon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error(j.error || 'The try-on service is busy. Try again shortly.');
  for (let i = 0; i < 45; i++) {
    await wait(2000);
    const s = await fetch(`/api/tryon/${j.id}`).then((x) => x.json()).catch(() => ({ status: 'working' }));
    if (s.status === 'completed') return s.image as string;
    if (s.status === 'failed') throw new Error(s.error || 'This try-on failed.');
  }
  throw new Error('The try-on took too long. Try again.');
}

const ORDER = [0, 1, 7, 2, 6, 3, 5, 4]; // front first, then round both ways to the back
const NAMES = ['Front', 'Front left', 'Left', 'Back left', 'Back', 'Back right', 'Right', 'Front right'];

export default function PhotoReal({ tee, jeans, label }: { tee?: string; jeans?: string; label: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [shots, setShotsState] = useState<ShotSet | null>(null);
  const [agree, setAgree] = useState(false);
  const [pics, setPics] = useState<(string | null)[]>([]);
  const [busy, setBusy] = useState<number[]>([]);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(0);
  const [spin, setSpin] = useState(false);
  const key = `look:${tee}:${jeans}`, run = useRef(0), drag = useRef<number | null>(null);

  useEffect(() => { fetch('/api/tryon').then((r) => r.json()).then((j) => setEnabled(!!j.enabled)).catch(() => setEnabled(false)); loadShots().then(setShotsState); }, []);
  useEffect(() => { setPics([]); setErr(''); setAt(0); run.current++; get<(string | null)[]>(key).then((p) => p && setPics(p)); }, [key]);
  const have = pics.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const haveKey = have.join();
  useEffect(() => { if (!spin || have.length < 2) return; const t = setInterval(() => setAt((a) => have[(have.indexOf(a) + 1) % have.length] ?? have[0]), 650); return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `have` is rebuilt each render; its contents are the key
  }, [spin, haveKey]);

  if (enabled === false || enabled === null) return null;
  async function make(which: number[]) {
    if (!shots || !tee || !jeans) return;
    const id = ++run.current; setErr('');
    await put('shots', shots); // kept on this device so they can come back and try other outfits
    const todo = which.filter((k) => shots.shots[k] && !pics[k]);
    setBusy(todo);
    const next = [...pics]; let failed = '';
    // three angles at a time: each is the tee, then the jeans over it
    for (let i = 0; i < todo.length; i += 3) {
      await Promise.all(todo.slice(i, i + 3).map(async (k) => {
        try {
          const top = await dress({ image: shots.shots[k]!, product: tee, category: 'tops' });
          next[k] = await dress({ image: top, product: jeans, category: 'bottoms' });
          await put(key, next); // saved as each angle arrives, so nothing finished is lost if they leave
          if (id === run.current) { setPics([...next]); if (k === which[0]) setAt(k); }
        } catch (e) { failed = (e as Error).message; }
        if (id === run.current) setBusy((b) => b.filter((x) => x !== k));
      }));
    }
    if (id !== run.current) return;
    if (failed) setErr(have.length || next.some(Boolean) ? `Some angles couldn't be dressed: ${failed}` : failed);
  }
  const forget = async () => { await clearAll(); setShots(null); setShotsState(null); setPics([]); };
  const turn = (d: number) => have.length && setAt((a) => have[(have.indexOf(a) + d + have.length) % have.length] ?? have[0]);

  return (
    <section className="mt-10 rounded-3xl border border-neutral-200 p-5 md:p-8" aria-labelledby="photoreal">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">AI photo try-on</p><h3 id="photoreal" className="mt-2 font-display text-2xl md:text-3xl">You, in this outfit.</h3></div>
        <p className="max-w-sm text-xs leading-relaxed text-neutral-500">Your own scan pictures, dressed in {label} by an AI try-on model. The 3D figure above shows how your size fits; this shows the look.</p>
      </div>
      {!shots ? (
        <p className="mt-5 rounded-2xl bg-neutral-50 p-4 text-sm text-neutral-600">This uses the pictures from the last step of the body scan (arms relaxed, one slow turn). Scan again to use it; your pictures stay on this device until you choose to send them.</p>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_300px]">
          <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-neutral-100 touch-pan-y select-none"
            onPointerDown={(e) => { drag.current = e.clientX; }} onPointerUp={(e) => { if (drag.current != null && Math.abs(e.clientX - drag.current) > 30) turn(e.clientX < drag.current ? 1 : -1); drag.current = null; }}>
            {pics[at] ? <img src={pics[at]!} alt={`You wearing ${label}, ${NAMES[at].toLowerCase()} view`} className="h-full w-full object-contain" draggable={false} />
              : <img src={shots.shots[at] ?? shots.shots.find(Boolean)!} alt="Your scan picture" className="h-full w-full object-contain opacity-40 grayscale" draggable={false} />}
            {busy.includes(at) && <div className="absolute inset-0 flex items-center justify-center"><span className="rounded-full bg-black/70 px-4 py-2 text-xs font-semibold text-white">Dressing you… about 20 seconds</span></div>}
            {have.length > 1 && <>
              <button type="button" onClick={() => turn(-1)} aria-label="Turn left" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/85 px-3 py-2 text-sm font-bold">‹</button>
              <button type="button" onClick={() => turn(1)} aria-label="Turn right" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/85 px-3 py-2 text-sm font-bold">›</button>
              <button type="button" onClick={() => setSpin((s) => !s)} aria-pressed={spin} className="absolute right-3 top-3 rounded-full bg-white/85 px-3 py-1.5 text-[11px] font-semibold">{spin ? 'Pause' : 'Spin 360°'}</button>
            </>}
            <span className="absolute left-3 top-3 rounded-full bg-white/85 px-3 py-1.5 text-[11px] font-semibold">{NAMES[at]}</span>
          </div>
          <div className="space-y-4 text-sm">
            {!pics.some(Boolean) && (
              <label className="flex gap-3 rounded-2xl bg-neutral-50 p-4 text-xs leading-relaxed text-neutral-700">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-black" />
                <span>Send my scan pictures to our try-on partner FASHN to dress them. They are deleted after processing and never used to train AI. Results are kept only on this device.</span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {!have.length && <button type="button" disabled={!agree || busy.length > 0} onClick={() => { const k = ORDER.find((i) => shots.shots[i])!; setAt(k); make([k]); }} className="btn disabled:opacity-40">See me in it</button>}
              {have.length > 0 && have.length < shots.shots.filter(Boolean).length && <button type="button" disabled={busy.length > 0} onClick={() => make(ORDER)} className="btn disabled:opacity-40">Make it 360°</button>}
            </div>
            {busy.length > 0 && <p aria-live="polite" className="text-xs text-neutral-500">Dressing {busy.length} {busy.length === 1 ? 'angle' : 'angles'}…</p>}
            {err && <p role="alert" className="text-xs text-red-600">{err}</p>}
            <p className="text-[11px] leading-relaxed text-neutral-500">AI pictures show the style and colour on you; creases and exact drape are the AI&apos;s best guess. For fit, trust the size and fit map.</p>
            <button type="button" onClick={forget} className="text-xs underline underline-offset-4">Delete my pictures from this device</button>
          </div>
        </div>
      )}
    </section>
  );
}
