package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** One size of a product, with its own stock. */
@Entity @Table(name = "Variant") @Getter @Setter
public class Variant {
  @Id private String id;
  private String productId;
  private String size;
  private int stock;
  private String sku;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "productId", insertable = false, updatable = false)
  private Product product;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); }
}
