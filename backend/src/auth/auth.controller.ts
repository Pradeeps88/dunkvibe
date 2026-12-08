import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto, ResetPasswordDto, SendOtpDto } from './dto';
import { OtpService } from '../otp/otp.service';
import { JwtAuthGuard } from '../common/guards';
import { AuthUser, CurrentUser } from '../common/roles';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private otp: OtpService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('otp/send') sendOtp(@Body() dto: SendOtpDto) { return this.otp.send(dto.email, 'REGISTER'); }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot') forgot(@Body() dto: SendOtpDto) { return this.otp.send(dto.email, 'RESET'); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('password/reset') reset(@Body() dto: ResetPasswordDto) { return this.auth.resetPassword(dto); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register') register(@Body() dto: RegisterDto) { return this.auth.register(dto); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login') login(@Body() dto: LoginDto) { return this.auth.login(dto); }

  @UseGuards(JwtAuthGuard)
  @Get('me') me(@CurrentUser() user: AuthUser) { return user; }
}
