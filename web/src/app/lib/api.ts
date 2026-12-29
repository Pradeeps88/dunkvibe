import { env } from '../../environments/env';

/** The store API (Spring Boot), set at build time from DV_API_URL (scripts/env.mjs). */
export const API = env.apiUrl;

export type Role = 'CUSTOMER' | 'ADMIN';
export interface MasterItem { id: string; type: string; name: string; value?: string | null; sortOrder: number; isActive: boolean }
export interface User { id: string; name: string; email: string; role: Role }
export interface Address {
  id: string; label: string; fullName: string; phone: string; line1: string; line2?: string | null; landmark?: string | null;
  city: string; state: string; pincode: string; isDefault: boolean;
}
export interface PaymentMethod {
  id: string; type: 'UPI' | 'CARD'; upiId?: string | null; cardBrand?: string | null; cardLast4?: string | null;
  cardExpiry?: string | null; nameOnCard?: string | null; isDefault: boolean;
}
export interface Variant { id: string; size: string; stock: number; sku: string }
export interface Category { id: string; name: string; slug: string; sortOrder?: number; isActive?: boolean; _count?: { products: number }; products?: { imageUrl: string | null }[] }
export interface Product {
  id: string; name: string; slug: string; description: string; price: number; mrp: number;
  color: string; imageUrl?: string | null; fabric?: string | null; fit?: string | null; isActive: boolean; isFeatured: boolean;
  category: Category; variants: Variant[];
}
export interface OrderItem { id: string; productName: string; size: string; price: number; quantity: number; variant?: { product: { name: string; slug: string; imageUrl: string | null; color: string } } }
export interface Order {
  id: string; orderNo: string; status: string; subtotal: number; shipping: number; total: number;
  paymentMode: string; paymentStatus?: string; address: string; city: string; pincode: string; phone: string; createdAt: string;
  items: OrderItem[]; user?: { name: string; email: string };
}

// "Remember me" keeps the token in localStorage (30 days); otherwise sessionStorage (cleared when the browser closes).
export function getToken() { return typeof window === 'undefined' ? null : localStorage.getItem('dv_token') ?? sessionStorage.getItem('dv_token'); }
export function setToken(token: string, remember: boolean) {
  clearToken(); (remember ? localStorage : sessionStorage).setItem('dv_token', token);
}
export function clearToken() { localStorage.removeItem('dv_token'); sessionStorage.removeItem('dv_token'); }

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...opts.headers },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    throw Object.assign(new Error(msg || `Request failed (${res.status})`), { status: res.status });
  }
  return data as T;
}

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

// Uploaded files live on the API server (/uploads/...); bundled images are served by the web app.
export const API_ORIGIN = API.replace(/\/api\/?$/, '');
export const imgUrl = (u?: string | null) => (!u ? '' : u.startsWith('/uploads/') ? `${API_ORIGIN}${u}` : u);

export async function uploadImage(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Image must be under 5 MB');
  const body = new FormData();
  body.append('file', file);
  const res = await fetch(`${API}/manage/uploads`, { method: 'POST', body, headers: { Authorization: `Bearer ${getToken()}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Upload failed');
  return data.url as string;
}
