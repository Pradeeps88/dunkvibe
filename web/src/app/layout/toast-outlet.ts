import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'dv-toast-outlet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (toast.current(); as t) {
      <div role="status" aria-live="polite" class="fixed bottom-28 left-1/2 z-[100] flex animate-toast items-center gap-3 rounded-full px-6 py-3 text-sm font-medium text-white shadow-2xl md:bottom-6"
        [class.bg-red-600]="t.type === 'err'" [class.bg-neutral-900]="t.type !== 'err'">
        <span class="flex h-5 w-5 items-center justify-center rounded-full text-xs" [class.bg-white/20]="t.type === 'err'" [class.bg-brand-accent]="t.type !== 'err'">{{ t.type === 'err' ? '!' : '✓' }}</span>
        {{ t.msg }}
      </div>
    }`,
})
export class ToastOutlet { readonly toast = inject(ToastService); }
