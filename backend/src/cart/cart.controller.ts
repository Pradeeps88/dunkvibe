import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsString, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { RecoveryService } from '../recovery/recovery.service';

class CartDto {
  @IsString() variantId!: string;
  @IsInt() @Min(0) @Max(10) quantity!: number;
}

@Controller('cart')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class CartController {
  constructor(private prisma: PrismaService, private recovery: RecoveryService) {}

  @Get() get(@CurrentUser() me: AuthUser) {
    return this.prisma.cartItem.findMany({
      where: { userId: me.id },
      include: { variant: { include: { product: true } } },
    });
  }

  // Sets the quantity for a variant (0 removes it).
  @Post() async set(@Body() dto: CartDto, @CurrentUser() me: AuthUser) {
    const key = { userId_variantId: { userId: me.id, variantId: dto.variantId } };
    if (dto.quantity === 0) {
      await this.prisma.cartItem.deleteMany({ where: { userId: me.id, variantId: dto.variantId } });
      await this.recovery.scheduleAbandonedCart(me.id);
      return { ok: true };
    }
    const v = await this.prisma.variant.findUnique({ where: { id: dto.variantId } });
    if (!v) throw new BadRequestException('Invalid size');
    if (v.stock < dto.quantity) throw new BadRequestException(`Only ${v.stock} left in stock`);
    const item = await this.prisma.cartItem.upsert({
      where: key, update: { quantity: dto.quantity },
      create: { userId: me.id, variantId: dto.variantId, quantity: dto.quantity },
    });
    await this.recovery.scheduleAbandonedCart(me.id);
    return item;
  }

  @Delete(':variantId') async remove(@Param('variantId') variantId: string, @CurrentUser() me: AuthUser) {
    await this.prisma.cartItem.deleteMany({ where: { userId: me.id, variantId } });
    await this.recovery.scheduleAbandonedCart(me.id);
    return { ok: true };
  }
}
