import { Routes } from '@angular/router';
import { roleGuard } from './core/guards';

const T = (t: string) => `${t} · DUNK VIBES`;

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home'), title: 'DUNK VIBES | Wear Your Vibe' },
  { path: 'shop', loadComponent: () => import('./pages/shop'), title: T('Shop') },
  { path: 'product/:slug', loadComponent: () => import('./pages/product') },
  { path: 'try-on', loadComponent: () => import('./fitting-room/fitting-room'), title: T('Fitting room') },
  { path: 'login', loadComponent: () => import('./pages/login'), title: T('Sign in') },
  { path: 'admin/login', loadComponent: () => import('./pages/login'), data: { portal: 'ADMIN' }, title: T('Admin sign in') },
  { path: 'cart', loadComponent: () => import('./pages/cart'), canActivate: [roleGuard('CUSTOMER')], title: T('Your bag') },
  { path: 'privacy', loadComponent: () => import('./pages/privacy'), title: T('Privacy') },
  { path: '**', loadComponent: () => import('./pages/not-found'), title: T('Not found') },
];
