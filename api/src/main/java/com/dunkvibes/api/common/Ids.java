package com.dunkvibes.api.common;

import java.security.SecureRandom;
import java.util.concurrent.atomic.AtomicInteger;

/** Collision-resistant ids in the same style as the existing rows (c + time + counter + random, base 36, 25 chars). */
public final class Ids {
  private static final SecureRandom RNG = new SecureRandom();
  private static final AtomicInteger COUNTER = new AtomicInteger(RNG.nextInt(1_679_616));
  private Ids() {}

  public static String cuid() {
    StringBuilder s = new StringBuilder("c");
    s.append(pad(Long.toString(System.currentTimeMillis(), 36), 8));
    s.append(pad(Integer.toString(Math.floorMod(COUNTER.getAndIncrement(), 1_679_616), 36), 4));
    s.append(pad(Long.toString(RNG.nextLong() & Long.MAX_VALUE, 36), 12));
    return s.substring(0, 25);
  }

  private static String pad(String v, int n) {
    if (v.length() >= n) return v.substring(v.length() - n);
    return "0".repeat(n - v.length()) + v;
  }

  public static String slugify(String s) {
    return s.toLowerCase().trim().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
  }
}
