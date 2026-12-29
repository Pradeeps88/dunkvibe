import { ChangeDetectionStrategy, Component, ElementRef, input, signal, viewChild } from '@angular/core';
import { imgUrl, uploadImage } from '@/lib/api';
import { Icon } from './icon';

/** Click or drop an image: it is uploaded and the stored URL handed to `upload` (which may save it and return a promise). */
@Component({
  selector: 'dv-image-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <button type="button" (click)="file.click()" (dragover)="$event.preventDefault(); drag.set(true)" (dragleave)="drag.set(false)" (drop)="drop($event)"
      class="group relative block w-full overflow-hidden rounded-xl border-2 border-dashed bg-neutral-50 transition" [class]="aspect() + (drag() ? ' border-neutral-900 bg-neutral-100' : ' border-neutral-300 hover:border-neutral-900')">
      @if (value()) { <img [src]="url(value())" alt="" class="absolute inset-0 h-full w-full object-cover" /> }
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-xs font-semibold transition" [class]="value() ? 'bg-black/55 text-white opacity-0 group-hover:opacity-100' : 'text-neutral-500'">
        @if (busy()) { <span class="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent"></span> }
        @else { <dv-icon name="upload" size="22" stroke="1.6" />{{ value() ? 'Replace image' : label() }}<span class="font-normal opacity-70">JPG, PNG, WEBP · max 5 MB</span> }
      </div>
    </button>
    <input #file type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden (change)="handle($any($event.target).files?.[0])" />
    @if (err()) { <p class="mt-1 text-xs text-red-600">{{ err() }}</p> }`,
})
export class ImageUpload {
  readonly value = input<string | null | undefined>('');
  readonly aspect = input('aspect-[3/4]');
  readonly label = input('Upload image');
  readonly upload = input.required<(url: string) => unknown>();
  private readonly fileEl = viewChild<ElementRef<HTMLInputElement>>("file");
  readonly busy = signal(false);
  readonly drag = signal(false);
  readonly err = signal('');
  readonly url = imgUrl;

  drop(e: DragEvent) { e.preventDefault(); this.drag.set(false); this.handle(e.dataTransfer?.files[0]); }
  async handle(f?: File) {
    if (!f) return;
    this.err.set(''); this.busy.set(true);
    try { await this.upload()(await uploadImage(f)); }
    catch (e) { this.err.set((e as Error).message); }
    finally { this.busy.set(false); const el = this.fileEl()?.nativeElement; if (el) el.value = ''; }
  }
}
