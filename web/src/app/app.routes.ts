import { Routes } from '@angular/router';
import { roleGuard } from './core/guards';

const T = (t: string) => `${t} · DUNK VIBES`;

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home'), title: 'DUNK VIBES | Wear Your Vibe' },
  { path: 'shop', loadComponent: () => import('./pages/shop'), title: T('Shop') },
  { path: 'product/:slug', loadComponent: () => import('./pages/product') },
  { path: 'try-on', loadComponent: () => import('./fitting-room/fitting-room'), title: T('Fitting room') },
  { path: 'fit', loadComponent: () => import('./fit/fit'), title: T('Find my size') },
  { path: 'wishlist', loadComponent: () => import('./pages/wishlist'), title: T('Wishlist') },
  { path: 'login', loadComponent: () => import('./pages/login'), title: T('Sign in') },
  { path: 'register', loadComponent: () => import('./pages/register'), title: T('Create account') },
  { path: 'forgot-password', loadComponent: () => import('./pages/forgot-password'), title: T('Reset password') },
  { path: 'cart', loadComponent: () => import('./pages/cart'), canActivate: [roleGuard('CUSTOMER')], title: T('Your bag') },
  { path: 'checkout', loadComponent: () => import('./pages/checkout'), canActivate: [roleGuard('CUSTOMER')], title: T('Checkout') },
  {
    path: 'account', loadComponent: () => import('./account/shell'), canActivate: [roleGuard('CUSTOMER')],
    children: [
      { path: '', loadComponent: () => import('./account/orders'), title: T('My orders') },
      { path: 'profile', loadComponent: () => import('./account/profile'), title: T('My profile') },
      { path: 'addresses', loadComponent: () => import('./account/addresses'), title: T('Saved addresses') },
      { path: 'payments', loadComponent: () => import('./account/payments'), title: T('Payment methods') },
      { path: 'settings', loadComponent: () => import('./account/settings'), title: T('Settings') },
    ],
  },
  { path: 'admin/login', loadComponent: () => import('./pages/login'), data: { portal: 'ADMIN' }, title: T('Admin sign in') },
  {
    path: 'admin', loadComponent: () => import('./admin/shell'), canActivate: [roleGuard('ADMIN')],
    children: [
      { path: '', loadComponent: () => import('./admin/dashboard'), title: T('Admin') },
      { path: 'orders', loadComponent: () => import('./admin/orders'), title: T('Orders') },
      { path: 'products', loadComponent: () => import('./admin/products'), title: T('Products') },
      { path: 'products/new', loadComponent: () => import('./admin/new-product'), title: T('Add product') },
      { path: 'masters', loadComponent: () => import('./admin/masters').then((m) => m.MastersIndex), title: T('Masters') },
      { path: 'masters/:type', loadComponent: () => import('./admin/masters').then((m) => m.MasterManager), title: T('Masters') },
      { path: 'website', loadComponent: () => import('./admin/website'), title: T('Website images') },
      { path: 'users', loadComponent: () => import('./admin/users'), title: T('Users') },
      { path: 'audit', loadComponent: () => import('./admin/audit'), title: T('Audit log') },
    ],
  },
  { path: 'privacy', loadComponent: () => import('./pages/privacy'), title: T('Privacy') },
  { path: '**', loadComponent: () => import('./pages/not-found'), title: T('Not found') },
];
