import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsIn, IsString, Matches, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { AuditService } from '../common/audit.service';
import { RazorpayService } from './razorpay.service';
import { RecoveryService } from '../recovery/recovery.service';

class CheckoutDto {
  @IsString() @MinLength(5) address!: string;
  @IsString() city!: string;
  @Matches(/^\d{6}$/, { message: 'Pincode must be 6 digits' }) pincode!: string;
  @Matches(/^(?:\+?91)?[6-9]\d{9}$/, { message: 'Enter a valid Indian mobile number' }) phone!: string;
  @IsIn(['COD', 'PREPAID']) paymentMode!: string;
}
const STATUSES = ['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
class StatusDto { @IsIn(STATUSES) status!: string; }
class VerifyDto {
  @IsString() razorpay_order_id!: string;
  @IsString() razorpay_payment_id!: string;
  @IsString() razorpay_signature!: string;
}

const FREE_SHIPPING_ABOVE = 999;
const SHIPPING_FEE = 79;

@Controller('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrdersController {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private razorpay: RazorpayService,
    private recovery: RecoveryService,
  ) {}

  @Roles('CUSTOMER')
  @Post() async checkout(@Body() dto: CheckoutDto, @CurrentUser() me: AuthUser) {
    const prepaid = dto.paymentMode === 'PREPAID';
    if (prepaid && !this.razorpay.enabled && !this.razorpay.demo) throw new BadRequestException('Online payment is not configured yet. Please choose Cash on delivery.');
    const order = await this.prisma.$transaction(async (tx) => {
      const cart = await tx.cartItem.findMany({ where: { userId: me.id }, include: { variant: { include: { product: true } } } });
      if (!cart.length) throw new BadRequestException('Cart is empty');
      for (const c of cart) {
        // Atomic conditional decrement prevents overselling under concurrency.
        const res = await tx.variant.updateMany({
          where: { id: c.variantId, stock: { gte: c.quantity } },
          data: { stock: { decrement: c.quantity } },
        });
        if (res.count === 0) throw new BadRequestException(`${c.variant.product.name} (${c.variant.size}) is out of stock`);
      }
      const subtotal = cart.reduce((s, c) => s + c.variant.product.price * c.quantity, 0);
      const shipping = subtotal >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE;
      const order = await tx.order.create({
        data: {
          ...dto, userId: me.id, subtotal, shipping, total: subtotal + shipping,
          // Prepaid orders hold stock but only become PLACED once payment is verified.
          status: prepaid ? 'PENDING_PAYMENT' : 'PLACED',
          paymentStatus: prepaid ? 'PENDING' : 'NA',
          orderNo: `DV${Date.now().toString().slice(-8)}${Math.floor(Math.random() * 90 + 10)}`,
          items: { create: cart.map((c) => ({
            variantId: c.variantId, productName: c.variant.product.name, size: c.variant.size,
            price: c.variant.product.price, quantity: c.quantity,
          })) },
        },
        include: { items: true },
      });
      await tx.recoveryCall.updateMany({
        where: { userId: me.id, type: 'ABANDONED_CART', status: { in: ['PENDING', 'PROCESSING'] } },
        data: { status: 'CANCELLED' },
      });
      if (prepaid) {
        const consent = await tx.user.findUnique({
          where: { id: me.id },
          select: { recoveryCallConsentAt: true, recoveryCallPhone: true },
        });
        if (consent?.recoveryCallConsentAt && consent.recoveryCallPhone) {
          await tx.recoveryCall.create({
            data: {
              dedupeKey: `payment:${order.id}`,
              userId: me.id,
              orderId: order.id,
              type: 'PAYMENT_PENDING',
              phone: consent.recoveryCallPhone,
              scheduledAt: new Date(Date.now() + 10 * 60 * 1000),
            },
          });
        }
      }
      if (!prepaid) await tx.cartItem.deleteMany({ where: { userId: me.id } });
      return order;
    });
    if (!prepaid) return order;

    if (this.razorpay.demo) {
      const gatewayOrderId = `demo_${order.orderNo}`;
      await this.prisma.order.update({ where: { id: order.id }, data: { gatewayOrderId } });
      return { ...order, payment: { demo: true, key: '', gatewayOrderId, amount: order.total * 100, currency: 'INR' } };
    }

    try {
      const rp = await this.razorpay.createOrder(order.total, order.orderNo);
      await this.prisma.order.update({ where: { id: order.id }, data: { gatewayOrderId: rp.id } });
      return { ...order, payment: { key: this.razorpay.publicKey, gatewayOrderId: rp.id, amount: rp.amount, currency: rp.currency } };
    } catch (e) {
      await this.setStatus(order.id, 'CANCELLED', order.status); // release reserved stock
      await this.prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'FAILED' } });
      throw e;
    }
  }

  @Roles('CUSTOMER')
  @Post('mine/:id/verify-payment') async verifyPayment(@Param('id') id: string, @Body() dto: VerifyDto, @CurrentUser() me: AuthUser) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException();
    if (o.userId !== me.id) throw new ForbiddenException();
    if (o.paymentStatus === 'PAID') return o;
    if (o.status !== 'PENDING_PAYMENT' || o.gatewayOrderId !== dto.razorpay_order_id) throw new BadRequestException('Payment does not match this order');
    if (!this.razorpay.verify(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      throw new BadRequestException('Payment verification failed');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { userId: me.id } });
      await tx.recoveryCall.updateMany({
        where: { orderId: id, type: 'PAYMENT_PENDING', status: { in: ['PENDING', 'PROCESSING'] } },
        data: { status: 'CANCELLED' },
      });
      return tx.order.update({ where: { id }, data: { status: 'PLACED', paymentStatus: 'PAID', gatewayPaymentId: dto.razorpay_payment_id }, include: { items: true } });
    });
  }

  /** Demo-mode stand-in for the gateway callback; refused whenever real Razorpay keys are configured. */
  @Roles('CUSTOMER')
  @Post('mine/:id/demo-pay') async demoPay(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    if (!this.razorpay.demo) throw new BadRequestException('Demo payments are disabled');
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException();
    if (o.userId !== me.id) throw new ForbiddenException();
    if (o.paymentStatus === 'PAID') return o;
    if (o.status !== 'PENDING_PAYMENT') throw new BadRequestException('This order is not awaiting payment');
    return this.prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { userId: me.id } });
      return tx.order.update({ where: { id }, data: { status: 'PLACED', paymentStatus: 'PAID', gatewayPaymentId: `demo_pay_${Date.now()}` }, include: { items: true } });
    });
  }

  @Roles('CUSTOMER')
  @Post('mine/:id/payment-failed')
  async paymentFailed(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException();
    if (order.userId !== me.id) throw new ForbiddenException();
    if (order.paymentStatus === 'PAID') return order;
    if (order.status !== 'PENDING_PAYMENT') throw new BadRequestException('This payment is no longer pending');
    await this.prisma.order.update({ where: { id }, data: { paymentStatus: 'FAILED' } });
    await this.recovery.schedulePaymentFollowUp(id);
    return { ok: true };
  }

  @Roles('CUSTOMER')
  @Get('mine') mine(@CurrentUser() me: AuthUser) {
    return this.prisma.order.findMany({
      where: { userId: me.id },
      // Include the product's image, slug and colour so the orders page can show a thumbnail.
      include: { items: { include: { variant: { select: { product: { select: { name: true, slug: true, imageUrl: true, color: true } } } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Roles('CUSTOMER')
  @Patch('mine/:id/cancel') async cancelMine(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException();
    if (o.userId !== me.id) throw new ForbiddenException();
    if (!['PENDING_PAYMENT', 'PLACED', 'CONFIRMED'].includes(o.status)) throw new BadRequestException('Order can no longer be cancelled');
    if (o.status === 'PENDING_PAYMENT') await this.prisma.order.update({ where: { id }, data: { paymentStatus: 'FAILED' } });
    const result = await this.setStatus(id, 'CANCELLED', o.status);
    await this.recovery.cancelOrderFollowUp(id);
    return result;
  }

  @Roles('ADMIN')
  @Get() all(@Query('status') status?: string) {
    return this.prisma.order.findMany({
      where: status ? { status } : {},
      include: { items: true, user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
  }

  @Roles('ADMIN')
  @Patch(':id/status') async status(@Param('id') id: string, @Body() dto: StatusDto, @CurrentUser() me: AuthUser) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException();
    if (['DELIVERED', 'CANCELLED'].includes(o.status)) throw new BadRequestException(`Order is already ${o.status}`);
    const updated = await this.setStatus(id, dto.status, o.status);
    if (dto.status === 'CANCELLED') await this.recovery.cancelOrderFollowUp(id);
    await this.audit.log(me.id, `ORDER_${dto.status}`, 'Order', id);
    return updated;
  }

  private async setStatus(id: string, status: string, prev: string) {
    return this.prisma.$transaction(async (tx) => {
      if (status === 'CANCELLED' && prev !== 'CANCELLED') {
        const items = await tx.orderItem.findMany({ where: { orderId: id } });
        for (const i of items) await tx.variant.update({ where: { id: i.variantId }, data: { stock: { increment: i.quantity } } });
        await tx.recoveryCall.updateMany({
          where: { orderId: id, status: { in: ['PENDING', 'PROCESSING'] } },
          data: { status: 'CANCELLED' },
        });
      }
      return tx.order.update({ where: { id }, data: { status } });
    });
  }
}
