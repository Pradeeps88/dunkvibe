import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, Matches, ValidateIf } from 'class-validator';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { RecoveryService } from './recovery.service';

class PaymentCallsDto {
  @IsBoolean() enabled!: boolean;
}

class RecoveryConsentDto {
  @IsBoolean() enabled!: boolean;
  @ValidateIf((dto: RecoveryConsentDto) => dto.enabled)
  @Matches(/^(?:\+?91)?[6-9]\d{9}$/, { message: 'Enter a valid Indian mobile number' })
  phone?: string;
}

@Controller('recovery')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class RecoveryController {
  constructor(private readonly recovery: RecoveryService) {}

  @Get('consent')
  consent(@CurrentUser() user: AuthUser) {
    return this.recovery.getConsent(user.id);
  }

  @Post('payment-calls')
  setPaymentCalls(@Body() dto: PaymentCallsDto, @CurrentUser() user: AuthUser) {
    return this.recovery.setPaymentCalls(user.id, dto.enabled);
  }

  @Post('consent')
  setConsent(@Body() dto: RecoveryConsentDto, @CurrentUser() user: AuthUser) {
    return this.recovery.setConsent(user.id, dto.enabled, dto.phone);
  }
}
