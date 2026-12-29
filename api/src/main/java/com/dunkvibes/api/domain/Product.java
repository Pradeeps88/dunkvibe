package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name = "Product") @Getter @Setter
public class Product {
  @Id private String id;
  private String name;
  private String slug;
  private String description;
  private int price; // whole rupees
  private int mrp;
  private String color = "#1f2937";
  private String imageUrl;
  private String fabric;
  private String fit;
  @Column(name = "isActive") private boolean active = true;
  @Column(name = "isFeatured") private boolean featured;
  private String categoryId;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "categoryId", insertable = false, updatable = false)
  private Category category;
  @OneToMany(mappedBy = "product") @OrderBy("id ASC")
  private List<Variant> variants = new ArrayList<>();
  private Instant createdAt;
  private Instant updatedAt;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = updatedAt = Instant.now(); }
  @PreUpdate void update() { updatedAt = Instant.now(); }
}
