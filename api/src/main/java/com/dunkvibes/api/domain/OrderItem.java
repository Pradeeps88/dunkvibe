package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** A line of an order: name, size and price are copied at checkout, so later catalogue edits don't change history. */
@Entity @Table(name = "OrderItem") @Getter @Setter
public class OrderItem {
  @Id private String id;
  private String orderId;
  private String variantId;
  private String productName;
  private String size;
  private int price;
  private int quantity;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "orderId", insertable = false, updatable = false)
  private Order order;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "variantId", insertable = false, updatable = false)
  private Variant variant;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); }
}
