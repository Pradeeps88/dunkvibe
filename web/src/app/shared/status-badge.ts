import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const C: Record<string, string> = {
  PLACED: 'bg-blue-100 text-blue-700', CONFIRMED: 'bg-indigo-100 text-indigo-700', SHIPPED: 'bg-amber-100 text-amber-700',
  DELIVERED: 'bg-green-100 text-green-700', CANCELLED: 'bg-red-100 text-red-700',
};

@Component({
  selector: 'dv-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="cls()">{{ s() }}</span>`,
})
export class StatusBadge { readonly s = input.required<string>(); readonly cls = computed(() => C[this.s()] ?? 'bg-neutral-100'); }
