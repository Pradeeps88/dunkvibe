import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

const ABANDONED_CART_DELAY_MS = 24 * 60 * 60 * 1000;
const PAYMENT_FOLLOW_UP_DELAY_MS = 10 * 60 * 1000;
@Injectable()
export class RecoveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecoveryService.name);
  private workerTimer?: NodeJS.Timeout;
  private processing = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.RECOVERY_CALLS_ENABLED !== 'true') return;
    const missing = this.configurationIssues();
    if (missing.length) this.logger.error(`Recovery calls are enabled but missing configuration: ${missing.join(', ')}`);
    void this.processDueCalls();
    this.workerTimer = setInterval(() => void this.processDueCalls(), 60_000);
    this.workerTimer.unref();
  }

  onModuleDestroy() {
    if (this.workerTimer) clearInterval(this.workerTimer);
  }

  async setConsent(userId: string, enabled: boolean, phone?: string) {
    const normalizedPhone = enabled ? this.normalizePhone(phone ?? '') : null;
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        recoveryCallConsentAt: enabled ? new Date() : null,
        recoveryCallPhone: normalizedPhone,
      },
    });

    if (enabled) await this.scheduleAbandonedCart(userId);
    else {
      await this.prisma.recoveryCall.updateMany({
        where: { userId, status: { in: ['PENDING', 'PROCESSING'] } },
        data: { status: 'CANCELLED' },
      });
    }

    return { enabled };
  }

  getConsent(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { recoveryCallConsentAt: true, recoveryCallPhone: true, phone: true, paymentCallOptOutAt: true },
    }).then((user) => ({
      enabled: !!user.recoveryCallConsentAt,
      phone: user.recoveryCallPhone,
      paymentCalls: !user.paymentCallOptOutAt,
      accountPhone: user.phone,
    }));
  }

  /** Failed-payment help calls are on unless the customer turns them off. */
  async setPaymentCalls(userId: string, enabled: boolean) {
    await this.prisma.user.update({ where: { id: userId }, data: { paymentCallOptOutAt: enabled ? null : new Date() } });
    if (!enabled) {
      await this.prisma.recoveryCall.updateMany({
        where: { userId, type: 'PAYMENT_PENDING', status: { in: ['PENDING', 'PROCESSING'] } },
        data: { status: 'CANCELLED' },
      });
    }
    return { paymentCalls: enabled };
  }

  /** Number for failed-payment calls: the mobile number on the account (given at sign-up/login). */
  private paymentCallPhone(user: { phone: string | null; recoveryCallPhone: string | null }) {
    for (const p of [user.phone, user.recoveryCallPhone]) {
      if (!p) continue;
      try { return this.normalizePhone(p); } catch { /* try the next one */ }
    }
    return null;
  }

  /** A failed-payment call only goes ahead while the payment is still failed and the order's products are still in the cart. */
  private async paymentCallEligible(call: { userId: string; orderId: string | null }) {
    if (!call.orderId) return false;
    const order = await this.prisma.order.findUnique({
      where: { id: call.orderId },
      select: { status: true, paymentStatus: true, items: { select: { variantId: true } } },
    });
    if (!order || order.status !== 'PENDING_PAYMENT' || order.paymentStatus !== 'FAILED') return false;
    const inCart = await this.prisma.cartItem.count({
      where: { userId: call.userId, variantId: { in: order.items.map((i) => i.variantId) } },
    });
    return inCart > 0;
  }

  async scheduleAbandonedCart(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { recoveryCallConsentAt: true, recoveryCallPhone: true },
    });
    await this.prisma.recoveryCall.updateMany({
      where: { userId, type: 'ABANDONED_CART', status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'CANCELLED' },
    });
    if (!user?.recoveryCallConsentAt || !user.recoveryCallPhone) return;

    const cart = await this.prisma.cartItem.findMany({
      where: { userId },
      select: { updatedAt: true },
    });
    if (!cart.length) return;

    const pendingPayment = await this.prisma.order.findFirst({
      where: { userId, status: 'PENDING_PAYMENT', paymentStatus: { in: ['PENDING', 'FAILED'] } },
      select: { id: true },
    });
    if (pendingPayment) return;

    const lastCartUpdate = Math.max(...cart.map((item) => item.updatedAt.getTime()));
    const scheduledAt = new Date(Math.max(Date.now(), lastCartUpdate) + ABANDONED_CART_DELAY_MS);
    await this.prisma.recoveryCall.upsert({
      where: { dedupeKey: `cart:${userId}:${lastCartUpdate}` },
      create: {
        dedupeKey: `cart:${userId}:${lastCartUpdate}`,
        userId,
        type: 'ABANDONED_CART',
        phone: user.recoveryCallPhone,
        scheduledAt,
      },
      update: { phone: user.recoveryCallPhone, scheduledAt },
    });
  }

  async schedulePaymentFollowUp(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { user: { select: { phone: true, recoveryCallPhone: true, paymentCallOptOutAt: true } } },
    });
    if (!order || order.user.paymentCallOptOutAt) return;
    const phone = this.paymentCallPhone(order.user);
    if (!phone) return;

    const scheduledAt = new Date(Date.now() + PAYMENT_FOLLOW_UP_DELAY_MS);
    const existing = await this.prisma.recoveryCall.findFirst({
      where: { orderId, type: 'PAYMENT_PENDING' },
    });
    if (existing) {
      if (existing.status === 'PENDING') {
        await this.prisma.recoveryCall.update({
          where: { id: existing.id },
          data: { phone, scheduledAt },
        });
      }
      return;
    }

    await this.prisma.recoveryCall.create({
      data: {
        dedupeKey: `payment:${orderId}`,
        userId: order.userId,
        orderId,
        type: 'PAYMENT_PENDING',
        phone,
        scheduledAt,
      },
    });
  }

  async cancelOrderFollowUp(orderId: string) {
    await this.prisma.recoveryCall.updateMany({
      where: { orderId, type: 'PAYMENT_PENDING', status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'CANCELLED' },
    });
  }

  createStreamUrl(callId: string) {
    const rawUrl = process.env.EXOTEL_STREAM_URL;
    const secret = process.env.RECOVERY_STREAM_SECRET;
    if (!rawUrl || !secret) throw new Error('EXOTEL_STREAM_URL and RECOVERY_STREAM_SECRET are required');
    const url = new URL(rawUrl);
    if (url.protocol !== 'wss:') throw new Error('EXOTEL_STREAM_URL must use wss://');
    const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
    const signature = this.streamSignature(callId, expiresAt, secret);
    url.searchParams.set('sample-rate', '24000');
    url.searchParams.set('call_id', callId);
    url.searchParams.set('expires_at', String(expiresAt));
    url.searchParams.set('signature', signature);
    return url.toString();
  }

  async verifyStreamCall(callId: string, expiresAt: number, signature: string) {
    const secret = process.env.RECOVERY_STREAM_SECRET;
    if (!secret || !Number.isSafeInteger(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) return null;
    const expected = Buffer.from(this.streamSignature(callId, expiresAt, secret), 'hex');
    const received = Buffer.from(signature, 'hex');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;

    const call = await this.prisma.recoveryCall.findUnique({
      where: { id: callId },
      include: {
        user: { select: { recoveryCallConsentAt: true, recoveryCallPhone: true, phone: true, paymentCallOptOutAt: true } },
        order: { select: { orderNo: true, total: true, status: true, paymentStatus: true, items: { select: { productName: true } } } },
      },
    });
    if (!call || !['PROCESSING', 'DISPATCHED'].includes(call.status)) return null;
    if (!(await this.stillAllowed(call))) return null;
    const cartProductNames = call.type === 'ABANDONED_CART'
      ? (await this.prisma.cartItem.findMany({
          where: { userId: call.userId },
          include: { variant: { include: { product: { select: { name: true } } } } },
        })).map((item) => item.variant.product.name)
      : [];
    const claimed = await this.prisma.recoveryCall.updateMany({
      where: { id: callId, status: call.status },
      data: { status: 'CONNECTED' },
    });
    if (!claimed.count) return null;
    return { ...call, cartProductNames };
  }

  async optOut(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { recoveryCallConsentAt: null, recoveryCallPhone: null, paymentCallOptOutAt: new Date() },
    });
    await this.prisma.recoveryCall.updateMany({
      where: { userId, status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'CANCELLED' },
    });
  }

  async processDueCalls() {
    if (this.processing || process.env.RECOVERY_CALLS_ENABLED !== 'true' || this.configurationIssues().length) return;
    this.processing = true;
    try {
      const dueCalls = await this.prisma.recoveryCall.findMany({
        where: { status: 'PENDING', scheduledAt: { lte: new Date() } },
        orderBy: { scheduledAt: 'asc' },
        take: 10,
      });
      for (const dueCall of dueCalls) await this.dispatchIfDue(dueCall.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown recovery worker error';
      this.logger.error(`Could not process recovery calls: ${message}`);
    } finally {
      this.processing = false;
    }
  }

  normalizePhone(phone: string) {
    const digits = phone.replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
    if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
    throw new Error('Recovery call phone must be a valid Indian mobile number');
  }

  private async dispatchIfDue(id: string) {
    const claimed = await this.prisma.recoveryCall.updateMany({
      where: { id, status: 'PENDING', scheduledAt: { lte: new Date() } },
      data: { status: 'PROCESSING', errorMessage: null },
    });
    if (!claimed.count) return;

    const call = await this.prisma.recoveryCall.findUnique({
      where: { id },
      include: { user: { select: { recoveryCallConsentAt: true, recoveryCallPhone: true, phone: true, paymentCallOptOutAt: true } } },
    });
    if (!call) return;

    if (!(await this.stillAllowed(call))) {
      await this.prisma.recoveryCall.update({ where: { id }, data: { status: 'CANCELLED' } });
      return;
    }

    try {
      const exotelCallSid = await this.placeExotelCall(call.phone, id);
      const dispatched = await this.prisma.recoveryCall.updateMany({
        where: { id, status: 'PROCESSING' },
        data: { status: 'DISPATCHED', exotelCallSid },
      });
      if (!dispatched.count) {
        await this.prisma.recoveryCall.updateMany({
          where: { id, status: 'CONNECTED' },
          data: { exotelCallSid },
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Exotel error';
      this.logger.error(`Recovery call ${id} could not be dispatched: ${message}`);
      await this.prisma.recoveryCall.update({
        where: { id },
        data: { status: 'FAILED', errorMessage: message.slice(0, 500) },
      });
    }
  }

  /** Re-checked right before dialling and again when the call connects. */
  private async stillAllowed(call: {
    type: string; userId: string; orderId: string | null; phone: string; createdAt: Date;
    user: { recoveryCallConsentAt: Date | null; recoveryCallPhone: string | null; phone: string | null; paymentCallOptOutAt: Date | null };
  }) {
    if (call.type === 'PAYMENT_PENDING')
      return !call.user.paymentCallOptOutAt && this.paymentCallPhone(call.user) === call.phone && (await this.paymentCallEligible(call));
    if (call.type === 'ABANDONED_CART')
      return !!call.user.recoveryCallConsentAt && call.user.recoveryCallPhone === call.phone && (await this.cartIsStillAbandoned(call.userId, call.createdAt));
    return false;
  }

  private async cartIsStillAbandoned(userId: string, callCreatedAt: Date) {
    const cart = await this.prisma.cartItem.findMany({
      where: { userId },
      select: { updatedAt: true },
    });
    if (!cart.length) return false;
    const latestCartUpdate = Math.max(...cart.map((item) => item.updatedAt.getTime()));
    return latestCartUpdate <= callCreatedAt.getTime() &&
      latestCartUpdate + ABANDONED_CART_DELAY_MS <= Date.now();
  }

  private async placeExotelCall(phone: string, callId: string) {
    const accountSid = process.env.EXOTEL_ACCOUNT_SID!;
    const apiKey = process.env.EXOTEL_API_KEY!;
    const apiToken = process.env.EXOTEL_API_TOKEN!;
    const callerId = process.env.EXOTEL_CALLER_ID!;
    const host = process.env.EXOTEL_HOST || 'api.in.exotel.com';
    const url = new URL(`https://${host}/v1/Accounts/${encodeURIComponent(accountSid)}/Calls/connect.json`);
    const params = new URLSearchParams({
      From: phone,
      CallerId: callerId,
      StreamUrl: this.createStreamUrl(callId),
      StreamType: 'bidirectional',
      CallType: 'trans',
      TimeLimit: '300',
    });
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${apiToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await response.json().catch(() => null) as { Call?: { Sid?: string }; RestException?: { Message?: string } } | null;
    const callSid = payload?.Call?.Sid;
    if (!response.ok || !callSid) {
      throw new Error(payload?.RestException?.Message || `Exotel call request failed (${response.status})`);
    }
    return callSid;
  }

  private streamSignature(callId: string, expiresAt: number, secret: string) {
    return createHmac('sha256', secret).update(`${callId}:${expiresAt}`).digest('hex');
  }

  private configurationIssues() {
    const required = [
      'EXOTEL_ACCOUNT_SID',
      'EXOTEL_API_KEY',
      'EXOTEL_API_TOKEN',
      'EXOTEL_CALLER_ID',
      'EXOTEL_STREAM_URL',
      'OPENAI_API_KEY',
      'RECOVERY_STREAM_SECRET',
    ];
    const missing = required.filter((key) => !process.env[key]);
    const host = process.env.EXOTEL_HOST || 'api.in.exotel.com';
    if (!['api.in.exotel.com', 'api.exotel.com'].includes(host)) missing.push('EXOTEL_HOST (must be api.in.exotel.com or api.exotel.com)');
    if (process.env.EXOTEL_STREAM_URL && !process.env.EXOTEL_STREAM_URL.startsWith('wss://')) missing.push('EXOTEL_STREAM_URL (must use wss://)');
    return missing;
  }
}
