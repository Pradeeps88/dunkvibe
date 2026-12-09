'use client';
import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { api, clearToken, getToken, Role, setToken, User } from './api';

interface AuthCtx {
  user: User | null; ready: boolean; cartCount: number;
  login: (email: string, password: string, portal: Role, rememberMe?: boolean) => Promise<User>;
  register: (d: { name: string; email: string; password: string; phone: string; otp: string }) => Promise<User>;
  logout: () => void; refreshCart: () => void; refreshUser: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [cartCount, setCartCount] = useState(0);

  const refreshCart = useCallback(() => {
    api<any[]>('/cart').then((c) => setCartCount(c.reduce((s, i) => s + i.quantity, 0))).catch(() => setCartCount(0));
  }, []);

  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    api<User>('/auth/me')
      .then((u) => { setUser(u); if (u.role === 'CUSTOMER') refreshCart(); })
      .catch(() => clearToken())
      .finally(() => setReady(true));
  }, [refreshCart]);

  const save = (r: { accessToken: string; user: User }, remember = true) => {
    setToken(r.accessToken, remember); setUser(r.user);
    if (r.user.role === 'CUSTOMER') refreshCart();
    return r.user;
  };
  const login = async (email: string, password: string, portal: Role, rememberMe = false) =>
    save(await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, portal, rememberMe }) }), rememberMe);
  const register = async (d: { name: string; email: string; password: string; phone: string; otp: string }) =>
    save(await api('/auth/register', { method: 'POST', body: JSON.stringify(d) }));
  const refreshUser = async () => { setUser(await api<User>('/auth/me')); };
  const logout = () => { clearToken(); setUser(null); setCartCount(0); };

  return <Ctx.Provider value={{ user, ready, cartCount, login, register, logout, refreshCart, refreshUser }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
