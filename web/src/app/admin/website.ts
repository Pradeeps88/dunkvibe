import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { api } from '@/lib/api';
import { ToastService } from '../core/toast.service';
import { ImageUpload } from '../shared/image-upload';

const SLOTS: [string, string, string, string][] = [
  ['hero', 'Home hero', 'Full-screen campaign image at the top of the home page. Landscape, 2000px+ wide.', 'aspect-[16/9]'],
  ['story', 'Brand story', 'Portrait image next to “Less noise. Better basics.”', 'aspect-[4/5]'],
  ['lookbook', 'Lookbook banner', 'Wide banner image behind “Everyday, elevated.”', 'aspect-[16/9]'],
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ImageUpload],
  template: `
    <div class="grid gap-6 md:grid-cols-3">
      @for (s of slots; track s[0]) {
        <div class="card">
          <h3 class="font-semibold">{{ s[1] }}</h3>
          <p class="mb-4 mt-1 text-xs text-neutral-500">{{ s[2] }}</p>
          <dv-image-upload [value]="site()[s[0]]" [aspect]="s[3]" [upload]="savers[s[0]]" />
        </div>
      }
      <p class="text-xs text-neutral-500 md:col-span-3">Changes go live on the home page immediately. Product photos are managed under <b>Products</b>.</p>
    </div>`,
})
export default class AdminWebsite {
  private readonly toast = inject(ToastService);
  readonly slots = SLOTS;
  readonly site = signal<Record<string, string>>({});
  readonly savers = Object.fromEntries(SLOTS.map(([key]) => [key, (url: string) => this.save(key, url)]));
  constructor() { api<Record<string, string>>('/site').then((s) => this.site.set(s)).catch(() => {}); }
  async save(key: string, value: string) {
    try { this.site.set(await api<Record<string, string>>('/manage/site', { method: 'PATCH', body: JSON.stringify({ key, value }) })); this.toast.show('Website image updated'); }
    catch (e) { this.toast.show((e as Error).message, 'err'); }
  }
}
