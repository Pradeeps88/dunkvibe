package com.dunkvibes.api.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import com.dunkvibes.api.common.DvProperties;

/** Browsers on the shop's own origins must be let in: Spring Security only uses a bean named corsConfigurationSource. */
class CorsConfigTest {

  @Test
  void corsBeanHasTheNameSpringSecurityLooksFor() throws Exception {
    Method m = SecurityConfig.class.getDeclaredMethod("corsConfigurationSource", DvProperties.class);
    assertThat(m.getReturnType()).isEqualTo(CorsConfigurationSource.class);
  }

  @Test
  void allowsEachConfiguredOriginAndNoOther() throws Exception {
    DvProperties p = new DvProperties("s", "1d", "https://www.dunkvibes.com, http://localhost:4200", true, "uploads", "", null, null, null);
    Method m = SecurityConfig.class.getDeclaredMethod("corsConfigurationSource", DvProperties.class);
    m.setAccessible(true);
    CorsConfigurationSource src = (CorsConfigurationSource) m.invoke(new SecurityConfig(), p);
    CorsConfiguration c = src.getCorsConfiguration(new MockHttpServletRequest("GET", "/products"));
    assertThat(c).isNotNull();
    assertThat(c.checkOrigin("http://localhost:4200")).isEqualTo("http://localhost:4200");
    assertThat(c.checkOrigin("https://www.dunkvibes.com")).isEqualTo("https://www.dunkvibes.com");
    assertThat(c.checkOrigin("https://evil.example")).isNull();
  }
}
