package com.dunkvibes.api.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.DvProperties;
import com.dunkvibes.api.domain.OtpCode;
import com.dunkvibes.api.domain.OtpCodeRepository;
import com.dunkvibes.api.domain.User;
import com.dunkvibes.api.domain.UserRepository;

/** Six-digit email codes: 5 minutes to use, 30 s between sends, 5 sends an hour, 5 tries each. Stored hashed. */
@Service
public class OtpService {
  private static final long TTL_MS = 5 * 60_000, RESEND_MS = 30_000;
  private static final int MAX_PER_HOUR = 5, MAX_ATTEMPTS = 5;
  private final OtpCodeRepository codes;
  private final UserRepository users;
  private final MailService mail;
  private final DvProperties props;
  private final SecureRandom rng = new SecureRandom();

  public OtpService(OtpCodeRepository codes, UserRepository users, MailService mail, DvProperties props) {
    this.codes = codes; this.users = users; this.mail = mail; this.props = props;
  }

  /** Same hash as the current API (sha256 of email:code:secret), so a code sent by one can be checked by the other. */
  private String hash(String email, String code) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest((email + ":" + code + ":" + props.jwtSecret()).getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) { throw new IllegalStateException(e); }
  }

  @Transactional
  public Map<String, Object> send(String rawEmail, String purpose) {
    String email = rawEmail.toLowerCase().trim();
    User user = users.findByEmail(email).orElse(null);
    if ("REGISTER".equals(purpose) && user != null) throw ApiException.conflict("This email is already registered. Please log in.");
    Map<String, Object> generic = new LinkedHashMap<>();
    generic.put("sent", true); generic.put("expiresIn", TTL_MS / 1000); generic.put("resendIn", RESEND_MS / 1000);
    // a reset never reveals whether an email is registered
    if ("RESET".equals(purpose) && (user == null || !user.isActive())) return generic;

    long now = System.currentTimeMillis();
    List<OtpCode> recent = codes.findByEmailAndPurposeAndCreatedAtGreaterThanEqualOrderByCreatedAtDesc(email, purpose, Instant.ofEpochMilli(now - 3_600_000));
    if (!recent.isEmpty() && now - recent.get(0).getCreatedAt().toEpochMilli() < RESEND_MS)
      throw ApiException.tooMany("Please wait " + (long) Math.ceil((RESEND_MS - (now - recent.get(0).getCreatedAt().toEpochMilli())) / 1000.0) + "s before requesting a new code");
    if (recent.size() >= MAX_PER_HOUR) throw ApiException.tooMany("Too many requests. Try again in an hour.");

    String code = String.valueOf(100_000 + rng.nextInt(900_000));
    codes.consumeAll(email, purpose, Instant.now());
    OtpCode o = new OtpCode();
    o.setEmail(email); o.setPurpose(purpose); o.setCodeHash(hash(email, code)); o.setExpiresAt(Instant.ofEpochMilli(now + TTL_MS));
    codes.save(o);
    mail.sendOtp(email, code, purpose);
    if (mail.console() && !props.production()) generic.put("devOtp", code);
    return generic;
  }

  /** Checks and uses up the latest code for an email; throws with a helpful message when it doesn't match. */
  // its own transaction: a wrong try is counted even when the sign-up around it fails
  @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW, noRollbackFor = ApiException.class)
  public void verify(String rawEmail, String code, String purpose) {
    String email = rawEmail.toLowerCase().trim();
    OtpCode o = codes.findFirstByEmailAndPurposeAndConsumedAtIsNullOrderByCreatedAtDesc(email, purpose)
        .orElseThrow(() -> ApiException.bad("Please request a code first"));
    if (o.getExpiresAt().isBefore(Instant.now())) throw ApiException.bad("Code has expired. Please request a new one.");
    if (o.getAttempts() >= MAX_ATTEMPTS) throw ApiException.bad("Too many wrong attempts. Please request a new code.");
    if (!MessageDigest.isEqual(o.getCodeHash().getBytes(StandardCharsets.UTF_8), hash(email, code).getBytes(StandardCharsets.UTF_8))) {
      o.setAttempts(o.getAttempts() + 1);
      codes.saveAndFlush(o);
      throw ApiException.bad("Incorrect code. " + (MAX_ATTEMPTS - o.getAttempts()) + " attempt(s) left.");
    }
    o.setConsumedAt(Instant.now());
  }
}
