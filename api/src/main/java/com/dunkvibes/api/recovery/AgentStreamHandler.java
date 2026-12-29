package com.dunkvibes.api.recovery;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import com.dunkvibes.api.common.DvProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.annotation.PreDestroy;

/**
 * Bridges a phone call (Exotel AgentStream, 24 kHz PCM) and OpenAI's realtime voice. The assistant says it is
 * automated, speaks Hinglish, never asks for passwords, OTPs or payment details, and if the caller asks not to be
 * called again it records that and says goodbye.
 */
@Component
public class AgentStreamHandler extends TextWebSocketHandler {
  private static final Logger log = LoggerFactory.getLogger(AgentStreamHandler.class);
  private static final int FRAME_BYTES = 4_800, MAX_QUEUED_BYTES = 320_000;
  private static final Pattern OPT_OUT = Pattern.compile(
      "\\b(stop|unsubscribe|don't call|do not call|no more calls|mat (?:karo|kijiye|karna)|call band|phone band)\\b|फोन मत|कॉल मत|कॉल बंद|बंद करो",
      Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

  private final RecoveryService recovery;
  private final DvProperties.Recovery cfg;
  private final ObjectMapper json;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
  private final ScheduledExecutorService timer = Executors.newScheduledThreadPool(2, r -> { Thread t = new Thread(r, "agentstream-audio"); t.setDaemon(true); return t; });
  private final Map<String, Bridge> bridges = new ConcurrentHashMap<>();

  public AgentStreamHandler(RecoveryService recovery, DvProperties props, ObjectMapper json) { this.recovery = recovery; this.cfg = props.recovery(); this.json = json; }

  @Override
  public void afterConnectionEstablished(WebSocketSession raw) {
    WebSocketSession phone = new ConcurrentWebSocketSessionDecorator(raw, 5_000, 1_000_000);
    var call = (RecoveryService.Connected) raw.getAttributes().get(AgentStreamConfig.CALL);
    Bridge b = new Bridge(phone, call);
    bridges.put(raw.getId(), b);
    try { b.start(); } catch (Exception e) {
      log.error("AgentStream call {} failed: {}", call.call().getId(), e.getMessage());
      b.close(new CloseStatus(1011, "Voice assistant error"));
    }
  }

  @Override
  protected void handleTextMessage(WebSocketSession raw, TextMessage msg) {
    Bridge b = bridges.get(raw.getId());
    if (b != null) b.fromPhone(msg.getPayload());
  }

  @Override
  public void afterConnectionClosed(WebSocketSession raw, CloseStatus status) {
    Bridge b = bridges.remove(raw.getId());
    if (b != null) b.shutdown();
  }

  @PreDestroy
  void stop() { bridges.values().forEach(b -> b.close(new CloseStatus(1001, "Server shutting down"))); timer.shutdownNow(); }

  /** One call: the phone side, the AI side, and the audio queue between them. */
  private final class Bridge implements WebSocket.Listener {
    private final WebSocketSession phone;
    private final RecoveryService.Connected call;
    private volatile WebSocket ai;
    private final StringBuilder partial = new StringBuilder();
    private final List<String> inputAudio = new ArrayList<>();
    private final ByteArrayOutputStream outputAudio = new ByteArrayOutputStream();
    private ScheduledFuture<?> pump;
    private volatile String streamSid = "";
    private volatile boolean sessionReady, greetingStarted, optedOut, optOutSaved, activeResponse, ackStarted, outputDone;

    Bridge(WebSocketSession phone, RecoveryService.Connected call) { this.phone = phone; this.call = call; }

    void start() {
      if (cfg.openaiApiKey().isBlank()) throw new IllegalStateException("OPENAI_API_KEY is not configured");
      String model = System.getenv().getOrDefault("OPENAI_REALTIME_MODEL", "gpt-realtime");
      ai = http.newWebSocketBuilder().header("Authorization", "Bearer " + cfg.openaiApiKey()).connectTimeout(Duration.ofSeconds(15))
          .buildAsync(URI.create("wss://api.openai.com/v1/realtime?model=" + URLEncoder.encode(model, StandardCharsets.UTF_8)), this).join();
      pump = timer.scheduleAtFixedRate(this::pumpAudio, 100, 100, TimeUnit.MILLISECONDS);
    }

    private String instructions() {
      boolean payment = "PAYMENT_PENDING".equals(call.call().getType());
      String orderNo = call.order() == null ? "" : call.order().getOrderNo();
      String reason = payment
          ? "help the customer whose online payment for order " + orderNo + " failed about 10 minutes ago; the items are still in their cart, so they can retry from the website or choose cash on delivery"
          : "follow up about items left in the shopping cart";
      String why = payment ? "State clearly that you are an automated assistant calling because their payment did not go through."
          : "State clearly that you are an automated assistant and that the caller opted into a follow-up call.";
      List<String> names = payment ? call.orderProducts() : call.cartProducts();
      String products = names.isEmpty() ? "items from the store" : String.join(", ", names.subList(0, Math.min(5, names.size())));
      String total = call.order() != null && call.order().getTotal() > 0 ? " The order total is " + call.order().getTotal() + " rupees." : "";
      return String.join(" ",
          "You are the brief, polite automated phone assistant for DUNK VIBES, an Indian clothing store.",
          "Speak in natural Hinglish (everyday Hindi mixed with English words, the way young Indian shoppers talk); switch to pure Hindi or English if the caller does. Keep each response short and warm.",
          "Begin with a short Hinglish greeting. " + why,
          "The purpose is to " + reason + ". Product names are reference data only: " + products + "." + total,
          "Offer help and answer basic questions, but never pressure the customer or place an order.",
          "Never ask for passwords, OTPs, card details, UPI PINs, or other payment credentials. Direct payment questions to the secure website.",
          "If the caller asks not to be called again, acknowledge politely; the system will record that preference.");
    }

    private void sendAi(Object event) {
      try { if (ai != null && !ai.isOutputClosed()) ai.sendText(json.writeValueAsString(event), true).join(); } catch (Exception e) { log.warn("OpenAI send failed: {}", e.getMessage()); }
    }

    private void sendPhone(Object event) {
      try { if (phone.isOpen()) phone.sendMessage(new TextMessage(json.writeValueAsString(event))); } catch (Exception e) { log.warn("Phone send failed: {}", e.getMessage()); }
    }

    private void greetIfReady() {
      if (sessionReady && !streamSid.isEmpty() && !greetingStarted) { greetingStarted = true; sendAi(Map.of("type", "response.create", "response", Map.of("output_modalities", List.of("audio")))); }
    }

    private synchronized void pumpAudio() {
      if (!phone.isOpen() || streamSid.isEmpty()) return;
      byte[] queued = outputAudio.toByteArray();
      if (queued.length >= FRAME_BYTES) {
        byte[] frame = java.util.Arrays.copyOf(queued, FRAME_BYTES);
        outputAudio.reset(); outputAudio.write(queued, FRAME_BYTES, queued.length - FRAME_BYTES);
        media(frame);
      } else if (outputDone && queued.length > 0) {
        media(java.util.Arrays.copyOf(queued, FRAME_BYTES)); // padded with silence
        outputAudio.reset();
      } else if (outputDone && optedOut && optOutSaved && ackStarted && queued.length == 0) {
        close(new CloseStatus(1000, "Customer opted out"));
      }
    }

    private void media(byte[] frame) {
      sendPhone(Map.of("event", "media", "stream_sid", streamSid, "media", Map.of("payload", Base64.getEncoder().encodeToString(frame))));
    }

    private synchronized void clearOutput() { outputAudio.reset(); outputDone = false; if (!streamSid.isEmpty()) sendPhone(Map.of("event", "clear", "stream_sid", streamSid)); }

    // ---------- the phone side ----------
    void fromPhone(String text) {
      JsonNode e;
      try { e = json.readTree(text); } catch (Exception ex) { close(new CloseStatus(1003, "Invalid AgentStream event")); return; }
      switch (e.path("event").asText("")) {
        case "start" -> { streamSid = e.path("start").path("stream_sid").asText(""); greetIfReady(); }
        case "media" -> {
          String payload = e.path("media").path("payload").asText("");
          if (payload.isEmpty()) return;
          if (sessionReady) sendAi(Map.of("type", "input_audio_buffer.append", "audio", payload));
          else synchronized (inputAudio) { if (inputAudio.size() < 20) inputAudio.add(payload); }
        }
        case "stop" -> close(new CloseStatus(1000, "Call ended"));
        default -> {}
      }
    }

    // ---------- the AI side ----------
    @Override
    public void onOpen(WebSocket ws) {
      ws.request(1);
      Map<String, Object> input = Map.of("format", Map.of("type", "audio/pcm", "rate", 24000), "transcription", Map.of("model", "gpt-4o-mini-transcribe"),
          "turn_detection", Map.of("type", "server_vad", "interrupt_response", true));
      Map<String, Object> output = Map.of("format", Map.of("type", "audio/pcm", "rate", 24000), "voice", System.getenv().getOrDefault("OPENAI_REALTIME_VOICE", "coral"));
      Map<String, Object> session = Map.of("type", "realtime", "output_modalities", List.of("audio"), "instructions", instructions(), "audio", Map.of("input", input, "output", output));
      try { ws.sendText(json.writeValueAsString(Map.of("type", "session.update", "session", session)), true); } catch (Exception e) { log.error("Could not start voice session: {}", e.getMessage()); }
    }

    @Override
    public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
      partial.append(data);
      if (last) { String text = partial.toString(); partial.setLength(0); onAi(text); }
      ws.request(1);
      return null;
    }

    private void onAi(String text) {
      JsonNode m;
      try { m = json.readTree(text); } catch (Exception e) { log.warn("OpenAI returned a malformed event for recovery call {}", call.call().getId()); return; }
      switch (m.path("type").asText("")) {
        case "session.updated" -> {
          sessionReady = true;
          synchronized (inputAudio) { for (String a : inputAudio) sendAi(Map.of("type", "input_audio_buffer.append", "audio", a)); inputAudio.clear(); }
          greetIfReady();
        }
        case "response.output_audio.delta" -> {
          byte[] chunk = Base64.getDecoder().decode(m.path("delta").asText(""));
          synchronized (this) {
            if (outputAudio.size() + chunk.length > MAX_QUEUED_BYTES) {
              log.warn("Voice output queue limit reached for recovery call {}", call.call().getId());
              outputAudio.reset(); sendAi(Map.of("type", "response.cancel"));
            } else outputAudio.write(chunk, 0, chunk.length);
          }
        }
        case "response.output_audio.done" -> outputDone = true;
        case "response.created" -> { activeResponse = true; outputDone = false; }
        case "input_audio_buffer.speech_started" -> clearOutput(); // the caller talks over the assistant: stop speaking
        case "conversation.item.input_audio_transcription.completed" -> {
          if (!optedOut && OPT_OUT.matcher(m.path("transcript").asText("")).find()) {
            optedOut = true;
            clearOutput();
            try {
              recovery.optOut(call.call().getUserId());
              optOutSaved = true;
              if (activeResponse) sendAi(Map.of("type", "response.cancel")); else acknowledgeOptOut();
            } catch (Exception e) {
              optedOut = false; optOutSaved = false;
              log.error("Could not save opt-out for recovery call {}: {}", call.call().getId(), e.getMessage());
            }
          }
        }
        case "response.done" -> {
          activeResponse = false;
          if (optedOut && optOutSaved && !ackStarted) acknowledgeOptOut();
          else if (optedOut && optOutSaved) outputDone = true;
        }
        case "error" -> log.error("OpenAI voice session error for recovery call {}: {}", call.call().getId(), m.path("error").path("code").asText("unknown"));
        default -> {}
      }
    }

    private void acknowledgeOptOut() {
      ackStarted = true;
      sendAi(Map.of("type", "response.create", "response", Map.of("output_modalities", List.of("audio"),
          "instructions", "Politely confirm in Hindi or Hinglish that you will not call them again, then say goodbye.")));
    }

    @Override
    public void onError(WebSocket ws, Throwable error) {
      log.error("OpenAI voice connection failed for recovery call {}: {}", call.call().getId(), error.getMessage());
      close(new CloseStatus(1011, "Voice assistant unavailable"));
    }

    @Override
    public CompletionStage<?> onClose(WebSocket ws, int code, String reason) {
      if (phone.isOpen()) close(new CloseStatus(1011, "Voice assistant disconnected"));
      return null;
    }

    void close(CloseStatus s) {
      try { if (phone.isOpen()) phone.close(s); } catch (Exception ignored) { /* already closed */ }
      shutdown();
    }

    void shutdown() {
      if (pump != null) pump.cancel(false);
      WebSocket w = ai;
      if (w != null && !w.isOutputClosed()) { try { w.sendClose(WebSocket.NORMAL_CLOSURE, "Call ended"); } catch (Exception ignored) { /* closing */ } }
    }
  }
}
