package com.dunkvibes.api.recovery;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.dunkvibes.api.common.DvProperties;
import com.dunkvibes.api.domain.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * AI help calls, with consent: a cart left for 24 hours (only if the shopper opted in) and a failed online payment
 * 10 minutes later (on unless they opted out). Every call is checked again right before dialling and when it connects.
 */
@Service
public class RecoveryService {
  private static final Logger log = LoggerFactory.getLogger(RecoveryService.class);
  static final Duration ABANDONED_CART_DELAY = Duration.ofHours(24);
  static final Duration PAYMENT_FOLLOW_UP_DELAY = Duration.ofMinutes(10);

  private final RecoveryCallRepository calls;
  private final UserRepository users;
  private final CartItemRepository cart;
  private final OrderRepository orders;
  private final OrderItemRepository orderItems;
  private final DvProperties.Recovery cfg;
  private final TransactionTemplate tx;
  private final ObjectMapper json;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
  private volatile boolean processing;

  public RecoveryService(RecoveryCallRepository calls, UserRepository users, CartItemRepository cart, OrderRepository orders,
      OrderItemRepository orderItems, DvProperties props, TransactionTemplate tx, ObjectMapper json) {
    this.calls = calls; this.users = users; this.cart = cart; this.orders = orders; this.orderItems = orderItems; this.cfg = props.recovery(); this.tx = tx; this.json = json;
  }

  // ---------- consent ----------
  @Transactional
  public Map<String, Boolean> setConsent(String userId, boolean enabled, String phone) {
    User u = users.findById(userId).orElseThrow();
    u.setRecoveryCallConsentAt(enabled ? Instant.now() : null);
    u.setRecoveryCallPhone(enabled ? normalizePhone(phone == null ? "" : phone) : null);
    users.saveAndFlush(u);
    if (enabled) scheduleAbandonedCart(userId); else calls.cancelAllOpen(userId);
    return Map.of("enabled", enabled);
  }

  @Transactional(readOnly = true)
  public Map<String, Object> getConsent(String userId) {
    User u = users.findById(userId).orElseThrow();
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("enabled", u.getRecoveryCallConsentAt() != null); out.put("phone", u.getRecoveryCallPhone());
    out.put("paymentCalls", u.getPaymentCallOptOutAt() == null); out.put("accountPhone", u.getPhone());
    return out;
  }

  /** Failed-payment help calls are on unless the customer turns them off. */
  @Transactional
  public Map<String, Boolean> setPaymentCalls(String userId, boolean enabled) {
    users.findById(userId).orElseThrow().setPaymentCallOptOutAt(enabled ? null : Instant.now());
    if (!enabled) calls.cancelOpen(userId, "PAYMENT_PENDING");
    return Map.of("paymentCalls", enabled);
  }

  @Transactional
  public void optOut(String userId) {
    User u = users.findById(userId).orElseThrow();
    u.setRecoveryCallConsentAt(null); u.setRecoveryCallPhone(null); u.setPaymentCallOptOutAt(Instant.now());
    calls.cancelAllOpen(userId);
  }

  // ---------- scheduling ----------
  @Transactional
  public void scheduleAbandonedCart(String userId) {
    User u = users.findById(userId).orElse(null);
    calls.cancelOpen(userId, "ABANDONED_CART");
    if (u == null || u.getRecoveryCallConsentAt() == null || u.getRecoveryCallPhone() == null) return;
    var items = cart.findByUserId(userId);
    if (items.isEmpty()) return;
    if (orders.existsByUserIdAndStatusAndPaymentStatusIn(userId, "PENDING_PAYMENT", List.of("PENDING", "FAILED"))) return;
    long last = items.stream().mapToLong(i -> i.getUpdatedAt().toEpochMilli()).max().orElse(0);
    Instant at = Instant.ofEpochMilli(Math.max(System.currentTimeMillis(), last)).plus(ABANDONED_CART_DELAY);
    String key = "cart:" + userId + ":" + last;
    RecoveryCall c = calls.findByDedupeKey(key).orElseGet(() -> {
      RecoveryCall n = new RecoveryCall(); n.setDedupeKey(key); n.setUserId(userId); n.setType("ABANDONED_CART"); return n;
    });
    c.setPhone(u.getRecoveryCallPhone()); c.setScheduledAt(at);
    calls.save(c);
  }

  /** Called inside checkout when a prepaid order starts: a follow-up if the shopper opted in to calls. */
  public void schedulePrepaidAtCheckout(Order o, User u) {
    if (u.getRecoveryCallConsentAt() == null || u.getRecoveryCallPhone() == null) return;
    RecoveryCall c = new RecoveryCall();
    c.setDedupeKey("payment:" + o.getId()); c.setUserId(u.getId()); c.setOrderId(o.getId()); c.setType("PAYMENT_PENDING");
    c.setPhone(u.getRecoveryCallPhone()); c.setScheduledAt(Instant.now().plus(PAYMENT_FOLLOW_UP_DELAY));
    calls.save(c);
  }

  @Transactional
  public void schedulePaymentFollowUp(String orderId) {
    Order o = orders.findById(orderId).orElse(null);
    if (o == null) return;
    User u = users.findById(o.getUserId()).orElseThrow();
    if (u.getPaymentCallOptOutAt() != null) return;
    String phone = paymentCallPhone(u);
    if (phone == null) return;
    Instant at = Instant.now().plus(PAYMENT_FOLLOW_UP_DELAY);
    var existing = calls.findFirstByOrderIdAndType(orderId, "PAYMENT_PENDING");
    if (existing.isPresent()) {
      if ("PENDING".equals(existing.get().getStatus())) { existing.get().setPhone(phone); existing.get().setScheduledAt(at); }
      return;
    }
    RecoveryCall c = new RecoveryCall();
    c.setDedupeKey("payment:" + orderId); c.setUserId(o.getUserId()); c.setOrderId(orderId); c.setType("PAYMENT_PENDING"); c.setPhone(phone); c.setScheduledAt(at);
    calls.save(c);
  }

  @Transactional
  public void cancelOrderFollowUp(String orderId) { calls.cancelPaymentForOrder(orderId); }

  /** For failed-payment calls: the mobile number on the account, else the one given for calls. */
  String paymentCallPhone(User u) {
    for (String p : new String[] { u.getPhone(), u.getRecoveryCallPhone() }) {
      if (p == null) continue;
      try { return normalizePhone(p); } catch (IllegalArgumentException ignored) { /* try the next */ }
    }
    return null;
  }

  public static String normalizePhone(String phone) {
    String d = phone.replaceAll("\\D", "");
    if (d.matches("^[6-9]\\d{9}$")) return "+91" + d;
    if (d.matches("^91[6-9]\\d{9}$")) return "+" + d;
    throw new IllegalArgumentException("Recovery call phone must be a valid Indian mobile number");
  }

  // ---------- worker ----------
  @Scheduled(fixedDelay = 60_000, initialDelay = 5_000)
  public void processDueCalls() {
    if (processing || !cfg.enabled()) return;
    List<String> missing = configurationIssues();
    if (!missing.isEmpty()) { log.error("Recovery calls are enabled but missing configuration: {}", String.join(", ", missing)); return; }
    processing = true;
    try {
      var due = calls.findDue(Instant.now(), PageRequest.of(0, 10));
      for (RecoveryCall c : due) dispatchIfDue(c.getId());
    } catch (Exception e) {
      log.error("Could not process recovery calls: {}", e.getMessage());
    } finally { processing = false; }
  }

  private void dispatchIfDue(String id) {
    Boolean go = tx.execute(s -> {
      if (calls.claim(id, "PENDING", "PROCESSING") == 0) return false;
      RecoveryCall c = calls.findById(id).orElseThrow();
      c.setErrorMessage(null);
      if (!stillAllowed(c)) { c.setStatus("CANCELLED"); return false; }
      return true;
    });
    if (!Boolean.TRUE.equals(go)) return;
    RecoveryCall call = calls.findById(id).orElseThrow();
    try {
      String sid = placeExotelCall(call.getPhone(), id);
      tx.executeWithoutResult(s -> {
        RecoveryCall c = calls.findById(id).orElseThrow();
        if ("PROCESSING".equals(c.getStatus())) c.setStatus("DISPATCHED");
        c.setExotelCallSid(sid);
      });
    } catch (Exception e) {
      String m = e.getMessage() == null ? "Unknown Exotel error" : e.getMessage();
      log.error("Recovery call {} could not be dispatched: {}", id, m);
      tx.executeWithoutResult(s -> { RecoveryCall c = calls.findById(id).orElseThrow(); c.setStatus("FAILED"); c.setErrorMessage(m.length() > 500 ? m.substring(0, 500) : m); });
    }
  }

  /** Still wanted? Consent, the same number, and the cart or failed payment still waiting. */
  boolean stillAllowed(RecoveryCall c) {
    User u = users.findById(c.getUserId()).orElse(null);
    if (u == null) return false;
    if ("PAYMENT_PENDING".equals(c.getType()))
      return u.getPaymentCallOptOutAt() == null && c.getPhone().equals(paymentCallPhone(u)) && paymentCallEligible(c);
    if ("ABANDONED_CART".equals(c.getType()))
      return u.getRecoveryCallConsentAt() != null && c.getPhone().equals(u.getRecoveryCallPhone()) && cartIsStillAbandoned(c.getUserId(), c.getCreatedAt());
    return false;
  }

  private boolean paymentCallEligible(RecoveryCall c) {
    if (c.getOrderId() == null) return false;
    Order o = orders.findById(c.getOrderId()).orElse(null);
    if (o == null || !"PENDING_PAYMENT".equals(o.getStatus()) || !"FAILED".equals(o.getPaymentStatus())) return false;
    var ids = orderItems.findByOrderId(o.getId()).stream().map(OrderItem::getVariantId).toList();
    return !ids.isEmpty() && cart.countByUserIdAndVariantIdIn(c.getUserId(), ids) > 0;
  }

  private boolean cartIsStillAbandoned(String userId, Instant created) {
    var items = cart.findByUserId(userId);
    if (items.isEmpty()) return false;
    long last = items.stream().mapToLong(i -> i.getUpdatedAt().toEpochMilli()).max().orElse(0);
    return last <= created.toEpochMilli() && last + ABANDONED_CART_DELAY.toMillis() <= System.currentTimeMillis();
  }

  // ---------- the phone line ----------
  public record Connected(RecoveryCall call, User user, Order order, List<String> orderProducts, List<String> cartProducts) {}

  /** The audio stream's link for one call: signed, valid for an hour. */
  String createStreamUrl(String callId) {
    if (cfg.streamUrl().isBlank() || cfg.streamSecret().isBlank()) throw new IllegalStateException("EXOTEL_STREAM_URL and RECOVERY_STREAM_SECRET are required");
    if (!cfg.streamUrl().startsWith("wss://")) throw new IllegalStateException("EXOTEL_STREAM_URL must use wss://");
    long exp = Instant.now().getEpochSecond() + 3600;
    String sep = cfg.streamUrl().contains("?") ? "&" : "?";
    return cfg.streamUrl() + sep + "sample-rate=24000&call_id=" + URLEncoder.encode(callId, StandardCharsets.UTF_8) + "&expires_at=" + exp + "&signature=" + sign(callId, exp);
  }

  /** When the call's audio connects: checks the signature, that the call is still wanted, and marks it CONNECTED (once). */
  public Connected verifyStreamCall(String callId, long expiresAt, String signature) {
    if (cfg.streamSecret().isBlank() || expiresAt < Instant.now().getEpochSecond() || signature == null) return null;
    if (!MessageDigest.isEqual(sign(callId, expiresAt).getBytes(StandardCharsets.UTF_8), signature.getBytes(StandardCharsets.UTF_8))) return null;
    return tx.execute(s -> {
      RecoveryCall c = calls.findById(callId).orElse(null);
      if (c == null || !List.of("PROCESSING", "DISPATCHED").contains(c.getStatus()) || !stillAllowed(c)) return null;
      if (calls.claim(callId, c.getStatus(), "CONNECTED") == 0) return null;
      User u = users.findById(c.getUserId()).orElseThrow();
      Order o = c.getOrderId() == null ? null : orders.findById(c.getOrderId()).orElse(null);
      List<String> orderProducts = o == null ? List.of() : orderItems.findByOrderId(o.getId()).stream().map(OrderItem::getProductName).toList();
      List<String> cartProducts = "ABANDONED_CART".equals(c.getType()) ? cart.findFull(c.getUserId()).stream().map(i -> i.getVariant().getProduct().getName()).toList() : List.of();
      return new Connected(c, u, o, new ArrayList<>(orderProducts), new ArrayList<>(cartProducts));
    });
  }

  private String sign(String callId, long exp) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(cfg.streamSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      return HexFormat.of().formatHex(mac.doFinal((callId + ":" + exp).getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) { throw new IllegalStateException(e); }
  }

  private String placeExotelCall(String phone, String callId) throws Exception {
    String form = "From=" + enc(phone) + "&CallerId=" + enc(cfg.exotelCallerId()) + "&StreamUrl=" + enc(createStreamUrl(callId))
        + "&StreamType=bidirectional&CallType=trans&TimeLimit=300";
    String auth = Base64.getEncoder().encodeToString((cfg.exotelApiKey() + ":" + cfg.exotelApiToken()).getBytes(StandardCharsets.UTF_8));
    HttpRequest req = HttpRequest.newBuilder(URI.create("https://" + cfg.exotelHost() + "/v1/Accounts/" + enc(cfg.exotelAccountSid()) + "/Calls/connect.json"))
        .timeout(Duration.ofSeconds(15)).header("Authorization", "Basic " + auth).header("Content-Type", "application/x-www-form-urlencoded")
        .POST(HttpRequest.BodyPublishers.ofString(form)).build();
    HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
    JsonNode body;
    try { body = json.readTree(res.body()); } catch (Exception e) { body = json.createObjectNode(); }
    String sid = body.path("Call").path("Sid").asText("");
    if (res.statusCode() >= 300 || sid.isEmpty())
      throw new IllegalStateException(body.path("RestException").path("Message").asText("Exotel call request failed (" + res.statusCode() + ")"));
    return sid;
  }

  private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }

  List<String> configurationIssues() {
    List<String> missing = new ArrayList<>();
    if (cfg.exotelAccountSid().isBlank()) missing.add("EXOTEL_ACCOUNT_SID");
    if (cfg.exotelApiKey().isBlank()) missing.add("EXOTEL_API_KEY");
    if (cfg.exotelApiToken().isBlank()) missing.add("EXOTEL_API_TOKEN");
    if (cfg.exotelCallerId().isBlank()) missing.add("EXOTEL_CALLER_ID");
    if (cfg.streamUrl().isBlank()) missing.add("EXOTEL_STREAM_URL");
    if (cfg.openaiApiKey().isBlank()) missing.add("OPENAI_API_KEY");
    if (cfg.streamSecret().isBlank()) missing.add("RECOVERY_STREAM_SECRET");
    if (!List.of("api.in.exotel.com", "api.exotel.com").contains(cfg.exotelHost())) missing.add("EXOTEL_HOST (must be api.in.exotel.com or api.exotel.com)");
    if (!cfg.streamUrl().isBlank() && !cfg.streamUrl().startsWith("wss://")) missing.add("EXOTEL_STREAM_URL (must use wss://)");
    return missing;
  }
}
