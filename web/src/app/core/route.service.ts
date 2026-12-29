import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Current path (without query) and query params as signals. */
@Injectable({ providedIn: 'root' })
export class RouteService {
  private readonly router = inject(Router);
  readonly path = signal('/');
  readonly url = signal('/');

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const path = e.urlAfterRedirects.split(/[?#]/)[0] || '/', moved = path !== this.path();
      this.url.set(e.urlAfterRedirects);
      this.path.set(path);
      // a new page starts at the top; changing only filters or options on the same page keeps the scroll position
      if (moved && !e.urlAfterRedirects.includes('#')) window.scrollTo(0, 0);
    });
  }
}
