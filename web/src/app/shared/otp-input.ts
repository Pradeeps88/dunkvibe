import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, model, viewChildren } from '@angular/core';

/** Six one-digit boxes for an emailed code: typing moves on, Backspace moves back, pasting fills them all. */
@Component({
  selector: 'dv-otp-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex justify-between gap-2" (paste)="paste($event)">
      @for (d of value(); track $index; let i = $index) {
        <input #box [value]="d" inputmode="numeric" maxlength="1" [attr.autocomplete]="i === 0 ? 'one-time-code' : 'off'" [attr.aria-label]="'Digit ' + (i + 1)"
          (input)="set(i, $any($event.target).value)" (keydown)="key(i, $event)"
          class="h-14 w-12 rounded-xl border-2 text-center text-xl font-semibold outline-none transition focus:border-black sm:w-14" [class]="d ? 'border-neutral-900' : 'border-neutral-200'" />
      }
    </div>`,
})
export class OtpInput {
  readonly value = model<string[]>(Array(6).fill(''));
  readonly autofocus = input(false);
  private readonly boxes = viewChildren<ElementRef<HTMLInputElement>>('box');

  constructor() { afterNextRender(() => { if (this.autofocus()) this.focus(0); }); }

  focus(i: number) { this.boxes()[i]?.nativeElement.focus(); }
  set(i: number, v: string) {
    const d = v.replace(/\D/g, '').slice(-1), n = [...this.value()];
    n[i] = d; this.value.set(n);
    const el = this.boxes()[i]?.nativeElement; if (el) el.value = d;
    if (d && i < 5) this.focus(i + 1);
  }
  key(i: number, e: KeyboardEvent) {
    if (e.key === 'Backspace' && !this.value()[i] && i > 0) this.focus(i - 1);
    if (e.key === 'ArrowLeft' && i > 0) this.focus(i - 1);
    if (e.key === 'ArrowRight' && i < 5) this.focus(i + 1);
  }
  paste(e: ClipboardEvent) {
    const d = (e.clipboardData?.getData('text') ?? '').replace(/\D/g, '').slice(0, 6);
    if (!d) return;
    e.preventDefault();
    this.value.set([...d.padEnd(6, ' ')].map((c) => c.trim()));
    this.focus(Math.min(d.length, 5));
  }
}

/** 0–4: length 8+, a letter, a digit, a symbol. Sign-up and reset need 3. */
export const strength = (pw: string) => [/.{8,}/, /[A-Za-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
export const STRENGTH_COLOURS = ['bg-red-400', 'bg-amber-400', 'bg-yellow-400', 'bg-green-500'];
