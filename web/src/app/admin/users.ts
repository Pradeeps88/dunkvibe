import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { api, User } from '@/lib/api';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';

type Row = User & { isActive: boolean; createdAt: string };
const blank = () => ({ name: '', email: '', password: '', role: 'ADMIN' });

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, Icon],
  template: `
    <div class="space-y-6">
      <form (ngSubmit)="create()" class="card grid gap-3 md:grid-cols-5">
        <input class="input" name="name" placeholder="Name" aria-label="Name" [(ngModel)]="f.name" required />
        <input class="input" name="email" type="email" placeholder="Email" aria-label="Email" [(ngModel)]="f.email" required />
        <input class="input" name="password" type="password" autocomplete="new-password" placeholder="Temp password (8+)" aria-label="Temporary password" minlength="8" [(ngModel)]="f.password" required />
        <select class="input" name="role" aria-label="Role" [(ngModel)]="f.role"><option value="ADMIN">ADMIN</option><option value="CUSTOMER">CUSTOMER</option></select>
        <button class="btn-pill"><span class="btn-pill-icon spin"><dv-icon name="plus" /></span>Add user</button>
      </form>
      <div class="card overflow-x-auto">
        <div class="mb-3 flex items-center justify-between gap-3"><h2 class="text-lg font-bold">Users</h2>
          <select class="input max-w-[160px]" aria-label="Filter by role" [value]="role()" (change)="setRole($any($event.target).value)"><option value="">All roles</option><option value="CUSTOMER">CUSTOMER</option><option value="ADMIN">ADMIN</option></select>
        </div>
        <table class="w-full min-w-[640px]">
          <thead><tr><th class="th">Name</th><th class="th">Email</th><th class="th">Joined</th><th class="th">Role</th><th class="th">Status</th><th class="th"></th></tr></thead>
          <tbody>
            @for (u of users(); track u.id) {
              @let me = u.id === auth.user()?.id;
              <tr>
                <td class="td">{{ u.name }}@if (me) { <span class="ml-1 text-xs text-neutral-400">(you)</span> }</td><td class="td">{{ u.email }}</td><td class="td text-xs">{{ u.createdAt | date: 'mediumDate' }}</td>
                <td class="td"><select class="rounded border px-1 text-xs" [attr.aria-label]="u.name + ' role'" [value]="u.role" [disabled]="me" (change)="patch(u.id, { role: $any($event.target).value })"><option value="CUSTOMER">CUSTOMER</option><option value="ADMIN">ADMIN</option></select></td>
                <td class="td">{{ u.isActive ? 'Active' : 'Disabled' }}</td>
                <td class="td">@if (!me) { <button class="text-xs underline" (click)="patch(u.id, { isActive: !u.isActive })">{{ u.isActive ? 'Disable' : 'Enable' }}</button> }</td>
              </tr>
            } @empty { <tr><td colspan="6" class="td text-neutral-500">Loading…</td></tr> }
          </tbody>
        </table>
      </div>
    </div>`,
})
export default class AdminUsers {
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly users = signal<Row[]>([]);
  readonly role = signal('');
  f = blank();
  constructor() { this.load(); }
  setRole(r: string) { this.role.set(r); this.load(); }
  private load() { api<Row[]>(`/users${this.role() ? `?role=${this.role()}` : ''}`).then((u) => this.users.set(u)).catch((e: Error) => this.toast.show(e.message, 'err')); }
  async create() {
    try { await api('/users', { method: 'POST', body: JSON.stringify(this.f) }); this.f = blank(); this.toast.show('User added'); this.load(); }
    catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
  async patch(id: string, data: object) {
    try { await api(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); this.load(); } catch (e) { this.toast.show((e as Error).message, 'err'); this.load(); }
  }
}
