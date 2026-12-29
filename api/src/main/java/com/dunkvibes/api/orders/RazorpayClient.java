package com.dunkvibes.api.orders;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.DvProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Razorpay over its REST API: create an order, verify the checkout signature. */
@Service
public class RazorpayClient {
  public record GatewayOrder(String id, long amount, String currency) {}

  private final DvProperties.Razorpay cfg;
  private final ObjectMapper json;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  public RazorpayClient(DvProperties p, ObjectMapper json) { this.cfg = p.razorpay(); this.json = json; }

  public boolean enabled() { return cfg.enabled(); }
  public boolean demo() { return cfg.demoMode(); }
  public String publicKey() { return cfg.keyId(); }

  /** Amount in whole rupees; Razorpay wants paise. */
  public GatewayOrder createOrder(int amountInr, String receipt) {
    if (!enabled()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Online payment is not configured yet. Please choose Cash on delivery.");
    try {
      String auth = Base64.getEncoder().encodeToString((cfg.keyId() + ":" + cfg.keySecret()).getBytes(StandardCharsets.UTF_8));
      String body = json.writeValueAsString(java.util.Map.of("amount", amountInr * 100L, "currency", "INR", "receipt", receipt));
      HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create("https://api.razorpay.com/v1/orders")).timeout(Duration.ofSeconds(20))
          .header("Content-Type", "application/json").header("Authorization", "Basic " + auth)
          .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
      if (r.statusCode() >= 300) throw new ApiException(HttpStatus.BAD_GATEWAY, "Could not start payment. Please try again.");
      JsonNode d = json.readTree(r.body());
      return new GatewayOrder(d.path("id").asText(), d.path("amount").asLong(), d.path("currency").asText());
    } catch (ApiException e) { throw e; }
    catch (Exception e) { throw new ApiException(HttpStatus.BAD_GATEWAY, "Could not start payment. Please try again."); }
  }

  /** HMAC_SHA256(order_id|payment_id, secret), compared in constant time. */
  public boolean verify(String orderId, String paymentId, String signature) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(cfg.keySecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      byte[] expected = HexFormat.of().formatHex(mac.doFinal((orderId + "|" + paymentId).getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.UTF_8);
      return MessageDigest.isEqual(expected, (signature == null ? "" : signature).getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) { return false; }
  }
}
