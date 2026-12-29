package com.dunkvibes.api.auth;

import java.util.Properties;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.DvProperties;

/**
 * Sends the one-time codes over SMTP (Gmail with an App Password, Brevo, ...). MAIL_PROVIDER=console (the default)
 * writes the code to the log instead: development only.
 */
@Service
public class MailService {
  private static final Logger log = LoggerFactory.getLogger(MailService.class);
  private final DvProperties.Mail cfg;
  private JavaMailSenderImpl sender;

  public MailService(DvProperties p) { this.cfg = p.mail(); }

  public boolean console() { return cfg.console(); }

  private synchronized JavaMailSenderImpl sender() {
    if (sender != null) return sender;
    if (cfg.smtpHost().isBlank() || cfg.smtpUser().isBlank() || cfg.smtpPass().isBlank()) throw new IllegalStateException("SMTP_HOST / SMTP_USER / SMTP_PASS missing");
    JavaMailSenderImpl s = new JavaMailSenderImpl();
    s.setHost(cfg.smtpHost()); s.setPort(cfg.smtpPort()); s.setUsername(cfg.smtpUser()); s.setPassword(cfg.smtpPass());
    Properties p = s.getJavaMailProperties();
    p.put("mail.smtp.auth", "true");
    if (cfg.smtpPort() == 465) p.put("mail.smtp.ssl.enable", "true"); else p.put("mail.smtp.starttls.enable", "true");
    p.put("mail.smtp.connectiontimeout", "10000"); p.put("mail.smtp.timeout", "15000");
    return sender = s;
  }

  public void sendOtp(String to, String code, String purpose) {
    if (console()) { log.warn("[console mail] OTP for {} ({}): {}", to, purpose, code); return; }
    boolean reset = "RESET".equals(purpose);
    String title = reset ? "Reset your password" : "Verify your email";
    String intro = reset ? "Use this code to reset your DUNK VIBES password." : "Welcome to DUNK VIBES! Use this code to verify your email and create your account.";
    String html = """
        <div style="background:#faf8f5;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#111">
          <div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #eee">
            <div style="background:#0a0a0a;padding:20px;text-align:center;color:#fff;letter-spacing:6px;font-size:18px">DUNK <span style="color:#c6a15b">VIBES</span></div>
            <div style="padding:32px 28px">
              <h1 style="margin:0 0 12px;font-size:22px;font-weight:600">%s</h1>
              <p style="margin:0 0 24px;color:#555;line-height:1.6">%s</p>
              <div style="text-align:center;font-size:34px;letter-spacing:10px;font-weight:700;background:#f6f1ea;padding:18px 0">%s</div>
              <p style="margin:24px 0 0;color:#777;font-size:13px;line-height:1.6">This code expires in 5 minutes. Never share it with anyone. If you didn't request it, you can ignore this email.</p>
            </div>
            <div style="border-top:1px solid #eee;padding:14px;text-align:center;color:#999;font-size:11px;letter-spacing:2px">WEAR YOUR VIBE</div>
          </div>
        </div>""".formatted(title, intro, code);
    try {
      var msg = sender().createMimeMessage();
      var h = new MimeMessageHelper(msg, true, "UTF-8");
      h.setFrom(cfg.from().isBlank() ? "DUNK VIBES <" + cfg.smtpUser() + ">" : cfg.from());
      h.setTo(to);
      h.setSubject(code + " is your DUNK VIBES " + (reset ? "password reset" : "verification") + " code");
      h.setText(intro + "\n\nYour code: " + code + "\n\nIt expires in 5 minutes. Never share it with anyone.", html);
      sender().send(msg);
    } catch (Exception e) {
      log.error("Email send failed: {}", e.getMessage());
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Could not send the email right now. Please try again shortly.");
    }
  }
}
