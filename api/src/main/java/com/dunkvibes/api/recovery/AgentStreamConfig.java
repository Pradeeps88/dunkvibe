package com.dunkvibes.api.recovery;

import java.util.Map;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * The phone line's audio stream (Exotel AgentStream) at /api/agentstream. The handshake is refused unless the link's
 * signature is valid and the call is still wanted (consent, the same number, the cart or failed payment still waiting).
 */
@Configuration
@EnableWebSocket
public class AgentStreamConfig implements WebSocketConfigurer {
  static final String CALL = "dv.call";
  private final AgentStreamHandler handler;
  private final RecoveryService recovery;

  public AgentStreamConfig(AgentStreamHandler handler, RecoveryService recovery) { this.handler = handler; this.recovery = recovery; }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry.addHandler(handler, "/agentstream").setAllowedOrigins("*").addInterceptors(new HandshakeInterceptor() {
      @Override
      public boolean beforeHandshake(ServerHttpRequest req, ServerHttpResponse res, WebSocketHandler h, Map<String, Object> attrs) {
        var q = UriComponentsBuilder.fromUri(req.getURI()).build().getQueryParams();
        long exp;
        try { exp = Long.parseLong(q.getFirst("expires_at")); } catch (Exception e) { exp = 0; }
        var call = recovery.verifyStreamCall(String.valueOf(q.getFirst("call_id")), exp, q.getFirst("signature"));
        if (call == null) { res.setStatusCode(HttpStatus.UNAUTHORIZED); return false; }
        attrs.put(CALL, call);
        return true;
      }
      @Override public void afterHandshake(ServerHttpRequest req, ServerHttpResponse res, WebSocketHandler h, Exception e) {}
    });
  }
}
