package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name = "Category") @Getter @Setter
public class Category {
  @Id private String id;
  private String name;
  private String slug;
  private int sortOrder;
  @Column(name = "isActive") private boolean active = true;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); }
}
