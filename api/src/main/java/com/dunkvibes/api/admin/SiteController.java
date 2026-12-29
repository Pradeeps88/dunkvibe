package com.dunkvibes.api.admin;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.Audit;
import com.dunkvibes.api.common.DvProperties;
import com.dunkvibes.api.domain.SiteSetting;
import com.dunkvibes.api.domain.SiteSettingRepository;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/** Website content the admin edits (hero, story, lookbook images) and image uploads (Cloudinary in production). */
@RestController
public class SiteController {
  private static final Set<String> ALLOWED = Set.of("image/jpeg", "image/png", "image/webp", "image/avif");
  private static final Map<String, String> DEFAULTS = Map.of("hero", "/editorial/hero.jpg", "story", "/editorial/story.jpg", "lookbook", "/editorial/flatlay.jpg");

  public record SiteDto(@NotNull @jakarta.validation.constraints.Pattern(regexp = "hero|story|lookbook", message = "key must be one of the following values: hero, story, lookbook") String key,
      @NotNull(message = "value must be a string") String value) {}

  private final SiteSettingRepository settings;
  private final Audit audit;
  private final DvProperties props;
  private final ObjectMapper json;
  private final HttpClient http = HttpClient.newHttpClient();
  private final SecureRandom rng = new SecureRandom();

  public SiteController(SiteSettingRepository settings, Audit audit, DvProperties props, ObjectMapper json) {
    this.settings = settings; this.audit = audit; this.props = props; this.json = json;
  }

  @GetMapping("/site")
  public Map<String, String> site() {
    Map<String, String> out = new LinkedHashMap<>(DEFAULTS);
    settings.findAll().forEach(s -> out.put(s.getKey(), s.getValue()));
    return out;
  }

  @PreAuthorize("hasRole('ADMIN')") @PatchMapping("/manage/site")
  public Map<String, String> setSite(@Valid @RequestBody SiteDto d, @Me AuthUser me) {
    SiteSetting s = settings.findById(d.key()).orElseGet(() -> { SiteSetting n = new SiteSetting(); n.setKey(d.key()); return n; });
    s.setValue(d.value());
    settings.save(s);
    audit.log(me.id(), "SITE_" + d.key().toUpperCase(), "SiteSetting", d.key());
    return site();
  }

  @PreAuthorize("hasRole('ADMIN')") @PostMapping(value = "/manage/uploads", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public Map<String, String> upload(@RequestParam(value = "file", required = false) MultipartFile file, @Me AuthUser me) throws IOException, InterruptedException {
    if (file == null || file.isEmpty()) throw ApiException.bad("No file uploaded");
    if (!ALLOWED.contains(file.getContentType())) throw ApiException.bad("Only JPG, PNG, WEBP or AVIF images are allowed");
    String url = props.cloudinaryUrl().isBlank() ? toDisk(file) : toCloudinary(file);
    audit.log(me.id(), "UPLOAD_IMAGE", "File", url);
    return Map.of("url", url);
  }

  /** Development: saved under ./uploads and served at /api/uploads/... (production uses Cloudinary, which survives restarts). */
  private String toDisk(MultipartFile file) throws IOException {
    String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename();
    int dot = name.lastIndexOf('.');
    String ext = dot >= 0 ? name.substring(dot).toLowerCase().replaceAll("[^.a-z0-9]", "") : ".jpg";
    byte[] r = new byte[6]; rng.nextBytes(r);
    String out = System.currentTimeMillis() + "-" + HexFormat.of().formatHex(r) + (ext.isEmpty() ? ".jpg" : ext);
    Path dir = Path.of(props.uploadDir());
    Files.createDirectories(dir);
    file.transferTo(dir.resolve(out).toAbsolutePath());
    return "/uploads/" + out;
  }

  private String toCloudinary(MultipartFile file) throws IOException, InterruptedException {
    Matcher m = Pattern.compile("^cloudinary://([^:]+):([^@]+)@(.+)$").matcher(props.cloudinaryUrl());
    if (!m.matches()) throw ApiException.bad("CLOUDINARY_URL is invalid");
    String key = m.group(1), secret = m.group(2), cloud = m.group(3), folder = "dunkvibe";
    long ts = System.currentTimeMillis() / 1000;
    String signature;
    try {
      signature = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(("folder=" + folder + "&timestamp=" + ts + secret).getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) { throw new IllegalStateException(e); }
    String dataUri = "data:" + file.getContentType() + ";base64," + Base64.getEncoder().encodeToString(file.getBytes());
    String form = "file=" + enc(dataUri) + "&api_key=" + enc(key) + "&timestamp=" + ts + "&folder=" + folder + "&signature=" + signature;
    HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create("https://api.cloudinary.com/v1_1/" + cloud + "/image/upload"))
        .header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
    JsonNode d = json.readTree(r.body());
    if (r.statusCode() >= 300) throw ApiException.bad("Image upload failed: " + d.path("error").path("message").asText(String.valueOf(r.statusCode())));
    return d.path("secure_url").asText();
  }

  private static String enc(String s) { return java.net.URLEncoder.encode(s, StandardCharsets.UTF_8); }

  /** Uploaded files in development, cached for 30 days like before. */
  @GetMapping("/uploads/{name:.+}")
  public ResponseEntity<byte[]> file(@PathVariable String name) throws IOException {
    if (!name.matches("[\\w.-]+")) throw ApiException.notFound("Not found");
    Path p = Path.of(props.uploadDir()).resolve(name).normalize();
    if (!p.startsWith(Path.of(props.uploadDir()).normalize()) || !Files.isRegularFile(p)) throw ApiException.notFound("Not found");
    String type = Files.probeContentType(p);
    return ResponseEntity.ok().cacheControl(CacheControl.maxAge(java.time.Duration.ofDays(30)))
        .contentType(type == null ? MediaType.APPLICATION_OCTET_STREAM : MediaType.parseMediaType(type)).body(Files.readAllBytes(p));
  }
}
