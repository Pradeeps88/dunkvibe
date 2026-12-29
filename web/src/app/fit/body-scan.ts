import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, output, signal, viewChild } from '@angular/core';
import { fromTurn, loadEngine, read, Turn, turnCover } from '@/lib/bodyscan';
import type { Scan } from '@/lib/fit';
import { lockScroll } from '../core/scroll-lock';
import { Icon } from '../shared/icon';

const STEADY = 6; // good frames in a row before the countdown starts

const why = (e: any) =>
  e?.name === 'UnsupportedError' ? 'This browser is too old for the camera scan. Update it, or open this page in Chrome, Safari or Firefox. You can also skip the camera and use your height and weight.'
  : e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'Camera access is off. Allow it in your browser settings, or use photos instead.'
  : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? "We couldn't find a camera on this device. You can use photos instead."
  : e?.name === 'NotReadableError' ? 'Another app is using your camera. Close it and try again.'
  : "The scan couldn't start. Check your connection and try again, or use photos instead.";

/** Full-screen camera scan: face the camera, then one slow turn. Spoken prompts. Frames are read on the device and never leave it. */
@Component({
  selector: 'dv-body-scan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '(document:keydown.escape)': 'closed.emit()', '(window:deviceorientation)': 'orient($event)' },
  template: `
    <div role="dialog" aria-modal="true" aria-label="Body scan" class="fixed inset-0 z-[100] bg-black text-white">
      <video #video muted playsinline autoplay class="absolute inset-0 h-full w-full object-contain" [class.-scale-x-100]="facing() === 'user'"></video>
      <div class="pointer-events-none absolute inset-3 rounded-[2rem] border-2 transition-colors duration-300" [class]="good() ? 'border-emerald-400' : 'border-white/35'"></div>
      @if (!error() && stage() === 'ready') {
        <svg viewBox="0 0 100 220" aria-hidden="true" class="pointer-events-none absolute left-1/2 top-1/2 h-[70%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-300" [class]="good() ? 'opacity-0' : 'opacity-40'" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="4 4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M50 6c9 0 13 7 13 15s-5 16-13 16-13-8-13-16S41 6 50 6zM43 37v6c-9 3-15 4-17 10-2 8 0 24 7 52l-4 105h16l5-88 5 88h16l-4-105c7-28 9-44 7-52-2-6-8-7-17-10v-6" />
          <circle cx="32" cy="58" r="7" /><circle cx="68" cy="58" r="7" />
        </svg>
      }
      @if (!error() && stage() !== 'ready') {
        <div class="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2" aria-hidden="true">
          <svg viewBox="0 0 100 100" class="h-28 w-28 drop-shadow-lg">
            <circle cx="50" cy="50" r="42" fill="rgba(0,0,0,.45)" stroke="rgba(255,255,255,.25)" stroke-width="7" />
            <circle cx="50" cy="50" r="42" fill="none" stroke="#34d399" stroke-width="7" stroke-linecap="round" [attr.stroke-dasharray]="cover() * 264 + ' 264'" transform="rotate(-90 50 50)" class="transition-[stroke-dasharray] duration-300" />
            <path d="M36 44a16 16 0 1 1 2 14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" /><path d="M30 38l6 7 7-5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <p class="mt-2 text-center text-sm font-semibold">{{ round(cover() * 100) }}%</p>
        </div>
      }
      <div class="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-6 [padding-top:max(1.5rem,env(safe-area-inset-top))]">
        <div class="flex flex-wrap items-center gap-2">
          <div class="rounded-full bg-black/55 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] backdrop-blur">{{ stage() === 'ready' ? '1 of 2 · Face the camera' : '2 of 2 · Turn slowly' }}</div>
          <div role="status" class="flex items-center gap-2 rounded-full bg-black/55 px-3 py-2 text-[11px] font-semibold backdrop-blur"><span class="h-2 w-2 rounded-full" [class]="live() ? 'animate-pulse bg-red-500' : 'bg-neutral-500'"></span>{{ live() ? 'Camera on · stays on this device' : 'Camera off' }}</div>
        </div>
        <button type="button" (click)="closed.emit()" aria-label="Close scan" [class]="pill + ' w-11 !px-0'"><dv-icon name="close" /></button>
      </div>
      @if (count() > 0) { <div class="pointer-events-none absolute inset-0 flex animate-pop items-center justify-center font-display text-[9rem] leading-none drop-shadow-2xl">{{ count() }}</div> }
      <div class="absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 p-6 text-center [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))]">
        @if (error()) {
          <div class="max-w-sm rounded-3xl bg-white p-6 text-neutral-900">
            <p class="text-sm leading-relaxed">{{ error() }}</p>
            <div class="mt-5 flex flex-wrap justify-center gap-2"><button type="button" (click)="start()" class="btn">Try again</button><button type="button" (click)="photos.emit()" class="btn-outline hover:bg-neutral-900 hover:text-white">Use photos</button></div>
          </div>
        } @else {
          <p aria-live="polite" class="max-w-md rounded-2xl px-5 py-3 text-lg font-semibold backdrop-blur" [class]="good() ? 'bg-emerald-500/85' : 'bg-black/60'">{{ hint() }}</p>
          <div class="flex flex-wrap justify-center gap-2">
            <button type="button" (click)="flip()" [class]="pill">Use {{ facing() === 'user' ? 'back' : 'front' }} camera</button>
            <button type="button" (click)="toggleVoice()" [attr.aria-pressed]="voice()" [class]="pill">Voice {{ voice() ? 'on' : 'off' }}</button>
          </div>
        }
      </div>
    </div>`,
})
export class BodyScan implements OnDestroy {
  readonly done = output<Scan>();
  readonly closed = output<void>();
  readonly photos = output<void>();
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  readonly facing = signal<'user' | 'environment'>('user');
  readonly stage = signal<'ready' | 'turning'>('ready');
  readonly cover = signal(0);
  readonly hint = signal('Getting the scanner ready…');
  readonly good = signal(false);
  readonly count = signal(0);
  readonly error = signal('');
  readonly voice = signal(true);
  readonly live = signal(false);
  readonly round = Math.round;
  readonly pill = 'flex h-11 items-center justify-center gap-2 rounded-full bg-black/55 px-4 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/75';
  private run = 0;
  private stream: MediaStream | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private tilt = 0; // how far the camera points up or down (phones), so the scan can undo the stretch of a leaning phone
  private said = { text: '', at: 0 };
  private readonly unlock = lockScroll();

  constructor() { afterNextRender(() => this.start()); }

  orient(e: DeviceOrientationEvent) {
    if (e.beta == null || e.gamma == null) return;
    const up = Math.asin(Math.max(-1, Math.min(1, Math.cos((e.beta * Math.PI) / 180) * Math.cos((e.gamma * Math.PI) / 180))));
    this.tilt = this.facing() === 'user' ? up : -up;
  }
  flip() { this.facing.update((f) => (f === 'user' ? 'environment' : 'user')); this.start(); }
  toggleVoice() { this.voice.update((v) => !v); if (!this.voice() && 'speechSynthesis' in window) speechSynthesis.cancel(); }

  private say(text: string, force = false) {
    if (!this.voice() || !('speechSynthesis' in window)) return;
    const now = Date.now();
    if (!force && (now - this.said.at < 3500 || (text === this.said.text && now - this.said.at < 9000))) return;
    this.said = { text, at: now };
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.rate = 1.02; speechSynthesis.speak(u);
  }

  private stop() {
    this.run++; clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.live.set(false);
    const v = this.video().nativeElement; v.srcObject = null;
  }

  async start() {
    this.stop();
    const run = this.run, alive = () => run === this.run;
    this.error.set(''); this.good.set(false); this.count.set(0); this.stage.set('ready'); this.cover.set(0); this.hint.set('Getting the scanner ready…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: this.facing() }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (!alive()) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream; this.live.set(true);
      const v = this.video().nativeElement; v.srcObject = stream; await v.play();
      const pose = await loadEngine(); if (!alive()) return;
      this.say('Stand back so your whole body is in the frame. Face the camera and hold both arms straight out in front.', true);
      // Stage 1: facing the camera, steady, with a countdown. Stage 2: one slow turn all the way round.
      let steady = 0, startedAt = 0, shown = 0, turning = 0, lastPhi = -1, lastAt = 0;
      const frames: Turn[] = [];
      const reset = () => { steady = 0; startedAt = 0; shown = 0; this.count.set(0); };
      const finish = () => { this.stop(); this.say('All done.', true); this.done.emit(fromTurn(frames)); };
      const tick = () => {
        if (!alive()) return;
        if (document.hidden) { reset(); this.timer = setTimeout(tick, 400); return; }
        const lean = Math.abs(this.tilt) > 0.44; // more than about 25 degrees
        let r: ReturnType<typeof read>;
        try { r = lean ? ({ ok: false, hint: 'Stand your phone more upright' } as ReturnType<typeof read>) : read(pose, v, 'turn', this.tilt); }
        catch { r = { ok: false, hint: 'Hold on…' } as ReturnType<typeof read>; }
        const t = r.ok ? (r.sizes as Turn) : null;
        if (!turning) {
          const facingUs = !!t && t.phi < 20 && !t.away;
          if (facingUs) steady++; else { if (startedAt) this.say(r.ok ? 'Face the camera' : r.hint, true); reset(); }
          this.good.set(facingUs); this.hint.set(startedAt ? 'Hold still' : r.ok && !facingUs ? 'Face the camera' : r.hint);
          if (!r.ok && !startedAt) this.say(r.hint);
          if (!startedAt && steady >= STEADY) { startedAt = performance.now(); this.say('Perfect. Hold still.', true); }
          if (startedAt) {
            const left = 3 - Math.floor((performance.now() - startedAt) / 1000);
            if (left > 0 && left !== shown) { shown = left; this.count.set(left); }
            if (left <= 0) {
              this.count.set(0); turning = performance.now(); this.stage.set('turning'); this.hint.set('Now turn slowly all the way round');
              this.say('Now, keeping your arms out in front, turn slowly all the way round.', true);
            }
          }
          this.timer = setTimeout(tick, 60); return;
        }
        // Turning: keep every clear frame. Too quick a turn leaves gaps and blurs the outline.
        const now = performance.now();
        if (t) {
          if (lastPhi >= 0 && now - lastAt < 250 && Math.abs(t.phi - lastPhi) > 22) this.say('Slower, please.');
          lastPhi = t.phi; lastAt = now; frames.push(t);
        } else this.say(r.hint);
        const c = turnCover(frames); this.cover.set(c); this.good.set(!!t);
        this.hint.set(t ? (c < 0.5 ? 'Keep turning, slowly' : c < 1 ? 'Nearly there, keep going' : 'Done!') : r.hint);
        const secs = (now - turning) / 1000;
        if ((c >= 1 && frames.length >= 30) || (secs > 15 && c >= 0.75) || (secs > 30 && c >= 0.6)) return finish();
        if (secs > 50) { this.stop(); this.error.set("We couldn't see you from every side. Try again, turning slowly with your arms out in front, or use photos instead."); return; }
        this.timer = setTimeout(tick, 60);
      };
      tick();
    } catch (e) { if (alive()) { this.stop(); this.error.set(why(e)); } }
  }

  ngOnDestroy() { this.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); this.unlock(); }
}
