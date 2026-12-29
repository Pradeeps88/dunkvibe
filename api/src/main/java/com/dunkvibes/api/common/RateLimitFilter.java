package com.dunkvibes.api.common;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Requests per minute per address, matching the Nest API's throttler, which counts each endpoint separately: 120 per
 * route, fewer for sign-in and one-time codes. A route is the method plus the first two path segments, so ids further
 * along (/manage/masters/{id}) share one count. An overall cap of 600 per address stops anyone spreading a flood
 * across many routes.
 * Runs after the security chain, so CORS has already answered preflights (not counted) and put its headers on the
 * response: a browser then sees the 429 and its message instead of a CORS error.
 */
@Component
@Order(SecurityProperties.DEFAULT_FILTER_ORDER + 1)
public class RateLimitFilter extends OncePerRequestFilter {
  private static final Map<String, Integer> STRICT = Map.of(
      "/auth/otp/send", 5, "/auth/password/forgot", 5, "/auth/password/reset", 10, "/auth/register", 10, "/auth/login", 10);
  static final int PER_ROUTE = 120, OVERALL = 600;
  private final Map<String, Deque<Long>> hits = new ConcurrentHashMap<>();
  private final ObjectMapper json;

  public RateLimitFilter(ObjectMapper json) { this.json = json; }

  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
    String path = req.getRequestURI().substring(req.getContextPath().length());
    String ip = req.getRemoteAddr();
    Integer strict = "POST".equals(req.getMethod()) ? STRICT.get(path) : null;
    boolean ok = strict != null ? allow(ip + "|" + path, strict) : allow(ip + "|" + route(req.getMethod(), path), PER_ROUTE);
    if (!ok || !allow(ip + "|*", OVERALL)) {
      res.setStatus(429); res.setContentType("application/json");
      json.writeValue(res.getOutputStream(), ErrorHandler.body(HttpStatus.TOO_MANY_REQUESTS, "ThrottlerException: Too Many Requests"));
      return;
    }
    chain.doFilter(req, res);
  }

  /** Forgets addresses that have gone quiet, so the table stays small. */
  @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 300_000)
  void sweep() {
    long now = System.currentTimeMillis();
    hits.entrySet().removeIf(e -> { synchronized (e.getValue()) { Long last = e.getValue().peekLast(); return last == null || now - last > 60_000; } });
  }

  /** GET /orders/abc/cancel → "GET /orders/abc"; GET /products → "GET /products". */
  static String route(String method, String path) {
    String[] seg = path.split("/");
    StringBuilder b = new StringBuilder(method).append(' ');
    for (int i = 1, n = 0; i < seg.length && n < 2; i++) if (!seg[i].isEmpty()) { b.append('/').append(seg[i]); n++; }
    return b.toString();
  }

  boolean allow(String key, int limit) {
    long now = System.currentTimeMillis();
    Deque<Long> q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
    synchronized (q) {
      while (!q.isEmpty() && now - q.peekFirst() > 60_000) q.pollFirst();
      if (q.size() >= limit) return false;
      q.addLast(now);
      return true;
    }
  }
}
