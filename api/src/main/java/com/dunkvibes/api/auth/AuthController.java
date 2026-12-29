package com.dunkvibes.api.auth;

import java.time.Instant;
import java.util.Map;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.domain.User;
import com.dunkvibes.api.domain.UserRepository;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.JwtService;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Sign-up (with an email code), sign-in per portal, password reset. */
@RestController
@RequestMapping("/auth")
public class AuthController {
  static final String PASSWORD_RULE = "^(?=.*[A-Za-z])(?=.*\\d).+$";

  public record SendOtp(@NotNull @Email(message = "Enter a valid email address") String email) {}
  public record Register(
      @NotNull @Size(min = 2, message = "name must be longer than or equal to 2 characters") String name,
      @NotNull @Email(message = "email must be an email") String email,
      @NotNull @Size(min = 8, message = "password must be longer than or equal to 8 characters") @Pattern(regexp = PASSWORD_RULE, message = "Password must contain letters and numbers") String password,
      @NotNull @Pattern(regexp = "^[6-9]\\d{9}$", message = "Enter a valid 10-digit Indian mobile number") String phone,
      @NotNull @Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits") String otp) {}
  public record Login(@NotNull @Email(message = "email must be an email") String email, @NotNull(message = "password must be a string") String password,
      @NotNull @Pattern(regexp = "CUSTOMER|ADMIN", message = "portal must be one of the following values: CUSTOMER, ADMIN") String portal, Boolean rememberMe) {}
  public record Reset(@NotNull @Email(message = "Enter a valid email address") String email,
      @NotNull @Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits") String otp,
      @NotNull @Size(min = 8, message = "password must be longer than or equal to 8 characters") @Pattern(regexp = PASSWORD_RULE, message = "Password must contain letters and numbers") String password) {}
  public record Session(String accessToken, boolean remember, AuthUser user) {}

  private final UserRepository users;
  private final OtpService otp;
  private final JwtService jwt;
  private final PasswordEncoder passwords;

  public AuthController(UserRepository users, OtpService otp, JwtService jwt, PasswordEncoder passwords) {
    this.users = users; this.otp = otp; this.jwt = jwt; this.passwords = passwords;
  }

  private Session session(User u, boolean remember) {
    return new Session(jwt.sign(u.getId(), u.getRole(), remember), remember, new AuthUser(u.getId(), u.getEmail(), u.getRole(), u.getName()));
  }

  @PostMapping("/otp/send") public Map<String, Object> sendOtp(@Valid @RequestBody SendOtp d) { return otp.send(d.email(), "REGISTER"); }

  @PostMapping("/password/forgot") public Map<String, Object> forgot(@Valid @RequestBody SendOtp d) { return otp.send(d.email(), "RESET"); }

  @PostMapping("/register") @Transactional
  public Session register(@Valid @RequestBody Register d) {
    String email = d.email().toLowerCase();
    if (users.findByEmail(email).isPresent()) throw ApiException.conflict("Email already registered");
    if (users.findByPhone(d.phone()).isPresent()) throw ApiException.conflict("Mobile number already registered");
    otp.verify(email, d.otp(), "REGISTER");
    User u = new User();
    u.setName(d.name()); u.setEmail(email); u.setPhone(d.phone()); u.setEmailVerified(true);
    u.setPassword(passwords.encode(d.password())); u.setRole("CUSTOMER");
    users.save(u);
    return session(u, false);
  }

  @PostMapping("/login") @Transactional(readOnly = true)
  public Session login(@Valid @RequestBody Login d) {
    User u = users.findByEmail(d.email().toLowerCase()).orElse(null);
    if (u == null || !u.isActive() || !passwords.matches(d.password(), u.getPassword())) throw ApiException.unauthorized("Invalid credentials");
    // each portal admits only its own role
    if (!u.getRole().equals(d.portal())) throw ApiException.unauthorized("This account cannot sign in to the " + d.portal().toLowerCase() + " portal");
    return session(u, Boolean.TRUE.equals(d.rememberMe()));
  }

  @PostMapping("/password/reset") @Transactional
  public Map<String, Boolean> reset(@Valid @RequestBody Reset d) {
    String email = d.email().toLowerCase().trim();
    otp.verify(email, d.otp(), "RESET");
    User u = users.findByEmail(email).filter(User::isActive).orElseThrow(() -> ApiException.unauthorized("Account not found"));
    u.setPassword(passwords.encode(d.password()));
    u.setPasswordChangedAt(Instant.now()); // ends every session started before the reset
    return Map.of("ok", true);
  }

  @GetMapping("/me") public AuthUser me(@Me AuthUser me) { return me; }
}
