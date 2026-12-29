import { ChangeDetectionStrategy, Component, OnDestroy, output } from '@angular/core';
import { lockScroll } from '../core/scroll-lock';

/** Bottom sheet on phones, centred card on larger screens. Locks page scroll while open; Escape or the backdrop closes it. */
@Component({
  selector: 'dv-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" (click)="closed.emit()">
      <div role="dialog" aria-modal="true" (click)="$event.stopPropagation()"
        class="max-h-[92vh] w-full max-w-lg animate-fade-up overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 shadow-2xl [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))] supports-[height:100dvh]:max-h-[92dvh] sm:rounded-3xl sm:[padding-bottom:1.5rem]">
        <ng-content />
      </div>
    </div>`,
})
export class Modal implements OnDestroy {
  readonly closed = output<void>();
  private readonly unlock = lockScroll();
  ngOnDestroy() { this.unlock(); }
}
