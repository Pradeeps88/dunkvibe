import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from './layout/header';
import { Footer } from './layout/footer';
import { ToastOutlet } from './layout/toast-outlet';

@Component({
  selector: 'dv-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Header, Footer, ToastOutlet],
  template: `<dv-header /><main id="main" class="min-h-[60vh]"><router-outlet /></main><dv-footer /><dv-toast-outlet />`,
})
export class App {}
