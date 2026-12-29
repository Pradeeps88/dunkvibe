package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** A scheduled AI help call: ABANDONED_CART or PAYMENT_PENDING. Status: PENDING | PROCESSING | DISPATCHED | CONNECTED | FAILED | CANCELLED. */
@Entity @Table(name = "RecoveryCall") @Getter @Setter
public class RecoveryCall {
  @Id private String id;
  private String dedupeKey;
  private String userId;
  private String orderId;
  private String type;
  private String phone;
  private Instant scheduledAt;
  private String status = "PENDING";
  private String exotelCallSid;
  private String errorMessage;
  private Instant createdAt;
  private Instant updatedAt;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "userId", insertable = false, updatable = false)
  private User user;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "orderId", insertable = false, updatable = false)
  private Order order;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = updatedAt = Instant.now(); }
  @PreUpdate void update() { updatedAt = Instant.now(); }
}
