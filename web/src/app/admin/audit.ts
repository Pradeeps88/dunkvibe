import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { api } from '@/lib/api';

type Log = { id: string; createdAt: string; action: string; entity: string; entityId?: string | null; user: { name: string; role: string } };

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <div class="card overflow-x-auto"><h2 class="mb-3 text-lg font-bold">Audit log</h2>
      <table class="w-full min-w-[560px]">
        <thead><tr><th class="th">When</th><th class="th">Who</th><th class="th">Action</th><th class="th">Entity</th></tr></thead>
        <tbody>
          @for (l of logs(); track l.id) { <tr><td class="td">{{ l.createdAt | date: 'medium' }}</td><td class="td">{{ l.user.name }} ({{ l.user.role }})</td><td class="td">{{ l.action }}</td><td class="td text-xs">{{ l.entity }} {{ l.entityId }}</td></tr> }
          @empty { <tr><td colspan="4" class="td text-neutral-500">{{ loaded() ? 'Nothing logged yet.' : 'Loading…' }}</td></tr> }
        </tbody>
      </table>
    </div>`,
})
export default class AdminAudit {
  readonly logs = signal<Log[]>([]);
  readonly loaded = signal(false);
  constructor() { api<Log[]>('/admin/audit').then((l) => this.logs.set(l)).catch(() => {}).finally(() => this.loaded.set(true)); }
}
