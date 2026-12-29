import { Pipe, PipeTransform, inject } from '@angular/core';
import { Router, UrlTree } from '@angular/router';

/** Lets a routerLink take a plain href with a query string: [routerLink]="'/shop?category=jeans' | url". */
@Pipe({ name: 'url' })
export class UrlPipe implements PipeTransform {
  private readonly router = inject(Router);
  transform(href: string): UrlTree { return this.router.parseUrl(href); }
}
