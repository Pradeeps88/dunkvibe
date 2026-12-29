package com.dunkvibes.api.orders;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.orders.OrderViews.OrderView;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/orders")
public class OrderController {
  public record CheckoutDto(@NotNull @Size(min = 5, message = "address must be longer than or equal to 5 characters") String address,
      @NotNull(message = "city must be a string") String city,
      @NotNull @Pattern(regexp = "^\\d{6}$", message = "Pincode must be 6 digits") String pincode,
      @NotNull @Pattern(regexp = "^(?:\\+?91)?[6-9]\\d{9}$", message = "Enter a valid Indian mobile number") String phone,
      @NotNull @Pattern(regexp = "COD|PREPAID", message = "paymentMode must be one of the following values: COD, PREPAID") String paymentMode) {}
  public record StatusDto(@NotNull @Pattern(regexp = "PLACED|CONFIRMED|SHIPPED|DELIVERED|CANCELLED", message = "status must be one of the following values: PLACED, CONFIRMED, SHIPPED, DELIVERED, CANCELLED") String status) {}
  public record VerifyDto(@NotNull String razorpay_order_id, @NotNull String razorpay_payment_id, @NotNull String razorpay_signature) {}

  private final OrderService orders;
  public OrderController(OrderService orders) { this.orders = orders; }

  @PreAuthorize("hasRole('CUSTOMER')") @PostMapping
  public OrderView checkout(@Valid @RequestBody CheckoutDto d, @Me AuthUser me) {
    return orders.checkout(new OrderService.Checkout(d.address(), d.city(), d.pincode(), d.phone(), d.paymentMode()), me.id());
  }

  @PreAuthorize("hasRole('CUSTOMER')") @PostMapping("/mine/{id}/verify-payment")
  public OrderView verify(@PathVariable String id, @Valid @RequestBody VerifyDto d, @Me AuthUser me) {
    return orders.verifyPayment(id, me.id(), d.razorpay_order_id(), d.razorpay_payment_id(), d.razorpay_signature());
  }

  @PreAuthorize("hasRole('CUSTOMER')") @PostMapping("/mine/{id}/demo-pay")
  public OrderView demoPay(@PathVariable String id, @Me AuthUser me) { return orders.demoPay(id, me.id()); }

  @PreAuthorize("hasRole('CUSTOMER')") @PostMapping("/mine/{id}/payment-failed")
  public Object paymentFailed(@PathVariable String id, @Me AuthUser me) { return orders.paymentFailed(id, me.id()); }

  @PreAuthorize("hasRole('CUSTOMER')") @GetMapping("/mine")
  public List<OrderView> mine(@Me AuthUser me) { return orders.mine(me.id()); }

  @PreAuthorize("hasRole('CUSTOMER')") @PatchMapping("/mine/{id}/cancel")
  public OrderView cancel(@PathVariable String id, @Me AuthUser me) { return orders.cancelMine(id, me.id()); }

  @PreAuthorize("hasRole('ADMIN')") @GetMapping
  public List<OrderView> all(@RequestParam(required = false) String status) { return orders.all(status); }

  @PreAuthorize("hasRole('ADMIN')") @PatchMapping("/{id}/status")
  public OrderView status(@PathVariable String id, @Valid @RequestBody StatusDto d, @Me AuthUser me) { return orders.adminStatus(id, d.status(), me.id()); }
}
