package com.dunkvibes.api.recovery;

import java.util.Map;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/** The shopper's choices about AI help calls (account settings). */
@RestController
@RequestMapping("/recovery")
@PreAuthorize("hasRole('CUSTOMER')")
public class RecoveryController {
  public record PaymentCalls(@NotNull(message = "enabled must be a boolean value") Boolean enabled) {}
  public record Consent(@NotNull(message = "enabled must be a boolean value") Boolean enabled, String phone) {}

  private final RecoveryService recovery;
  public RecoveryController(RecoveryService recovery) { this.recovery = recovery; }

  @GetMapping("/consent") public Map<String, Object> consent(@Me AuthUser me) { return recovery.getConsent(me.id()); }

  @PostMapping("/payment-calls") public Map<String, Boolean> paymentCalls(@Valid @RequestBody PaymentCalls d, @Me AuthUser me) { return recovery.setPaymentCalls(me.id(), d.enabled()); }

  @PostMapping("/consent")
  public Map<String, Boolean> setConsent(@Valid @RequestBody Consent d, @Me AuthUser me) {
    if (d.enabled() && (d.phone() == null || !d.phone().matches("^(?:\\+?91)?[6-9]\\d{9}$"))) throw ApiException.bad("Enter a valid Indian mobile number");
    return recovery.setConsent(me.id(), d.enabled(), d.phone());
  }
}
