package com.dunkvibes.api.cart;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.catalog.Views.ProductBasic;
import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.domain.*;
import com.dunkvibes.api.recovery.RecoveryService;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** The shopper's cart: one line per size, quantity 1 to 10, never more than is in stock. */
@RestController
@RequestMapping("/cart")
@PreAuthorize("hasRole('CUSTOMER')")
public class CartController {
  public record CartDto(@NotNull(message = "variantId must be a string") String variantId,
      @NotNull @Min(value = 0, message = "quantity must not be less than 0") @Max(value = 10, message = "quantity must not be greater than 10") Integer quantity) {}
  public record VariantWithProduct(String id, String productId, String size, int stock, String sku, ProductBasic product) {}
  public record Line(String id, String userId, String variantId, int quantity, Instant createdAt, Instant updatedAt, VariantWithProduct variant) {
    static Line of(CartItem c) {
      Variant v = c.getVariant();
      return new Line(c.getId(), c.getUserId(), c.getVariantId(), c.getQuantity(), c.getCreatedAt(), c.getUpdatedAt(),
          new VariantWithProduct(v.getId(), v.getProductId(), v.getSize(), v.getStock(), v.getSku(), ProductBasic.of(v.getProduct())));
    }
  }
  public record Item(String id, String userId, String variantId, int quantity, Instant createdAt, Instant updatedAt) {}

  private final CartItemRepository cart;
  private final VariantRepository variants;
  private final RecoveryService recovery;

  public CartController(CartItemRepository cart, VariantRepository variants, RecoveryService recovery) {
    this.cart = cart; this.variants = variants; this.recovery = recovery;
  }

  @GetMapping @Transactional(readOnly = true)
  public List<Line> get(@Me AuthUser me) { return cart.findFull(me.id()).stream().map(Line::of).toList(); }

  /** Sets the quantity for a size (0 removes it). */
  @PostMapping @Transactional
  public Object set(@Valid @RequestBody CartDto d, @Me AuthUser me) {
    if (d.quantity() == 0) {
      cart.deleteOne(me.id(), d.variantId());
      recovery.scheduleAbandonedCart(me.id());
      return Map.of("ok", true);
    }
    Variant v = variants.findById(d.variantId()).orElseThrow(() -> ApiException.bad("Invalid size"));
    if (v.getStock() < d.quantity()) throw ApiException.bad("Only " + v.getStock() + " left in stock");
    CartItem c = cart.findByUserIdAndVariantId(me.id(), d.variantId()).orElseGet(() -> {
      CartItem n = new CartItem(); n.setUserId(me.id()); n.setVariantId(d.variantId()); return n;
    });
    c.setQuantity(d.quantity());
    cart.saveAndFlush(c);
    recovery.scheduleAbandonedCart(me.id());
    return new Item(c.getId(), c.getUserId(), c.getVariantId(), c.getQuantity(), c.getCreatedAt(), c.getUpdatedAt());
  }

  @DeleteMapping("/{variantId}") @Transactional
  public Map<String, Boolean> remove(@PathVariable String variantId, @Me AuthUser me) {
    cart.deleteOne(me.id(), variantId);
    recovery.scheduleAbandonedCart(me.id());
    return Map.of("ok", true);
  }
}
