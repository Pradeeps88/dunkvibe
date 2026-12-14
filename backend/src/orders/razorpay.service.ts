import { Injectable, ServiceUnavailableException, BadGatewayException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

/** Minimal Razorpay client using its REST API (no SDK needed). */
@Injectable()
export class RazorpayService {
  private get keyId() { return process.env.RAZORPAY_KEY_ID || ''; }
  private get secret() { return process.env.RAZORPAY_KEY_SECRET || ''; }

  get enabled() { return !!(this.keyId && this.secret); }
  get publicKey() { return this.keyId; }
  /** PAYMENT_DEMO=true with no keys: run the whole prepaid flow with a simulated gateway (no money moves). */
  get demo() { return !this.enabled && process.env.PAYMENT_DEMO === 'true'; }

  /** amountInr is whole rupees; Razorpay wants paise. */
  async createOrder(amountInr: number, receipt: string): Promise<{ id: string; amount: number; currency: string }> {
    if (!this.enabled) throw new ServiceUnavailableException('Online payment is not configured yet. Please choose Cash on delivery.');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + Buffer.from(`${this.keyId}:${this.secret}`).toString('base64'),
      },
      body: JSON.stringify({ amount: amountInr * 100, currency: 'INR', receipt }),
    });
    if (!res.ok) throw new BadGatewayException('Could not start payment. Please try again.');
    return res.json() as any;
  }

  /** Verifies the checkout signature: HMAC_SHA256(order_id|payment_id, secret). */
  verify(orderId: string, paymentId: string, signature: string) {
    const expected = createHmac('sha256', this.secret).update(`${orderId}|${paymentId}`).digest('hex');
    const a = Buffer.from(expected), b = Buffer.from(signature || '');
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
