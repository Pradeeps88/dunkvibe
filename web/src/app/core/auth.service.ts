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
      // Only a rejected session (401/403) signs the visitor out. A busy server (429) or a network blip gets one retry
      // and otherwise leaves the saved session alone, so a reload can pick it up again.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const u = await api<User>('/auth/me');
          this.user.set(u);
          if (u.role === 'CUSTOMER') this.refreshCart();
          return;
        } catch (e) {
          const status = (e as { status?: number }).status;
          if (status === 401 || status === 403) { clearToken(); return; }
          if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
        }
      }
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
