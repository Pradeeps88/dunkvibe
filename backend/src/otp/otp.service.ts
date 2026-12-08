import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailProvider } from './mail.provider';

export type Purpose = 'REGISTER' | 'RESET';
const TTL_MS = 5 * 60_000, RESEND_MS = 30_000, MAX_PER_HOUR = 5, MAX_ATTEMPTS = 5;
const hash = (email: string, code: string) => createHash('sha256').update(`${email}:${code}:${process.env.JWT_SECRET}`).digest('hex');

@Injectable()
export class OtpService {
  constructor(private prisma: PrismaService, private mail: MailProvider) {}

  async send(rawEmail: string, purpose: Purpose = 'REGISTER') {
    const email = rawEmail.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (purpose === 'REGISTER' && user) throw new ConflictException('This email is already registered. Please log in.');
    // For resets, don't reveal whether an email is registered.
    const generic = { sent: true, expiresIn: TTL_MS / 1000, resendIn: RESEND_MS / 1000 };
    if (purpose === 'RESET' && (!user || !user.isActive)) return generic;

    const recent = await this.prisma.otpCode.findMany({ where: { email, purpose, createdAt: { gte: new Date(Date.now() - 3600_000) } }, orderBy: { createdAt: 'desc' } });
    if (recent[0] && Date.now() - recent[0].createdAt.getTime() < RESEND_MS)
      throw new HttpException(`Please wait ${Math.ceil((RESEND_MS - (Date.now() - recent[0].createdAt.getTime())) / 1000)}s before requesting a new code`, HttpStatus.TOO_MANY_REQUESTS);
    if (recent.length >= MAX_PER_HOUR) throw new HttpException('Too many requests. Try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);

    const code = String(randomInt(100000, 1000000));
    await this.prisma.otpCode.updateMany({ where: { email, purpose, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.otpCode.create({ data: { email, purpose, codeHash: hash(email, code), expiresAt: new Date(Date.now() + TTL_MS) } });
    await this.mail.sendOtp(email, code, purpose);
    const dev = this.mail.isConsole && process.env.NODE_ENV !== 'production';
    return { ...generic, ...(dev ? { devOtp: code } : {}) };
  }

  /** Validates and consumes the latest OTP for an email. Throws on failure. */
  async verify(rawEmail: string, code: string, purpose: Purpose = 'REGISTER') {
    const email = rawEmail.toLowerCase().trim();
    const otp = await this.prisma.otpCode.findFirst({ where: { email, purpose, consumedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!otp) throw new BadRequestException('Please request a code first');
    if (otp.expiresAt < new Date()) throw new BadRequestException('Code has expired. Please request a new one.');
    if (otp.attempts >= MAX_ATTEMPTS) throw new BadRequestException('Too many wrong attempts. Please request a new code.');
    if (!timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(hash(email, code)))) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException(`Incorrect code. ${MAX_ATTEMPTS - otp.attempts - 1} attempt(s) left.`);
    }
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  }
}
