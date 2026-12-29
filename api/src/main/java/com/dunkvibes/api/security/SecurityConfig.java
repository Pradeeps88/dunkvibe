package com.dunkvibes.api.security;

import java.util.Arrays;
import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.CrossOriginResourcePolicyHeaderWriter.CrossOriginResourcePolicy;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import com.dunkvibes.api.common.DvProperties;
import com.dunkvibes.api.common.ErrorHandler;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Stateless JWT security. Public: the catalogue, site content, masters, sign-in and sign-up. Everything else needs a
 * token; roles are checked per endpoint with @PreAuthorize (CUSTOMER or ADMIN), as each portal admits only its own.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

  @Bean
  PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); } // reads the existing bcrypt hashes

  @Bean
  SecurityFilterChain chain(HttpSecurity http, JwtFilter jwt, ObjectMapper json) throws Exception {
    http.csrf(c -> c.disable())
        .cors(c -> {})
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .headers(h -> h.crossOriginResourcePolicy(c -> c.policy(CrossOriginResourcePolicy.CROSS_ORIGIN)))
        .authorizeHttpRequests(a -> a
            .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/categories", "/products", "/products/*", "/masters", "/site", "/uploads/**", "/actuator/health").permitAll()
            .requestMatchers(HttpMethod.POST, "/auth/otp/send", "/auth/password/forgot", "/auth/password/reset", "/auth/register", "/auth/login").permitAll()
            .requestMatchers("/agentstream").permitAll() // the phone line's audio: signed per call, checked at the handshake
            .requestMatchers("/error").permitAll()
            .anyRequest().authenticated())
        .exceptionHandling(e -> e
            .authenticationEntryPoint((req, res, ex) -> {
              res.setStatus(401); res.setContentType("application/json");
              json.writeValue(res.getOutputStream(), java.util.Map.of("message", "Unauthorized", "statusCode", 401));
            })
            .accessDeniedHandler((req, res, ex) -> {
              res.setStatus(403); res.setContentType("application/json");
              json.writeValue(res.getOutputStream(), ErrorHandler.body(HttpStatus.FORBIDDEN, "Insufficient permissions"));
            }))
        .addFilterBefore(jwt, UsernamePasswordAuthenticationFilter.class);
    return http.build();
  }

  @Bean
  // the name matters: Spring Security picks up the bean called corsConfigurationSource
  CorsConfigurationSource corsConfigurationSource(DvProperties p) {
    CorsConfiguration c = new CorsConfiguration();
    c.setAllowedOrigins(Arrays.stream(p.corsOrigin().split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList());
    c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    c.setAllowedHeaders(List.of("Authorization", "Content-Type"));
    c.setMaxAge(86400L);
    UrlBasedCorsConfigurationSource s = new UrlBasedCorsConfigurationSource();
    s.registerCorsConfiguration("/**", c);
    return s;
  }
}
