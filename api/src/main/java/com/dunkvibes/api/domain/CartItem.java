package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name = "CartItem") @Getter @Setter
public class CartItem {
  @Id private String id;
  private String userId;
  private String variantId;
  private int quantity;
  private Instant createdAt;
  private Instant updatedAt;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "variantId", insertable = false, updatable = false)
  private Variant variant;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = updatedAt = Instant.now(); }
  @PreUpdate void update() { updatedAt = Instant.now(); }
}
