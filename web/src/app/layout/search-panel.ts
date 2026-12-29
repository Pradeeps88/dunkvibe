import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { api, imgUrl, inr, Product } from '@/lib/api';
import { taste } from '@/lib/taste';
import { Icon } from '../shared/icon';

const POPULAR = ['T-shirt', 'Jeans', 'Baggy', 'Black', 'Olive'];

/** The site's one search box: live suggestions as you type, Enter for all results. */
@Component({
  selector: 'dv-search-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, Icon],
  host: { '(document:keydown.escape)': 'open() && closed.emit()' },
  template: `
    <div class="overflow-hidden bg-white text-neutral-900 transition-all duration-300" [class]="open() ? 'max-h-[80vh] border-t border-neutral-100 opacity-100' : 'max-h-0 opacity-0'">
      <div class="mx-auto max-h-[80vh] max-w-2xl overflow-y-auto overscroll-contain px-4 py-5">
        <form (ngSubmit)="go(q())" role="search" class="relative">
          <dv-icon name="search" class="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input #box type="search" name="q" enterkeyhint="search" autocomplete="off" [ngModel]="q()" (ngModelChange)="type($event)"
            aria-label="Search products" placeholder="Search tees and jeans…" class="input input-search py-3.5 pl-12 pr-12 text-base [&::-webkit-search-cancel-button]:hidden" />
          @if (q()) {
            <button type="button" aria-label="Clear search" (click)="type(''); box.focus()" class="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-900"><dv-icon name="close" size="16" /></button>
          }
        </form>
        @if (q().trim().length < 2) {
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <span class="text-xs font-semibold uppercase tracking-[0.15em] text-neutral-400">Popular</span>
            @for (t of popular; track t) { <button type="button" (click)="go(t)" class="chip py-1.5 text-xs">{{ t }}</button> }
          </div>
        } @else if (hits() === null) {
          <div class="mt-4 space-y-2">@for (i of [0, 1, 2]; track i) { <div class="skeleton h-14"></div> }</div>
        } @else if (hits()!.length === 0) {
          <p class="mt-5 text-sm text-neutral-500">No products match “{{ q().trim() }}”. Try a different word, like
            <button type="button" (click)="go('jeans')" class="font-semibold text-brand-accent hover:underline">jeans</button> or
            <button type="button" (click)="go('tee')" class="font-semibold text-brand-accent hover:underline">tee</button>.</p>
        } @else {
          <div class="mt-4">
            <ul class="divide-y divide-neutral-100">
              @for (p of hits(); track p.id) {
                <li><a [routerLink]="['/product', p.slug]" (click)="closed.emit()" class="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-neutral-50">
                  <span class="h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-neutral-100">@if (p.imageUrl) { <img [src]="imgUrl(p.imageUrl)" alt="" class="h-full w-full object-cover" /> }</span>
                  <span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ p.name }}</span><span class="block text-xs text-neutral-500">{{ p.category.name }}</span></span>
                  <span class="text-sm font-semibold">{{ inr(p.price) }}</span>
                </a></li>
              }
            </ul>
            <button type="button" (click)="go(q())" class="btn-outline mt-4 w-full py-3 text-neutral-900 hover:bg-neutral-900 hover:text-white">See all {{ total() }} result{{ total() === 1 ? '' : 's' }}</button>
          </div>
        }
      </div>
    </div>`,
})
export class SearchPanel {
  readonly open = input(false);
  readonly closed = output<void>();
  private readonly router = inject(Router);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  readonly q = signal('');
  readonly hits = signal<Product[] | null>(null);
  readonly total = signal(0);
  readonly popular = POPULAR;
  readonly imgUrl = imgUrl;
  readonly inr = inr;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;

  constructor() {
    // focus when opened so phones show the keyboard
    effect(() => { if (this.open()) setTimeout(() => this.box().nativeElement.focus(), 60); });
  }

  type(v: string) {
    this.q.set(v);
    clearTimeout(this.timer);
    const term = v.trim(), mine = ++this.seq;
    if (term.length < 2) { this.hits.set(null); return; }
    this.timer = setTimeout(() => {
      api<{ items: Product[]; total: number }>(`/products?limit=5&q=${encodeURIComponent(term)}`)
        .then((r) => { if (mine === this.seq) { this.hits.set(r.items); this.total.set(r.total); } })
        .catch(() => mine === this.seq && this.hits.set([]));
    }, 220);
  }

  go(term: string) {
    const t = term.trim();
    if (!t) { this.box().nativeElement.focus(); return; }
    taste.search(t);
    this.closed.emit();
    this.router.navigate(['/shop'], { queryParams: { q: t } });
  }
}
