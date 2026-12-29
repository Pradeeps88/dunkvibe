package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** Status: PENDING_PAYMENT | PLACED | CONFIRMED | SHIPPED | DELIVERED | CANCELLED. Payment: NA (COD) | PENDING | PAID | FAILED. */
@Entity @Table(name = "Order") @Getter @Setter
public class Order {
  @Id private String id;
  private String orderNo;
  private String userId;
  private String status = "PLACED";
  private int subtotal;
  private int shipping;
  private int total;
  private String paymentMode = "COD";
  private String paymentStatus = "NA";
  private String gatewayOrderId;
  private String gatewayPaymentId;
  private String address;
  private String city;
  private String pincode;
  private String phone;
  private Instant createdAt;
  private Instant updatedAt;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "userId", insertable = false, updatable = false)
  private User user;
  @OneToMany(mappedBy = "order") @OrderBy("id ASC")
  private List<OrderItem> items = new ArrayList<>();

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = updatedAt = Instant.now(); }
  @PreUpdate void update() { updatedAt = Instant.now(); }
}
