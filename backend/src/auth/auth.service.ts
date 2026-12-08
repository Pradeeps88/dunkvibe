import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, RegisterDto, ResetPasswordDto } from './dto';
import { OtpService } from '../otp/otp.service';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService, private otp: OtpService) {}

  private sign(user: { id: string; email: string; role: string; name: string }, remember = false) {
    return {
      accessToken: this.jwt.sign({ sub: user.id, role: user.role }, remember ? { expiresIn: '30d' } : {}),
      remember,
      user: { id: user.id, email: user.email, role: user.role, name: user.name },
    };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('Email already registered');
    if (await this.prisma.user.findUnique({ where: { phone: dto.phone } })) throw new ConflictException('Mobile number already registered');
    await this.otp.verify(email, dto.otp);
    const { otp: _otp, ...data } = dto;
    const user = await this.prisma.user.create({
      data: { ...data, email, emailVerified: true, password: await bcrypt.hash(dto.password, 12), role: 'CUSTOMER' },
    });
    return this.sign(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (!user || !user.isActive || !(await bcrypt.compare(dto.password, user.password)))
      throw new UnauthorizedException('Invalid credentials');
    // Each portal only admits its own role.
    if (user.role !== dto.portal) throw new UnauthorizedException(`This account cannot sign in to the ${dto.portal.toLowerCase()} portal`);
    return this.sign(user, !!dto.rememberMe);
  }

  async resetPassword(dto: ResetPasswordDto) {
    const email = dto.email.toLowerCase().trim();
    await this.otp.verify(email, dto.otp, 'RESET');
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account not found');
    // passwordChangedAt invalidates every token issued before the reset.
    await this.prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(dto.password, 12), passwordChangedAt: new Date() } });
    return { ok: true };
  }
}
