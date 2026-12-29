import { Injectable, signal } from '@angular/core';

export type Toast = { msg: string; type: 'ok' | 'err'; id: number };

/** One short message at a time at the bottom of the screen. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly current = signal<Toast | null>(null);

  show(msg: string, type: 'ok' | 'err' = 'ok') {
    const id = Date.now();
    this.current.set({ msg, type, id });
    setTimeout(() => { if (this.current()?.id === id) this.current.set(null); }, 2800);
  }
}
