import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../common/guards';
import { AuthUser, CurrentUser } from '../common/roles';

class ProfileDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) name?: string;
  @IsOptional() @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' }) phone?: string;
}
class PasswordDto {
  @IsString() currentPassword!: string;
  @IsString() @MinLength(8, { message: 'New password must be at least 8 characters' }) newPassword!: string;
}
class AddressDto {
  @IsOptional() @IsIn(['Home', 'Work', 'Other']) label?: string;
  @IsString() @MinLength(2) fullName!: string;
  @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' }) phone!: string;
  @IsString() @MinLength(3) line1!: string;
  @IsOptional() @IsString() line2?: string;
  @IsOptional() @IsString() landmark?: string;
  @IsString() @MinLength(2) city!: string;
  @IsString() @MinLength(2) state!: string;
  @Matches(/^\d{6}$/, { message: 'Enter a valid 6-digit pincode' }) pincode!: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
class PaymentDto {
  @IsIn(['UPI', 'CARD']) type!: 'UPI' | 'CARD';
  @IsOptional() @Matches(/^[\w.\-]{2,}@[a-zA-Z]{2,}$/, { message: 'Enter a valid UPI ID, e.g. name@okaxis' }) upiId?: string;
  @IsOptional() @IsIn(['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other']) cardBrand?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'Enter the last 4 digits of the card' }) cardLast4?: string;
  @IsOptional() @Matches(/^(0[1-9]|1[0-2])\/\d{2}$/, { message: 'Expiry must be MM/YY' }) cardExpiry?: string;
  @IsOptional() @IsString() @MaxLength(60) nameOnCard?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

const profileSelect = { id: true, name: true, email: true, phone: true, role: true, createdAt: true };

@Controller('me')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private prisma: PrismaService) {}

  @Get('profile') profile(@CurrentUser() me: AuthUser) {
    return this.prisma.user.findUnique({ where: { id: me.id }, select: profileSelect });
  }

  @Patch('profile') async updateProfile(@CurrentUser() me: AuthUser, @Body() dto: ProfileDto) {
    if (dto.phone) {
      const taken = await this.prisma.user.findFirst({ where: { phone: dto.phone, NOT: { id: me.id } } });
      if (taken) throw new BadRequestException('This mobile number is already used by another account');
    }
    return this.prisma.user.update({ where: { id: me.id }, data: { name: dto.name?.trim(), phone: dto.phone }, select: profileSelect });
  }

  @Post('password') async changePassword(@CurrentUser() me: AuthUser, @Body() dto: PasswordDto) {
    const u = await this.prisma.user.findUnique({ where: { id: me.id } });
    if (!u || !(await bcrypt.compare(dto.currentPassword, u.password))) throw new BadRequestException('Current password is incorrect');
    await this.prisma.user.update({ where: { id: me.id }, data: { password: await bcrypt.hash(dto.newPassword, 12), passwordChangedAt: new Date() } });
    return { ok: true };
  }

  // ---- Addresses ----
  @Get('addresses') addresses(@CurrentUser() me: AuthUser) {
    return this.prisma.address.findMany({ where: { userId: me.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  }

  @Post('addresses') async addAddress(@CurrentUser() me: AuthUser, @Body() dto: AddressDto) {
    const count = await this.prisma.address.count({ where: { userId: me.id } });
    if (count >= 10) throw new BadRequestException('You can save up to 10 addresses');
    const isDefault = dto.isDefault || count === 0;
    return this.prisma.$transaction(async (tx) => {
      if (isDefault) await tx.address.updateMany({ where: { userId: me.id }, data: { isDefault: false } });
      return tx.address.create({ data: { ...dto, isDefault, userId: me.id } });
    });
  }

  @Patch('addresses/:id') async updateAddress(@CurrentUser() me: AuthUser, @Param('id') id: string, @Body() dto: AddressDto) {
    await this.ownAddress(me.id, id);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.address.updateMany({ where: { userId: me.id }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: dto });
    });
  }

  @Post('addresses/:id/default') async defaultAddress(@CurrentUser() me: AuthUser, @Param('id') id: string) {
    await this.ownAddress(me.id, id);
    await this.prisma.$transaction([
      this.prisma.address.updateMany({ where: { userId: me.id }, data: { isDefault: false } }),
      this.prisma.address.update({ where: { id }, data: { isDefault: true } }),
    ]);
    return { ok: true };
  }

  @Delete('addresses/:id') async deleteAddress(@CurrentUser() me: AuthUser, @Param('id') id: string) {
    const a = await this.ownAddress(me.id, id);
    await this.prisma.address.delete({ where: { id } });
    if (a.isDefault) {
      const next = await this.prisma.address.findFirst({ where: { userId: me.id }, orderBy: { createdAt: 'desc' } });
      if (next) await this.prisma.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return { ok: true };
  }

  // ---- Saved payment methods ----
  @Get('payment-methods') payments(@CurrentUser() me: AuthUser) {
    return this.prisma.paymentMethod.findMany({ where: { userId: me.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  }

  @Post('payment-methods') async addPayment(@CurrentUser() me: AuthUser, @Body() dto: PaymentDto) {
    const data: any = { type: dto.type, userId: me.id };
    if (dto.type === 'UPI') {
      if (!dto.upiId) throw new BadRequestException('Enter your UPI ID');
      data.upiId = dto.upiId.toLowerCase();
    } else {
      if (!dto.cardLast4 || !dto.cardExpiry || !dto.cardBrand) throw new BadRequestException('Enter card type, last 4 digits and expiry');
      Object.assign(data, { cardBrand: dto.cardBrand, cardLast4: dto.cardLast4, cardExpiry: dto.cardExpiry, nameOnCard: dto.nameOnCard });
    }
    const count = await this.prisma.paymentMethod.count({ where: { userId: me.id } });
    if (count >= 10) throw new BadRequestException('You can save up to 10 payment methods');
    data.isDefault = dto.isDefault || count === 0;
    return this.prisma.$transaction(async (tx) => {
      if (data.isDefault) await tx.paymentMethod.updateMany({ where: { userId: me.id }, data: { isDefault: false } });
      return tx.paymentMethod.create({ data });
    });
  }

  @Post('payment-methods/:id/default') async defaultPayment(@CurrentUser() me: AuthUser, @Param('id') id: string) {
    await this.ownPayment(me.id, id);
    await this.prisma.$transaction([
      this.prisma.paymentMethod.updateMany({ where: { userId: me.id }, data: { isDefault: false } }),
      this.prisma.paymentMethod.update({ where: { id }, data: { isDefault: true } }),
    ]);
    return { ok: true };
  }

  @Delete('payment-methods/:id') async deletePayment(@CurrentUser() me: AuthUser, @Param('id') id: string) {
    const p = await this.ownPayment(me.id, id);
    await this.prisma.paymentMethod.delete({ where: { id } });
    if (p.isDefault) {
      const next = await this.prisma.paymentMethod.findFirst({ where: { userId: me.id }, orderBy: { createdAt: 'desc' } });
      if (next) await this.prisma.paymentMethod.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return { ok: true };
  }

  private async ownAddress(userId: string, id: string) {
    const a = await this.prisma.address.findFirst({ where: { id, userId } });
    if (!a) throw new NotFoundException('Address not found');
    return a;
  }
  private async ownPayment(userId: string, id: string) {
    const p = await this.prisma.paymentMethod.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException('Payment method not found');
    return p;
  }
}
