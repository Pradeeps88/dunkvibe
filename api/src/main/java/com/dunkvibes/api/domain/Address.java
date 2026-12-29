package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name = "Address") @Getter @Setter
public class Address {
  @Id private String id;
  private String userId;
  private String label = "Home";
  private String fullName;
  private String phone;
  private String line1;
  private String line2;
  private String landmark;
  private String city;
  private String state;
  private String pincode;
  @Column(name = "isDefault") private boolean isDefault;
  private Instant createdAt;
  private Instant updatedAt;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = updatedAt = Instant.now(); }
  @PreUpdate void update() { updatedAt = Instant.now(); }
}
