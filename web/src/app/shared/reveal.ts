import { Directive, ElementRef, OnDestroy, OnInit, inject, input } from '@angular/core';

/** Fades an element up the first time it scrolls into view. */
@Directive({ selector: '[dvReveal]', host: { class: 'reveal', '[style.transition-delay.ms]': 'dvReveal() || 0' } })
export class Reveal implements OnInit, OnDestroy {
  readonly dvReveal = input<number | ''>(0);
  private readonly el = inject(ElementRef<HTMLElement>);
  private io?: IntersectionObserver;
  ngOnInit() {
    const el = this.el.nativeElement;
    if (typeof IntersectionObserver === 'undefined') { el.classList.add('in'); return; }
    this.io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); this.io?.disconnect(); } }, { threshold: 0.12 });
    this.io.observe(el);
  }
  ngOnDestroy() { this.io?.disconnect(); }
}
