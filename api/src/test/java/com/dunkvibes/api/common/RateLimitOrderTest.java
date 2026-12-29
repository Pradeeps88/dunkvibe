package com.dunkvibes.api.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.core.annotation.Order;

/** The limiter must run after Spring Security (and so after CORS): otherwise a 429 reaches the browser without CORS
 *  headers and shows up as a CORS failure, and preflight requests are counted against the limit. */
class RateLimitOrderTest {
  @Test
  void runsAfterTheSecurityChain() {
    int order = RateLimitFilter.class.getAnnotation(Order.class).value();
    assertThat(order).isGreaterThan(SecurityProperties.DEFAULT_FILTER_ORDER);
  }
}
