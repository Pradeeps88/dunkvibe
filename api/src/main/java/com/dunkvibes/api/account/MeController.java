package com.dunkvibes.api.account;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.domain.*;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The signed-in shopper's own profile, password, saved addresses and saved payment methods. */
@RestController
@RequestMapping("/me")
public class MeController {
  static final String MOBILE = "^[6-9]\\d{9}$";

  public record Profile(String id, String name, String email, String phone, String role, Instant createdAt) {
    static Profile of(User u) { return new Profile(u.getId(), u.getName(), u.getEmail(), u.getPhone(), u.getRole(), u.getCreatedAt()); }
  }
  public record ProfileDto(@Size(min = 2, max = 60, message = "name must be between 2 and 60 characters") String name,
      @Pattern(regexp = MOBILE, message = "Enter a valid 10-digit mobile number") String phone) {}
  public record PasswordDto(@NotNull(message = "currentPassword must be a string") String currentPassword,
      @NotNull @Size(min = 8, message = "New password must be at least 8 characters") String newPassword) {}
  public record AddressDto(
      @Pattern(regexp = "Home|Work|Other", message = "label must be one of the following values: Home, Work, Other") String label,
      @NotNull @Size(min = 2, message = "fullName must be longer than or equal to 2 characters") String fullName,
      @NotNull @Pattern(regexp = MOBILE, message = "Enter a valid 10-digit mobile number") String phone,
      @NotNull @Size(min = 3, message = "line1 must be longer than or equal to 3 characters") String line1,
      String line2, String landmark,
      @NotNull @Size(min = 2, message = "city must be longer than or equal to 2 characters") String city,
      @NotNull @Size(min = 2, message = "state must be longer than or equal to 2 characters") String state,
      @NotNull @Pattern(regexp = "^\\d{6}$", message = "Enter a valid 6-digit pincode") String pincode,
      Boolean isDefault) {}
  public record PaymentDto(
      @NotNull @Pattern(regexp = "UPI|CARD", message = "type must be one of the following values: UPI, CARD") String type,
      @Pattern(regexp = "^[\\w.\\-]{2,}@[a-zA-Z]{2,}$", message = "Enter a valid UPI ID, e.g. name@okaxis") String upiId,
      @Pattern(regexp = "Visa|Mastercard|RuPay|Amex|Other", message = "cardBrand must be one of the following values: Visa, Mastercard, RuPay, Amex, Other") String cardBrand,
      @Pattern(regexp = "^\\d{4}$", message = "Enter the last 4 digits of the card") String cardLast4,
      @Pattern(regexp = "^(0[1-9]|1[0-2])/\\d{2}$", message = "Expiry must be MM/YY") String cardExpiry,
      @Size(max = 60, message = "nameOnCard must be shorter than or equal to 60 characters") String nameOnCard,
      Boolean isDefault) {}
  public record AddressView(String id, String userId, String label, String fullName, String phone, String line1, String line2, String landmark,
      String city, String state, String pincode, boolean isDefault, Instant createdAt, Instant updatedAt) {
    static AddressView of(Address a) {
      return new AddressView(a.getId(), a.getUserId(), a.getLabel(), a.getFullName(), a.getPhone(), a.getLine1(), a.getLine2(), a.getLandmark(),
          a.getCity(), a.getState(), a.getPincode(), a.isDefault(), a.getCreatedAt(), a.getUpdatedAt());
    }
  }
  public record PaymentView(String id, String userId, String type, String upiId, String cardBrand, String cardLast4, String cardExpiry,
      String nameOnCard, boolean isDefault, Instant createdAt) {
    static PaymentView of(PaymentMethod p) {
      return new PaymentView(p.getId(), p.getUserId(), p.getType(), p.getUpiId(), p.getCardBrand(), p.getCardLast4(), p.getCardExpiry(),
          p.getNameOnCard(), p.isDefault(), p.getCreatedAt());
    }
  }

  private final UserRepository users;
  private final AddressRepository addresses;
  private final PaymentMethodRepository payments;
  private final PasswordEncoder passwords;

  public MeController(UserRepository users, AddressRepository addresses, PaymentMethodRepository payments, PasswordEncoder passwords) {
    this.users = users; this.addresses = addresses; this.payments = payments; this.passwords = passwords;
  }

  @GetMapping("/profile") @Transactional(readOnly = true)
  public Profile profile(@Me AuthUser me) { return Profile.of(users.findById(me.id()).orElseThrow()); }

  @PatchMapping("/profile") @Transactional
  public Profile updateProfile(@Me AuthUser me, @Valid @RequestBody ProfileDto d) {
    if (d.phone() != null && users.existsByPhoneAndIdNot(d.phone(), me.id())) throw ApiException.bad("This mobile number is already used by another account");
    User u = users.findById(me.id()).orElseThrow();
    if (d.name() != null) u.setName(d.name().trim());
    if (d.phone() != null) u.setPhone(d.phone());
    users.saveAndFlush(u);
    return Profile.of(u);
  }

  @PostMapping("/password") @Transactional
  public Map<String, Boolean> changePassword(@Me AuthUser me, @Valid @RequestBody PasswordDto d) {
    User u = users.findById(me.id()).orElseThrow();
    if (!passwords.matches(d.currentPassword(), u.getPassword())) throw ApiException.bad("Current password is incorrect");
    u.setPassword(passwords.encode(d.newPassword()));
    u.setPasswordChangedAt(Instant.now());
    return Map.of("ok", true);
  }

  // ---- addresses ----
  @GetMapping("/addresses") @Transactional(readOnly = true)
  public List<AddressView> addresses(@Me AuthUser me) { return addresses.findByUserIdOrderByIsDefaultDescCreatedAtDesc(me.id()).stream().map(AddressView::of).toList(); }

  @PostMapping("/addresses") @Transactional
  public AddressView addAddress(@Me AuthUser me, @Valid @RequestBody AddressDto d) {
    long count = addresses.countByUserId(me.id());
    if (count >= 10) throw ApiException.bad("You can save up to 10 addresses");
    boolean isDefault = Boolean.TRUE.equals(d.isDefault()) || count == 0;
    if (isDefault) addresses.clearDefault(me.id());
    Address a = new Address();
    a.setUserId(me.id());
    apply(a, d);
    a.setDefault(isDefault);
    return AddressView.of(addresses.saveAndFlush(a));
  }

  @PatchMapping("/addresses/{id}") @Transactional
  public AddressView updateAddress(@Me AuthUser me, @PathVariable String id, @Valid @RequestBody AddressDto d) {
    Address a = ownAddress(me.id(), id);
    if (Boolean.TRUE.equals(d.isDefault())) { addresses.clearDefault(me.id()); a = ownAddress(me.id(), id); }
    apply(a, d);
    if (d.isDefault() != null) a.setDefault(d.isDefault());
    return AddressView.of(addresses.saveAndFlush(a));
  }

  private static void apply(Address a, AddressDto d) {
    if (d.label() != null) a.setLabel(d.label());
    a.setFullName(d.fullName()); a.setPhone(d.phone()); a.setLine1(d.line1());
    if (d.line2() != null) a.setLine2(d.line2());
    if (d.landmark() != null) a.setLandmark(d.landmark());
    a.setCity(d.city()); a.setState(d.state()); a.setPincode(d.pincode());
  }

  @PostMapping("/addresses/{id}/default") @Transactional
  public Map<String, Boolean> defaultAddress(@Me AuthUser me, @PathVariable String id) {
    ownAddress(me.id(), id);
    addresses.clearDefault(me.id());
    ownAddress(me.id(), id).setDefault(true);
    return Map.of("ok", true);
  }

  @DeleteMapping("/addresses/{id}") @Transactional
  public Map<String, Boolean> deleteAddress(@Me AuthUser me, @PathVariable String id) {
    Address a = ownAddress(me.id(), id);
    addresses.delete(a);
    addresses.flush();
    if (a.isDefault()) addresses.findFirstByUserIdOrderByCreatedAtDesc(me.id()).ifPresent(n -> n.setDefault(true));
    return Map.of("ok", true);
  }

  // ---- saved payment methods ----
  @GetMapping("/payment-methods") @Transactional(readOnly = true)
  public List<PaymentView> payments(@Me AuthUser me) { return payments.findByUserIdOrderByIsDefaultDescCreatedAtDesc(me.id()).stream().map(PaymentView::of).toList(); }

  @PostMapping("/payment-methods") @Transactional
  public PaymentView addPayment(@Me AuthUser me, @Valid @RequestBody PaymentDto d) {
    PaymentMethod p = new PaymentMethod();
    p.setUserId(me.id()); p.setType(d.type());
    if ("UPI".equals(d.type())) {
      if (d.upiId() == null) throw ApiException.bad("Enter your UPI ID");
      p.setUpiId(d.upiId().toLowerCase());
    } else {
      if (d.cardLast4() == null || d.cardExpiry() == null || d.cardBrand() == null) throw ApiException.bad("Enter card type, last 4 digits and expiry");
      p.setCardBrand(d.cardBrand()); p.setCardLast4(d.cardLast4()); p.setCardExpiry(d.cardExpiry()); p.setNameOnCard(d.nameOnCard());
    }
    long count = payments.countByUserId(me.id());
    if (count >= 10) throw ApiException.bad("You can save up to 10 payment methods");
    p.setDefault(Boolean.TRUE.equals(d.isDefault()) || count == 0);
    if (p.isDefault()) payments.clearDefault(me.id());
    return PaymentView.of(payments.saveAndFlush(p));
  }

  @PostMapping("/payment-methods/{id}/default") @Transactional
  public Map<String, Boolean> defaultPayment(@Me AuthUser me, @PathVariable String id) {
    ownPayment(me.id(), id);
    payments.clearDefault(me.id());
    ownPayment(me.id(), id).setDefault(true);
    return Map.of("ok", true);
  }

  @DeleteMapping("/payment-methods/{id}") @Transactional
  public Map<String, Boolean> deletePayment(@Me AuthUser me, @PathVariable String id) {
    PaymentMethod p = ownPayment(me.id(), id);
    payments.delete(p);
    payments.flush();
    if (p.isDefault()) payments.findFirstByUserIdOrderByCreatedAtDesc(me.id()).ifPresent(n -> n.setDefault(true));
    return Map.of("ok", true);
  }

  private Address ownAddress(String userId, String id) { return addresses.findByIdAndUserId(id, userId).orElseThrow(() -> ApiException.notFound("Address not found")); }
  private PaymentMethod ownPayment(String userId, String id) { return payments.findByIdAndUserId(id, userId).orElseThrow(() -> ApiException.notFound("Payment method not found")); }
}
