import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { api, imgUrl, inr, Product } from '@/lib/api';
import { addOne } from '@/lib/cart';
import { Front, loadEngine, read, Side } from '@/lib/bodyscan';
import {
  Advice, advise, buildProfile, clearFit, Feel, FitProfile, forgetOldTryOn, HEIGHT, JEANS_CHART, jeansSize, jeansStyle,
  loadFit, Pick, plausible, saveFit, Scan, Shape, SIZES, TEE_CHART, teeSize, WEIGHT,
} from '@/lib/fit';
import { bodyShape } from '@/lib/style';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { BodyScan } from './body-scan';

const CM = 2.54;
const heading = 'font-display text-3xl md:text-4xl';

/** Two still photos instead of the live scan. Read on the device, never uploaded. */
@Component({
  selector: 'dv-fit-photos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #box class="card mt-6 md:p-8">
      <h2 [class]="heading">Use two photos</h2>
      <p class="mt-2 text-sm text-neutral-600">Head to toe, phone upright. They are read on your device and never uploaded.</p>
      <div class="mt-5 grid gap-4 sm:grid-cols-2">
        @for (v of views; track v) {
          <label class="flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed p-6 text-center transition focus-within:ring-2 focus-within:ring-brand-accent hover:border-neutral-900" [class]="got()[v] ? 'border-emerald-500 bg-emerald-50' : 'border-neutral-300'">
            <input type="file" accept="image/*" class="sr-only" (change)="pick(v, $any($event.target).files?.[0]); $any($event.target).value = ''" />
            <span class="font-semibold">{{ v === 'front' ? 'Front photo' : 'Side photo' }}</span>
            <span class="mt-1 text-sm text-neutral-500">{{ v === 'front' ? 'Arms slightly away from your sides' : 'Side-on, feet together, arms straight out in front' }}</span>
            <span aria-live="polite" class="mt-3 text-sm font-medium">{{ note()[v] ?? 'Choose photo' }}</span>
          </label>
        }
      </div>
      <div class="mt-6 flex flex-wrap gap-3">
        <button type="button" [disabled]="!got().front || !got().side" (click)="done.emit({ front: got().front!, side: got().side! })" class="btn">See my size</button>
        <button type="button" (click)="cancel.emit()" class="px-4 text-sm underline">Cancel</button>
      </div>
    </div>`,
})
export class FitPhotos implements OnInit {
  readonly done = output<Scan>();
  readonly cancel = output<void>();
  readonly heading = heading;
  readonly views = ['front', 'side'] as const;
  readonly got = signal<{ front?: Front; side?: Side }>({});
  readonly note = signal<Partial<Record<'front' | 'side', string>>>({});
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  ngOnInit() { setTimeout(() => this.box()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' })); }
  async pick(view: 'front' | 'side', file?: File) {
    if (!file) return;
    this.note.update((n) => ({ ...n, [view]: 'Reading your photo…' }));
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const r = read(await loadEngine(), img, view);
      this.got.update((g) => ({ ...g, [view]: r.ok ? r.sizes : undefined }));
      this.note.update((n) => ({ ...n, [view]: r.ok ? 'Looks good' : `${r.hint}, then pick another photo.` }));
    } catch (e: any) {
      this.note.update((n) => ({ ...n, [view]: e?.name === 'UnsupportedError' ? 'This browser is too old to read photos. Update it, or use Chrome, Safari or Firefox.' : "We couldn't read that photo. Try a JPG or PNG." }));
    } finally { URL.revokeObjectURL(url); }
  }
}

/** A suggested garment with the shopper's size already chosen, ready to add to the bag. */
@Component({
  selector: 'dv-fit-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @let p = a().product;
    <div class="flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200">
      <a [routerLink]="['/product', p.slug]" [queryParams]="size() ? { size: size() } : {}" class="group relative block aspect-[3/4] overflow-hidden bg-neutral-100">
        @if (p.imageUrl) { <img [src]="imgUrl(p.imageUrl)" [alt]="p.name" loading="lazy" class="h-full w-full object-cover transition duration-700 group-hover:scale-105" /> }
        @if (a().best) { <span class="absolute left-3 top-3 rounded-full bg-neutral-900 px-3 py-1.5 text-[10px] font-semibold text-white">Suits you</span> }
      </a>
      <div class="flex flex-1 flex-col p-4">
        <a [routerLink]="['/product', p.slug]" [queryParams]="size() ? { size: size() } : {}" class="text-sm font-semibold hover:underline">{{ p.name }}</a>
        <div class="mt-1 text-sm text-neutral-500">{{ inr(p.price) }}</div>
        <p class="mt-2 text-xs leading-relaxed text-neutral-600">{{ a().reason }}</p>
        <div class="mt-3 flex flex-wrap gap-1.5" role="radiogroup" [attr.aria-label]="'Size for ' + p.name">
          @for (x of p.variants; track x.id) {
            <button type="button" role="radio" [attr.aria-checked]="size() === x.size" [disabled]="!x.stock" (click)="size.set(x.size)"
              class="relative h-9 min-w-9 rounded-lg border-2 px-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-30" [class]="size() === x.size ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'">
              {{ x.size }}@if (x.size === a().pick.size) { <span class="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[#d9b676]" aria-label="your size"></span> }
            </button>
          }
        </div>
        <p class="mt-2 min-h-4 text-[11px] text-neutral-500">{{ note() }}</p>
        <button type="button" (click)="add()" [disabled]="busy() || !variant()" class="btn mt-auto h-11 w-full whitespace-nowrap px-2 text-[10px] tracking-[0.1em] sm:text-[11px]">{{ busy() ? 'Adding…' : variant() ? 'Add ' + variant()!.size + ' to bag' : 'Choose a size' }}</button>
      </div>
    </div>`,
})
export class FitCard implements OnInit {
  readonly a = input.required<Advice>();
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  readonly inr = inr; readonly imgUrl = imgUrl;
  readonly size = signal('');
  readonly busy = signal(false);
  readonly variant = computed(() => this.a().product.variants.find((v) => v.size === this.size()));
  private open = (s: string) => this.a().product.variants.some((v) => v.size === s && v.stock > 0);
  readonly note = computed(() => {
    const pick = this.a().pick.size, s = this.size();
    return !pick ? "We don't have your size in this style yet." : !this.open(pick) ? `Your size, ${pick}, is out of stock.` : s === pick ? `Size ${s} selected for you` : `Your scan suggests ${pick}`;
  });
  ngOnInit() { const s = this.a().pick.size; if (s && this.open(s)) this.size.set(s); }
  async add() {
    const u = this.auth.user(), v = this.variant();
    if (!u) { this.router.navigate(['/login'], { queryParams: { next: '/fit' } }); return; }
    if (u.role !== 'CUSTOMER') return this.toast.show('Only customer accounts can shop', 'err');
    if (!v) return this.toast.show('Please select a size', 'err');
    this.busy.set(true);
    try { await addOne(v.id); this.auth.refreshCart(); this.toast.show(`${this.a().product.name} (${v.size}) added to your bag`); }
    catch (e) { this.toast.show((e as Error).message, 'err'); } finally { this.busy.set(false); }
  }
}

/** Size, body shape, outfits, picks in the shopper's size, and a way into the fitting room with the size set. */
@Component({
  selector: 'dv-fit-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FitCard],
  template: `
    @let f = fit();
    <section class="mt-14 border-t border-neutral-200 pt-12">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div><p class="eyebrow">Your fit</p><h2 class="mt-3 font-display text-4xl md:text-5xl">Here's what will suit you.</h2></div>
        <button type="button" (click)="cleared.emit()" class="text-sm text-neutral-500 underline">Delete my measurements</button>
      </div>
      <div class="mt-8 grid gap-4 sm:grid-cols-2">
        @for (t of tiles(); track t.title) {
          <div class="flex items-center gap-6 rounded-3xl bg-neutral-950 p-6 text-white md:p-8">
            <span class="min-w-20 font-display text-7xl leading-none text-[#d9b676]">{{ t.pick.size ?? '–' }}</span>
            <div><div class="text-lg font-semibold">{{ t.title }}@if (t.pick.size) { · {{ t.style }} }</div>
              <p class="mt-1 text-sm text-white/70">@if (t.pick.size) { {{ t.why }}@if (t.pick.between) { You're close to size {{ t.pick.between }} too.} } @else { You're {{ t.pick.outside === 'small' ? 'below our smallest' : 'above our largest' }} size, so we'd rather not suggest one that won't fit. }</p></div>
          </div>
        }
      </div>
      <dl class="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-2xl bg-neutral-200 text-center">
        @for (k of girths; track k) { <div class="bg-white py-4"><dt class="text-xs capitalize text-neutral-500">{{ k }}</dt><dd class="mt-1 font-semibold">{{ f[k] }} cm <span class="font-normal text-neutral-400">({{ inches(f[k]) }}″)</span></dd></div> }
      </dl>
      <p class="mt-4 text-sm leading-relaxed text-neutral-600">
        {{ f.source === 'typed' ? 'This is a typical size for your height and weight. Scan with your camera for advice based on your own shape.' : f.sure ? 'Your scan and your height and weight agree.' : "Part of your scan didn't match your height and weight, so we leaned on those instead. Loose clothing is the usual cause: scan again in something fitted for a closer reading." }}
        For 4 in 5 people, these are within {{ f.err }} cm of a tape measure. Between two sizes? Compare with the size guide below.
      </p>

      <div class="mt-12 grid gap-6 rounded-3xl bg-[#f4f1ec] p-6 md:grid-cols-[1.1fr_1fr] md:p-10">
        <div>
          <p class="eyebrow">Your body shape</p>
          <h3 class="mt-3 font-display text-3xl md:text-4xl">{{ style().label }}</h3>
          <p class="mt-3 text-sm leading-relaxed text-neutral-700">{{ style().summary }}</p>
          <ul class="mt-5 space-y-2.5 text-sm text-neutral-800">@for (t of style().tips; track t) { <li class="flex gap-3"><span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-accent"></span>{{ t }}</li> }</ul>
          <p class="mt-4 text-sm text-neutral-600"><b class="text-neutral-900">Skip:</b> {{ style().avoid }}</p>
        </div>
        <div>
          <p class="text-xs font-bold uppercase tracking-[0.16em]">Outfits for your shape</p>
          <div class="mt-3 space-y-3">
            @for (o of style().outfits; track o.name) {
              <div class="rounded-2xl bg-white p-4 shadow-sm">
                <div class="flex items-start justify-between gap-3"><b class="text-sm">{{ o.name }}</b>
                  @if (teeFor(o.tee); as slug) { <a routerLink="/try-on" [queryParams]="{ product: slug, size: teeSize().size ?? 'M' }" class="shrink-0 text-xs font-semibold text-brand-accent underline underline-offset-4">Try the tee on</a> }
                </div>
                <p class="mt-1.5 text-xs leading-relaxed text-neutral-600">{{ o.why }}</p>
              </div>
            }
          </div>
        </div>
      </div>

      <div class="mt-12 flex flex-col items-start justify-between gap-5 rounded-3xl bg-neutral-950 p-6 text-white md:flex-row md:items-center md:p-10">
        <div><p class="text-xs font-bold uppercase tracking-[0.25em] text-[#d9b676]">Fitting room</p>
          <h3 class="mt-3 font-display text-3xl md:text-4xl">See your size on you, live.</h3>
          <p class="mt-2 max-w-md text-sm text-white/70">Open your camera and a 3D tee in size {{ teeSize().size ?? 'M' }} follows your body. Everything runs on this device: nothing is uploaded or stored.</p></div>
        <a routerLink="/try-on" [queryParams]="{ product: teeFor(style().outfits[0]?.tee) ?? null, size: teeSize().size ?? 'M' }" class="btn btn-gold shrink-0 px-8 py-4">Open the fitting room</a>
      </div>

      @if (list().length) {
        <h3 class="mt-12 font-display text-3xl">Picked for you, in your size</h3>
        <p class="mt-1 text-sm text-neutral-600">Your size is already selected. Change it if you like, then add to your bag.</p>
        <div class="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">@for (a of list(); track a.product.id) { <dv-fit-card [a]="a" /> }</div>
      }
    </section>`,
})
export class FitResults {
  readonly fit = input.required<FitProfile>();
  readonly products = input.required<Product[]>();
  readonly cleared = output<void>();
  readonly girths = ['chest', 'waist', 'hip'] as const;
  readonly list = computed(() => advise(this.products(), this.fit()));
  readonly style = computed(() => bodyShape(this.fit()));
  readonly teeSize = computed(() => teeSize(this.fit(), this.fit().feel));
  readonly tiles = computed(() => {
    const f = this.fit(), cut = jeansStyle(f); // from the measurements alone, so sizes show even if the products can't load
    const t: { title: string; style: string; pick: Pick; why: string }[] = [
      { title: 'T-shirts', style: 'Regular fit', pick: this.teeSize(), why: 'Sized to your chest, with normal ease through the body.' },
      { title: 'Jeans', style: cut.style === 'baggy' ? 'Baggy fit' : 'Straight fit', pick: jeansSize(f, f.feel, cut.style === 'baggy'), why: cut.why },
    ];
    return t;
  });
  inches = (cm: number) => Math.round(cm / CM);
  /** The shop's own tee for an outfit's colour key (e.g. "black" → dv-essential-tee-black), if it is in the catalogue. */
  teeFor(key?: string) { return key ? this.products().find((p) => p.category.slug === 't-shirts' && p.slug.endsWith(`-${key}`))?.slug ?? null : null; }
}

/** Find my size: height and weight, then the camera scan (or two photos, or neither). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, BodyScan, FitPhotos, FitResults],
  template: `
    <div class="mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-16">
      <div class="max-w-2xl">
        <p class="eyebrow">Fit scan</p>
        <h1 class="mt-3 font-display text-4xl leading-[1.05] md:text-6xl">Find your size in under a minute.</h1>
        <p class="mt-5 leading-relaxed text-neutral-600">Stand in front of your camera and we'll suggest the size and cut that suit you. The scan happens on your device: no photos or video are uploaded or saved.</p>
      </div>

      <div #start class="mt-10 grid gap-6 md:grid-cols-2 md:gap-10">
        <form class="card space-y-6 md:p-8" (ngSubmit)="open('scan')">
          <div>
            <div class="flex items-center justify-between">
              <label [attr.for]="unit() === 'cm' ? 'h-cm' : 'h-ft'" class="field-label">Your height</label>
              <button type="button" class="mb-1.5 text-xs font-semibold text-brand-accent underline" (click)="unit.set(unit() === 'cm' ? 'ft' : 'cm')">Use {{ unit() === 'cm' ? 'feet and inches' : 'cm' }}</button>
            </div>
            @if (unit() === 'cm') { <input id="h-cm" name="cm" class="input" inputmode="numeric" placeholder="e.g. 175 cm" [ngModel]="cm" (ngModelChange)="cm = num($event, 3)" /> }
            @else {
              <div class="grid grid-cols-2 gap-3">
                <input id="h-ft" name="ft" aria-label="Feet" class="input" inputmode="numeric" placeholder="Feet" [ngModel]="ft" (ngModelChange)="ft = num($event, 1)" />
                <input name="in" aria-label="Inches" class="input" inputmode="numeric" placeholder="Inches" [ngModel]="inch" (ngModelChange)="inch = num($event, 2)" />
              </div>
            }
            <p class="mt-2 text-xs text-neutral-500">The scan uses this as its ruler, so be as exact as you can.</p>
          </div>
          <div>
            <label for="kg" class="field-label">Your weight</label>
            <input id="kg" name="kg" class="input" inputmode="numeric" placeholder="e.g. 70 kg" [ngModel]="kg" (ngModelChange)="kg = num($event, 3)" />
          </div>
          <fieldset>
            <legend class="field-label">Body type <span class="font-normal normal-case tracking-normal text-neutral-400">(optional, improves accuracy)</span></legend>
            <div class="grid grid-cols-3 gap-2">
              @for (s of shapes; track s[1]) { <button type="button" [attr.aria-pressed]="shape() === s[0]" (click)="shape.set(s[0])" class="rounded-xl border-2 px-2 py-2.5 text-sm font-semibold transition" [class]="shape() === s[0] ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'">{{ s[1] }}</button> }
            </div>
          </fieldset>
          <fieldset>
            <legend class="field-label">How do you like your clothes to feel?</legend>
            <div class="grid grid-cols-3 gap-2">
              @for (v of feels; track v[0]) {
                <button type="button" [attr.aria-pressed]="feel() === v[0]" (click)="feel.set(v[0])" class="rounded-xl border-2 px-2 py-3 text-center transition" [class]="feel() === v[0] ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'">
                  <span class="block text-sm font-semibold">{{ v[1] }}</span><span class="mt-0.5 block text-[11px] leading-tight" [class]="feel() === v[0] ? 'text-white/70' : 'text-neutral-500'">{{ v[2] }}</span>
                </button>
              }
            </div>
          </fieldset>
          @if (err()) { <p role="alert" class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{{ err() }}</p> }
          <button type="submit" class="btn w-full">Start camera scan</button>
          <div class="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
            <button type="button" (click)="open('photos')" class="text-neutral-600 underline underline-offset-4 hover:text-black">Use two photos</button>
            <button type="button" (click)="skip()" class="text-neutral-600 underline underline-offset-4 hover:text-black">Skip the camera</button>
          </div>
        </form>
        <div class="rounded-2xl bg-[#f4f1ec] p-6 md:p-8">
          <h2 [class]="heading">For a good scan</h2>
          <ol class="mt-5 space-y-4 text-sm leading-relaxed text-neutral-700">
            @for (t of tips; track t; let i = $index) { <li class="flex gap-4"><span class="font-display text-2xl leading-none text-brand-accent">{{ i + 1 }}</span><span>{{ t }}</span></li> }
          </ol>
          <p class="mt-6 border-t border-black/10 pt-5 text-sm text-neutral-600">The front camera lets you scan alone, with spoken prompts. If someone can hold the phone, switch to the back camera.</p>
        </div>
      </div>

      @if (mode() === 'scan') { <dv-body-scan (closed)="mode.set('')" (photos)="mode.set('photos')" (done)="fromScan($event, 'scan')" /> }
      @if (mode() === 'photos') { <dv-fit-photos (done)="fromScan($event, 'photos')" (cancel)="mode.set('')" /> }

      <div #results class="scroll-mt-24">@if (fit(); as f) { <dv-fit-results [fit]="f" [products]="products()" (cleared)="clear()" /> }</div>

      <section id="size-guide" class="mt-16 scroll-mt-24 border-t border-neutral-200 pt-12">
        <h2 [class]="heading">Size guide</h2>
        <p class="mt-2 text-sm text-neutral-600">Body measurements in cm. Measure yourself, not your clothes.</p>
        <div class="mt-6 overflow-x-auto rounded-2xl border border-neutral-200">
          <table class="w-full min-w-[480px]">
            <thead><tr>@for (t of ['Size', 'Chest (tees)', 'Waist (jeans)', 'Hip (jeans)']; track t) { <th scope="col" class="bg-neutral-50 px-3 py-3 text-xs font-semibold text-neutral-600">{{ t }}</th> }</tr></thead>
            <tbody>
              @for (s of sizes; track s) {
                <tr><th scope="row" [class]="cell + ' font-bold'">{{ s }}</th><td [class]="cell">{{ range(tee[s].chest) }}</td><td [class]="cell">{{ range(jeans[s].waist) }}</td><td [class]="cell">{{ range(jeans[s].hip) }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>`,
})
export default class FitPage {
  readonly heading = heading;
  readonly shapes: [Shape, string][] = [['men', "Men's"], ['women', "Women's"], ['', 'Skip']];
  readonly feels: [Feel, string, string][] = [['fitted', 'Fitted', 'Close to the body'], ['regular', 'Regular', 'Everyday ease'], ['roomy', 'Roomy', 'Loose and relaxed']];
  readonly tips = ['Wear fitted clothes, like a vest and leggings or shorts. Loose ones make you look bigger than you are.', 'Stand your phone upright at waist height and step about 2.5 metres back, barefoot, in front of a plain wall in good light.', 'Face the camera and hold both arms straight out in front of you, at shoulder height.', 'When you hear the prompt, keep your arms out and turn slowly on the spot, all the way round. It takes about 15 seconds.'];
  readonly sizes = SIZES; readonly tee = TEE_CHART; readonly jeans = JEANS_CHART;
  readonly cell = 'border-t border-neutral-200 px-3 py-3 text-center text-sm';
  readonly unit = signal<'cm' | 'ft'>('cm');
  readonly feel = signal<Feel>('regular');
  readonly shape = signal<Shape>('');
  readonly err = signal('');
  readonly mode = signal<'' | 'scan' | 'photos'>('');
  readonly fit = signal<FitProfile | null>(null);
  readonly products = signal<Product[]>([]);
  private readonly start = viewChild<ElementRef<HTMLElement>>('start');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');
  cm = ''; ft = ''; inch = ''; kg = '';

  constructor() {
    forgetOldTryOn();
    const f = loadFit();
    if (f) { this.fit.set(f); this.cm = String(f.height); this.kg = String(f.weight); this.feel.set(f.feel); this.shape.set(f.shape); }
    api<{ items: Product[] }>('/products?limit=48').then((r) => this.products.set(r.items)).catch(() => {});
  }

  num = (v: string, n: number) => v.replace(/\D/g, '').slice(0, n);
  range = ([a, b]: [number, number]) => `${a}–${b}`;

  private base() {
    const height = this.unit() === 'cm' ? Number(this.cm) : Math.round((Number(this.ft) * 12 + Number(this.inch || 0)) * CM);
    const weight = Number(this.kg);
    const msg = !(height >= HEIGHT[0] && height <= HEIGHT[1]) ? `Enter your height, between ${HEIGHT[0]} and ${HEIGHT[1]} cm (4′7″ to 7′0″). Our sizes are for adults.`
      : !this.kg ? 'Enter your weight too. Together with your height it makes the scan far more accurate.'
      : !(weight >= WEIGHT[0] && weight <= WEIGHT[1]) ? `Enter a weight between ${WEIGHT[0]} and ${WEIGHT[1]} kg.` : '';
    this.err.set(msg);
    if (msg) { this.start()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' }); return null; }
    return { height, weight, feel: this.feel(), shape: this.shape() };
  }
  private finish(f: FitProfile) {
    this.mode.set('');
    if (!plausible(f)) return this.err.set("That scan didn't read clearly. Try again in fitted clothes, against a plain wall, with good light.");
    this.err.set(''); saveFit(f); this.fit.set(f);
    setTimeout(() => this.results()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  fromScan(scan: Scan, source: 'scan' | 'photos') { const b = this.base(); if (!b) return this.mode.set(''); this.finish(buildProfile(b, scan, source)); }
  skip() { const b = this.base(); if (b) this.finish(buildProfile(b, null, 'typed')); }
  open(m: 'scan' | 'photos') {
    if (!this.base()) return;
    // iPhone asks before sharing the motion sensor, which tells the scan how far the phone leans. It works without it too.
    const ask = (window as any).DeviceOrientationEvent?.requestPermission;
    if (m === 'scan' && typeof ask === 'function') ask.call((window as any).DeviceOrientationEvent).catch(() => {});
    this.mode.set(m); loadEngine().catch(() => {});
  }
  clear() { clearFit(); this.fit.set(null); this.start()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}
