package com.dunkvibes.api.orders;

import java.security.SecureRandom;
import java.util.List;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.Audit;
import com.dunkvibes.api.domain.*;
import com.dunkvibes.api.orders.OrderViews.*;
import com.dunkvibes.api.recovery.RecoveryService;

/**
 * Checkout and the order's life: stock is taken atomically at checkout (no overselling), a prepaid order holds its
 * stock until the payment is verified, and a cancellation puts the stock back.
 */
@Service
public class OrderService {
  static final int FREE_SHIPPING_ABOVE = 999, SHIPPING_FEE = 79;
  static final List<String> STATUSES = List.of("PLACED", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED");

  public record Checkout(String address, String city, String pincode, String phone, String paymentMode) {}

  private final OrderRepository orders;
  private final OrderItemRepository items;
  private final CartItemRepository cart;
  private final VariantRepository variants;
  private final UserRepository users;
  private final RecoveryCallRepository calls;
  private final RecoveryService recovery;
  private final RazorpayClient razorpay;
  private final Audit audit;
  private final TransactionTemplate tx;
  private final SecureRandom rng = new SecureRandom();

  public OrderService(OrderRepository orders, OrderItemRepository items, CartItemRepository cart, VariantRepository variants, UserRepository users,
      RecoveryCallRepository calls, RecoveryService recovery, RazorpayClient razorpay, Audit audit, TransactionTemplate tx) {
    this.orders = orders; this.items = items; this.cart = cart; this.variants = variants; this.users = users; this.calls = calls;
    this.recovery = recovery; this.razorpay = razorpay; this.audit = audit; this.tx = tx;
  }

  public OrderView checkout(Checkout d, String userId) {
    boolean prepaid = "PREPAID".equals(d.paymentMode());
    if (prepaid && !razorpay.enabled() && !razorpay.demo()) throw ApiException.bad("Online payment is not configured yet. Please choose Cash on delivery.");
    OrderView placed = tx.execute(s -> {
      var lines = cart.findFull(userId);
      if (lines.isEmpty()) throw ApiException.bad("Cart is empty");
      for (CartItem c : lines)
        if (variants.take(c.getVariantId(), c.getQuantity()) == 0)
          throw ApiException.bad(c.getVariant().getProduct().getName() + " (" + c.getVariant().getSize() + ") is out of stock");
      int subtotal = lines.stream().mapToInt(c -> c.getVariant().getProduct().getPrice() * c.getQuantity()).sum();
      int shipping = subtotal >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE;
      Order o = new Order();
      o.setUserId(userId); o.setAddress(d.address()); o.setCity(d.city()); o.setPincode(d.pincode()); o.setPhone(d.phone()); o.setPaymentMode(d.paymentMode());
      o.setSubtotal(subtotal); o.setShipping(shipping); o.setTotal(subtotal + shipping);
      // a prepaid order holds its stock but is only PLACED once the payment is verified
      o.setStatus(prepaid ? "PENDING_PAYMENT" : "PLACED");
      o.setPaymentStatus(prepaid ? "PENDING" : "NA");
      String ms = String.valueOf(System.currentTimeMillis());
      o.setOrderNo("DV" + ms.substring(ms.length() - 8) + (10 + rng.nextInt(90)));
      orders.saveAndFlush(o);
      List<Item> created = lines.stream().map(c -> {
        OrderItem i = new OrderItem();
        i.setOrderId(o.getId()); i.setVariantId(c.getVariantId()); i.setProductName(c.getVariant().getProduct().getName());
        i.setSize(c.getVariant().getSize()); i.setPrice(c.getVariant().getProduct().getPrice()); i.setQuantity(c.getQuantity());
        return Item.of(items.save(i), false);
      }).toList();
      calls.cancelOpen(userId, "ABANDONED_CART");
      if (prepaid) recovery.schedulePrepaidAtCheckout(o, users.findById(userId).orElseThrow());
      if (!prepaid) cart.deleteAllFor(userId);
      return OrderView.of(o, created, null, null);
    });
    if (!prepaid) return placed;

    if (razorpay.demo()) {
      String gid = "demo_" + placed.orderNo();
      tx.executeWithoutResult(s -> orders.findById(placed.id()).orElseThrow().setGatewayOrderId(gid));
      return OrderView.of(orders.findById(placed.id()).orElseThrow(), placed.items(), null, new Payment(true, "", gid, placed.total() * 100L, "INR"));
    }
    try {
      var rp = razorpay.createOrder(placed.total(), placed.orderNo());
      tx.executeWithoutResult(s -> orders.findById(placed.id()).orElseThrow().setGatewayOrderId(rp.id()));
      return OrderView.of(orders.findById(placed.id()).orElseThrow(), placed.items(), null, new Payment(null, razorpay.publicKey(), rp.id(), rp.amount(), rp.currency()));
    } catch (RuntimeException e) {
      setStatus(placed.id(), "CANCELLED", placed.status()); // release the held stock
      tx.executeWithoutResult(s -> orders.findById(placed.id()).orElseThrow().setPaymentStatus("FAILED"));
      throw e;
    }
  }

  private Order own(String id, String userId) {
    Order o = orders.findById(id).orElseThrow(() -> ApiException.notFound("Not Found"));
    if (!o.getUserId().equals(userId)) throw ApiException.forbidden("Forbidden resource");
    return o;
  }

  private List<Item> itemsOf(String orderId) { return items.findByOrderId(orderId).stream().map(i -> Item.of(i, false)).toList(); }

  @Transactional
  public OrderView verifyPayment(String id, String userId, String rzpOrderId, String rzpPaymentId, String signature) {
    Order o = own(id, userId);
    if ("PAID".equals(o.getPaymentStatus())) return OrderView.plain(o);
    if (!"PENDING_PAYMENT".equals(o.getStatus()) || !rzpOrderId.equals(o.getGatewayOrderId())) throw ApiException.bad("Payment does not match this order");
    if (!razorpay.verify(rzpOrderId, rzpPaymentId, signature)) throw ApiException.bad("Payment verification failed");
    cart.deleteAllFor(userId);
    calls.cancelPaymentForOrder(id);
    o.setStatus("PLACED"); o.setPaymentStatus("PAID"); o.setGatewayPaymentId(rzpPaymentId);
    orders.saveAndFlush(o);
    return OrderView.of(o, itemsOf(id), null, null);
  }

  /** Demo mode's stand-in for the gateway; refused whenever real Razorpay keys are set. */
  @Transactional
  public OrderView demoPay(String id, String userId) {
    if (!razorpay.demo()) throw ApiException.bad("Demo payments are disabled");
    Order o = own(id, userId);
    if ("PAID".equals(o.getPaymentStatus())) return OrderView.plain(o);
    if (!"PENDING_PAYMENT".equals(o.getStatus())) throw ApiException.bad("This order is not awaiting payment");
    cart.deleteAllFor(userId);
    o.setStatus("PLACED"); o.setPaymentStatus("PAID"); o.setGatewayPaymentId("demo_pay_" + System.currentTimeMillis());
    orders.saveAndFlush(o);
    return OrderView.of(o, itemsOf(id), null, null);
  }

  @Transactional
  public Object paymentFailed(String id, String userId) {
    Order o = own(id, userId);
    if ("PAID".equals(o.getPaymentStatus())) return OrderView.plain(o);
    if (!"PENDING_PAYMENT".equals(o.getStatus())) throw ApiException.bad("This payment is no longer pending");
    o.setPaymentStatus("FAILED");
    orders.saveAndFlush(o);
    recovery.schedulePaymentFollowUp(id);
    return java.util.Map.of("ok", true);
  }

  @Transactional(readOnly = true)
  public List<OrderView> mine(String userId) {
    return orders.findMine(userId).stream().map(o -> OrderView.of(o, o.getItems().stream().map(i -> Item.of(i, true)).toList(), null, null)).toList();
  }

  public OrderView cancelMine(String id, String userId) {
    Order o = tx.execute(s -> own(id, userId));
    if (!List.of("PENDING_PAYMENT", "PLACED", "CONFIRMED").contains(o.getStatus())) throw ApiException.bad("Order can no longer be cancelled");
    if ("PENDING_PAYMENT".equals(o.getStatus())) tx.executeWithoutResult(s -> orders.findById(id).orElseThrow().setPaymentStatus("FAILED"));
    OrderView v = setStatus(id, "CANCELLED", o.getStatus());
    recovery.cancelOrderFollowUp(id);
    return v;
  }

  @Transactional(readOnly = true)
  public List<OrderView> all(String status) {
    var page = PageRequest.of(0, 200);
    var rows = status == null || status.isBlank() ? orders.findRecent(page) : orders.findRecentByStatus(status, page);
    var byOrder = new java.util.HashMap<String, List<Item>>();
    items.findByOrderIdIn(rows.stream().map(Order::getId).toList())
        .forEach(i -> byOrder.computeIfAbsent(i.getOrderId(), k -> new java.util.ArrayList<>()).add(Item.of(i, false)));
    return rows.stream().map(o -> OrderView.of(o, byOrder.getOrDefault(o.getId(), List.of()), new Buyer(o.getUser().getName(), o.getUser().getEmail()), null)).toList();
  }

  public OrderView adminStatus(String id, String status, String adminId) {
    Order o = orders.findById(id).orElseThrow(() -> ApiException.notFound("Not Found"));
    if (List.of("DELIVERED", "CANCELLED").contains(o.getStatus())) throw ApiException.bad("Order is already " + o.getStatus());
    OrderView v = setStatus(id, status, o.getStatus());
    if ("CANCELLED".equals(status)) recovery.cancelOrderFollowUp(id);
    audit.log(adminId, "ORDER_" + status, "Order", id);
    return v;
  }

  /** A cancellation puts every item's stock back and stops any pending help call. */
  private OrderView setStatus(String id, String status, String prev) {
    return tx.execute(s -> {
      if ("CANCELLED".equals(status) && !"CANCELLED".equals(prev)) {
        for (OrderItem i : items.findByOrderId(id)) variants.giveBack(i.getVariantId(), i.getQuantity());
        calls.cancelForOrder(id);
      }
      Order o = orders.findById(id).orElseThrow();
      o.setStatus(status);
      orders.saveAndFlush(o);
      return OrderView.plain(o);
    });
  }
}
