import { Injectable, computed, signal } from '@angular/core';
import { api, clearToken, getToken, Role, setToken, User } from '@/lib/api';

type Session = { accessToken: string; user: User };

/** Who is signed in, and the cart count in the header. Signals, so every view updates on its own. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<User | null>(null);
  readonly ready = signal(false);
  readonly cartCount = signal(0);
  readonly isCustomer = computed(() => this.user()?.role === 'CUSTOMER');
  private readyPromise: Promise<void>;

  constructor() {
    this.readyPromise = (async () => {
      if (!getToken()) return;
      try {
        const u = await api<User>('/auth/me');
        this.user.set(u);
        if (u.role === 'CUSTOMER') this.refreshCart();
      } catch { clearToken(); }
    })().finally(() => this.ready.set(true));
  }

  /** Resolves once the saved session has been checked (route guards wait on it). */
  whenReady() { return this.readyPromise; }

  refreshCart() {
    api<{ quantity: number }[]>('/cart').then((c) => this.cartCount.set(c.reduce((s, i) => s + i.quantity, 0))).catch(() => this.cartCount.set(0));
  }

  private save(r: Session, remember = true) {
    setToken(r.accessToken, remember);
    this.user.set(r.user);
    if (r.user.role === 'CUSTOMER') this.refreshCart();
    return r.user;
  }

  async login(email: string, password: string, portal: Role, rememberMe = false) {
    return this.save(await api<Session>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, portal, rememberMe }) }), rememberMe);
  }

  async register(d: { name: string; email: string; password: string; phone: string; otp: string }) {
    return this.save(await api<Session>('/auth/register', { method: 'POST', body: JSON.stringify(d) }));
  }

  async refreshUser() { this.user.set(await api<User>('/auth/me')); }

  logout() { clearToken(); this.user.set(null); this.cartCount.set(0); }
}
