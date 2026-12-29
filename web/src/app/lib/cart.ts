// Adds one of a size to the signed-in shopper's cart, the same way the product page does: the cart API keeps one
// line per size, so the line is set to its current quantity plus one.
import { api } from './api';

export async function addOne(variantId: string): Promise<void> {
  const cart = await api<{ variantId: string; quantity: number }[]>('/cart');
  const existing = cart.find((c) => c.variantId === variantId)?.quantity ?? 0;
  await api('/cart', { method: 'POST', body: JSON.stringify({ variantId, quantity: existing + 1 }) });
}
