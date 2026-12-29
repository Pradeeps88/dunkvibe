package com.dunkvibes.api.common;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

/** Counting rules: each route has its own count, like the Nest throttler, with an overall cap per address. */
class RateLimitRulesTest {
  @Test
  void routeIsMethodPlusFirstTwoSegments() {
    assertThat(RateLimitFilter.route("GET", "/products")).isEqualTo("GET /products");
    assertThat(RateLimitFilter.route("PATCH", "/manage/masters/abc123")).isEqualTo("PATCH /manage/masters");
    assertThat(RateLimitFilter.route("GET", "/auth/me")).isEqualTo("GET /auth/me");
    assertThat(RateLimitFilter.route("GET", "/")).isEqualTo("GET ");
  }

  @Test
  void eachKeyStopsAtItsLimit() {
    RateLimitFilter f = new RateLimitFilter(new ObjectMapper());
    for (int i = 0; i < RateLimitFilter.PER_ROUTE; i++) assertThat(f.allow("1.2.3.4|GET /auth/me", RateLimitFilter.PER_ROUTE)).isTrue();
    assertThat(f.allow("1.2.3.4|GET /auth/me", RateLimitFilter.PER_ROUTE)).isFalse();
    // a different route from the same address still has its own allowance
    assertThat(f.allow("1.2.3.4|GET /products", RateLimitFilter.PER_ROUTE)).isTrue();
  }
}
