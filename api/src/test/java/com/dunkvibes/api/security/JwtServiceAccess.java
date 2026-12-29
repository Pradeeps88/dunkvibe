package com.dunkvibes.api.security;

import java.time.Duration;

/** Test access to JwtService's package-private parser. */
public final class JwtServiceAccess {
  private JwtServiceAccess() {}
  public static Duration parse(String s) { return JwtService.parse(s); }
}
