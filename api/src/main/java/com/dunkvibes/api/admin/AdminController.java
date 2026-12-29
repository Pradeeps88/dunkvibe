package com.dunkvibes.api.admin;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.Audit;
import com.dunkvibes.api.domain.*;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The admin dashboard's numbers, the audit log and user management. */
@RestController
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {
  public record UserView(String id, String name, String email, String role, boolean isActive, Instant createdAt) {
    static UserView of(User u) { return new UserView(u.getId(), u.getName(), u.getEmail(), u.getRole(), u.isActive(), u.getCreatedAt()); }
  }
  public record CreateUser(@NotNull @Size(min = 2, message = "name must be longer than or equal to 2 characters") String name,
      @NotNull @Email(message = "email must be an email") String email,
      @NotNull @Size(min = 8, message = "password must be longer than or equal to 8 characters") String password,
      @NotNull @Pattern(regexp = "CUSTOMER|ADMIN", message = "role must be one of the following values: CUSTOMER, ADMIN") String role) {}
  public record UpdateUser(@Pattern(regexp = "CUSTOMER|ADMIN", message = "role must be one of the following values: CUSTOMER, ADMIN") String role, Boolean isActive) {}
  public record AuditUser(String name, String role) {}
  public record AuditView(String id, String userId, String action, String entity, String entityId, Instant createdAt, AuditUser user) {}

  private final OrderRepository orders;
  private final UserRepository users;
  private final ProductRepository products;
  private final VariantRepository variants;
  private final AuditLogRepository audits;
  private final Audit audit;
  private final PasswordEncoder passwords;

  public AdminController(OrderRepository orders, UserRepository users, ProductRepository products, VariantRepository variants,
      AuditLogRepository audits, Audit audit, PasswordEncoder passwords) {
    this.orders = orders; this.users = users; this.products = products; this.variants = variants; this.audits = audits; this.audit = audit; this.passwords = passwords;
  }

  @GetMapping("/admin/stats") @Transactional(readOnly = true)
  public Map<String, Object> stats() {
    Map<String, Long> byStatus = new LinkedHashMap<>();
    for (Object[] r : orders.countByStatus()) byStatus.put((String) r[0], (Long) r[1]);
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("revenue", orders.revenue()); out.put("orders", orders.count()); out.put("customers", users.countByRole("CUSTOMER"));
    out.put("products", products.countByActiveTrue()); out.put("lowStock", variants.countByStockLessThanEqual(5)); out.put("byStatus", byStatus);
    return out;
  }

  @GetMapping("/admin/audit") @Transactional(readOnly = true)
  public List<AuditView> audit() {
    return audits.findRecent(PageRequest.of(0, 100)).stream().map(a -> new AuditView(a.getId(), a.getUserId(), a.getAction(), a.getEntity(),
        a.getEntityId(), a.getCreatedAt(), new AuditUser(a.getUser().getName(), a.getUser().getRole()))).toList();
  }

  @GetMapping("/users") @Transactional(readOnly = true)
  public List<UserView> users(@RequestParam(required = false) String role) {
    var rows = role == null || role.isBlank() ? users.findAllByOrderByCreatedAtDesc() : users.findByRoleOrderByCreatedAtDesc(role);
    return rows.stream().map(UserView::of).toList();
  }

  @PostMapping("/users") @Transactional
  public UserView create(@Valid @RequestBody CreateUser d, @Me AuthUser me) {
    String email = d.email().toLowerCase();
    if (users.findByEmail(email).isPresent()) throw ApiException.conflict("Email already registered");
    User u = new User();
    u.setName(d.name()); u.setEmail(email); u.setPassword(passwords.encode(d.password())); u.setRole(d.role());
    users.save(u);
    audit.log(me.id(), "CREATE_" + d.role(), "User", u.getId());
    return UserView.of(u);
  }

  @PatchMapping("/users/{id}") @Transactional
  public UserView update(@PathVariable String id, @Valid @RequestBody UpdateUser d, @Me AuthUser me) {
    User u = users.findById(id).orElseThrow(() -> ApiException.notFound("User not found"));
    if (d.role() != null) u.setRole(d.role());
    if (d.isActive() != null) u.setActive(d.isActive());
    audit.log(me.id(), "UPDATE_USER", "User", id);
    return UserView.of(u);
  }
}
