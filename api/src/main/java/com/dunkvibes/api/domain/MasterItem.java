package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** Admin-managed dropdown values. Type: SIZE | COLOR | FABRIC | FIT (value holds a colour's hex code). */
@Entity @Table(name = "MasterItem") @Getter @Setter
public class MasterItem {
  @Id private String id;
  private String type;
  private String name;
  private String value;
  private int sortOrder;
  @Column(name = "isActive") private boolean active = true;
  private Instant createdAt;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = Instant.now(); }
}
