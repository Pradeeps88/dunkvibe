package com.dunkvibes.api.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Settings under dv.* in application.yml (each from an environment variable). */
@ConfigurationProperties("dv")
public record DvProperties(
    String jwtSecret, String jwtExpiresIn, String corsOrigin, boolean production, String uploadDir, String cloudinaryUrl,
    Mail mail, Razorpay razorpay, Recovery recovery) {

  public record Mail(String provider, String from, String smtpHost, int smtpPort, String smtpUser, String smtpPass) {
    public boolean console() { return !"smtp".equalsIgnoreCase(provider); }
  }

  public record Razorpay(String keyId, String keySecret, boolean demo) {
    public boolean enabled() { return !keyId.isBlank() && !keySecret.isBlank(); }
    /** PAYMENT_DEMO=true with no keys: the whole prepaid flow runs on a simulated gateway (no money moves). */
    public boolean demoMode() { return !enabled() && demo; }
  }

  public record Recovery(boolean enabled, String streamUrl, String streamSecret, String exotelAccountSid, String exotelApiKey,
      String exotelApiToken, String exotelCallerId, String exotelHost, String openaiApiKey) {}
}
