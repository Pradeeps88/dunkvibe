package com.dunkvibes.api.security;

import java.io.IOException;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.auth0.jwt.interfaces.DecodedJWT;
import com.dunkvibes.api.common.ErrorHandler;
import com.dunkvibes.api.domain.User;
import com.dunkvibes.api.domain.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Reads "Authorization: Bearer ...". The account must still exist and be active, and a password change ends every
 * session started before it.
 */
@Component
public class JwtFilter extends OncePerRequestFilter {
  private final JwtService jwt;
  private final UserRepository users;
  private final ObjectMapper json;

  public JwtFilter(JwtService jwt, UserRepository users, ObjectMapper json) { this.jwt = jwt; this.users = users; this.json = json; }

  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
    String h = req.getHeader("Authorization");
    if (h != null && h.startsWith("Bearer ")) {
      DecodedJWT t = jwt.verify(h.substring(7).trim());
      User u = t == null ? null : users.findById(t.getSubject()).orElse(null);
      if (u == null || !u.isActive()) { reject(res, "Unauthorized"); return; }
      long iat = t.getIssuedAt() == null ? 0 : t.getIssuedAt().getTime();
      if (u.getPasswordChangedAt() != null && iat < u.getPasswordChangedAt().toEpochMilli() - 1000) {
        reject(res, "Session expired. Please sign in again."); return;
      }
      AuthUser me = new AuthUser(u.getId(), u.getEmail(), u.getRole(), u.getName());
      var auth = new UsernamePasswordAuthenticationToken(me, null, List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole())));
      SecurityContextHolder.getContext().setAuthentication(auth);
    }
    chain.doFilter(req, res);
  }

  private void reject(HttpServletResponse res, String msg) throws IOException {
    res.setStatus(401); res.setContentType("application/json");
    json.writeValue(res.getOutputStream(), ErrorHandler.body(HttpStatus.UNAUTHORIZED, msg));
  }
}
