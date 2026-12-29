package com.dunkvibes.api.security;

import java.time.Duration;
import java.time.Instant;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.interfaces.DecodedJWT;
import com.auth0.jwt.interfaces.JWTVerifier;
import com.dunkvibes.api.common.DvProperties;

/**
 * Access tokens: HS256 with JWT_SECRET, claims { sub, role, iat, exp }. The same format the current API issues, so a
 * shopper signed in on one is signed in on the other.
 */
@Service
public class JwtService {
  private final Algorithm alg;
  private final JWTVerifier verifier;
  private final Duration ttl;

  public JwtService(DvProperties p) {
    this.alg = Algorithm.HMAC256(p.jwtSecret());
    this.verifier = JWT.require(alg).build();
    this.ttl = parse(p.jwtExpiresIn());
  }

  public String sign(String userId, String role, boolean remember) {
    Instant now = Instant.now();
    return JWT.create().withSubject(userId).withClaim("role", role).withIssuedAt(now)
        .withExpiresAt(now.plus(remember ? Duration.ofDays(30) : ttl)).sign(alg);
  }

  /** Null when the token is missing, forged or expired. */
  public DecodedJWT verify(String token) {
    try { return verifier.verify(token); } catch (Exception e) { return null; }
  }

  /** "1d", "12h", "30m", "3600" (seconds), as the current API accepts. */
  static Duration parse(String s) {
    Matcher m = Pattern.compile("^(\\d+)\\s*([smhdw]?)$").matcher(s == null ? "" : s.trim());
    if (!m.matches()) return Duration.ofDays(1);
    long n = Long.parseLong(m.group(1));
    return switch (m.group(2)) {
      case "m" -> Duration.ofMinutes(n); case "h" -> Duration.ofHours(n); case "d" -> Duration.ofDays(n);
      case "w" -> Duration.ofDays(7 * n); default -> Duration.ofSeconds(n);
    };
  }
}
