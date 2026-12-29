import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Role } from '@/lib/api';
import { AuthService } from './auth.service';

const LOGIN: Record<Role, string> = { CUSTOMER: '/login', ADMIN: '/admin/login' };

/** Each area admits only its own role; anyone else goes to that area's sign-in. */
export const roleGuard = (role: Role): CanActivateFn => async () => {
  const auth = inject(AuthService), router = inject(Router);
  await auth.whenReady();
  return auth.user()?.role === role ? true : router.parseUrl(LOGIN[role]);
};
