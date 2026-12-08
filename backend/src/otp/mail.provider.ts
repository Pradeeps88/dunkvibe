import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';

/**
 * Sends OTP emails over SMTP. Works with any free SMTP account:
 *  - Gmail: smtp.gmail.com:465 with an App Password (~500 emails/day)
 *  - Brevo: smtp-relay.brevo.com:587 (~300 emails/day free)
 * MAIL_PROVIDER="console" (default) logs the code instead — development only.
 */
@Injectable()
export class MailProvider {
  private log = new Logger('Mail');
  readonly name = (process.env.MAIL_PROVIDER ?? 'console').toLowerCase();
  get isConsole() { return this.name !== 'smtp'; }
  private transport?: Transporter;

  private getTransport() {
    if (this.transport) return this.transport;
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) throw new Error('SMTP_HOST / SMTP_USER / SMTP_PASS missing');
    const port = Number(SMTP_PORT ?? 587);
    this.transport = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    return this.transport;
  }

  async sendOtp(to: string, code: string, purpose: 'REGISTER' | 'RESET') {
    if (this.isConsole) { this.log.warn(`[console mail] OTP for ${to} (${purpose}): ${code}`); return; }
    const title = purpose === 'RESET' ? 'Reset your password' : 'Verify your email';
    const intro = purpose === 'RESET' ? 'Use this code to reset your DUNK VIBES password.' : 'Welcome to DUNK VIBES! Use this code to verify your email and create your account.';
    const html = `
<div style="background:#faf8f5;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #eee">
    <div style="background:#0a0a0a;padding:20px;text-align:center;color:#fff;letter-spacing:6px;font-size:18px">DUNK <span style="color:#c6a15b">VIBES</span></div>
    <div style="padding:32px 28px">
      <h1 style="margin:0 0 12px;font-size:22px;font-weight:600">${title}</h1>
      <p style="margin:0 0 24px;color:#555;line-height:1.6">${intro}</p>
      <div style="text-align:center;font-size:34px;letter-spacing:10px;font-weight:700;background:#f6f1ea;padding:18px 0">${code}</div>
      <p style="margin:24px 0 0;color:#777;font-size:13px;line-height:1.6">This code expires in 5 minutes. Never share it with anyone. If you didn't request it, you can ignore this email.</p>
    </div>
    <div style="border-top:1px solid #eee;padding:14px;text-align:center;color:#999;font-size:11px;letter-spacing:2px">WEAR YOUR VIBE</div>
  </div>
</div>`;
    try {
      await this.getTransport().sendMail({
        from: process.env.MAIL_FROM || `DUNK VIBES <${process.env.SMTP_USER}>`, to,
        subject: `${code} is your DUNK VIBES ${purpose === 'RESET' ? 'password reset' : 'verification'} code`,
        text: `${intro}\n\nYour code: ${code}\n\nIt expires in 5 minutes. Never share it with anyone.`, html,
      });
    } catch (e: any) {
      this.log.error(`Email send failed: ${e.message}`);
      throw new ServiceUnavailableException('Could not send the email right now. Please try again shortly.');
    }
  }
}
