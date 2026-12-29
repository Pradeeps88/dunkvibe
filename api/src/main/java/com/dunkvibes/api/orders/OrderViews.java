package com.dunkvibes.api.orders;

import java.time.Instant;
import java.util.List;

import com.dunkvibes.api.domain.Order;
import com.dunkvibes.api.domain.OrderItem;
import com.dunkvibes.api.domain.Product;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;

/** Order responses as the storefront and admin read them: items, user and payment appear only where asked for. */
public final class OrderViews {
  private OrderViews() {}

  public record Thumb(String name, String slug, String imageUrl, String color) {
    static Thumb of(Product p) { return new Thumb(p.getName(), p.getSlug(), p.getImageUrl(), p.getColor()); }
  }
  public record VariantThumb(Thumb product) {}
  public record Item(String id, String orderId, String variantId, String productName, String size, int price, int quantity,
      @JsonInclude(Include.NON_NULL) VariantThumb variant) {
    static Item of(OrderItem i, boolean thumb) {
      return new Item(i.getId(), i.getOrderId(), i.getVariantId(), i.getProductName(), i.getSize(), i.getPrice(), i.getQuantity(),
          thumb && i.getVariant() != null ? new VariantThumb(Thumb.of(i.getVariant().getProduct())) : null);
    }
  }
  public record Buyer(String name, String email) {}
  public record Payment(@JsonInclude(Include.NON_NULL) Boolean demo, String key, String gatewayOrderId, long amount, String currency) {}

  public record OrderView(String id, String orderNo, String userId, String status, int subtotal, int shipping, int total, String paymentMode,
      String paymentStatus, String gatewayOrderId, String gatewayPaymentId, String address, String city, String pincode, String phone,
      Instant createdAt, Instant updatedAt,
      @JsonInclude(Include.NON_NULL) List<Item> items,
      @JsonInclude(Include.NON_NULL) Buyer user,
      @JsonInclude(Include.NON_NULL) Payment payment) {

    static OrderView of(Order o, List<Item> items, Buyer user, Payment payment) {
      return new OrderView(o.getId(), o.getOrderNo(), o.getUserId(), o.getStatus(), o.getSubtotal(), o.getShipping(), o.getTotal(), o.getPaymentMode(),
          o.getPaymentStatus(), o.getGatewayOrderId(), o.getGatewayPaymentId(), o.getAddress(), o.getCity(), o.getPincode(), o.getPhone(),
          o.getCreatedAt(), o.getUpdatedAt(), items, user, payment);
    }
    static OrderView plain(Order o) { return of(o, null, null, null); }
    OrderView withPayment(Payment p) { return of2(this, p); }
    private static OrderView of2(OrderView v, Payment p) {
      return new OrderView(v.id, v.orderNo, v.userId, v.status, v.subtotal, v.shipping, v.total, v.paymentMode, v.paymentStatus, v.gatewayOrderId,
          v.gatewayPaymentId, v.address, v.city, v.pincode, v.phone, v.createdAt, v.updatedAt, v.items, v.user, p);
    }
  }
}
