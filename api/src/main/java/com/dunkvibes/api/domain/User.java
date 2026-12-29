package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** A customer or an admin. The password is a bcrypt hash and is never sent to a client. */
@Entity @Table(name = "User") @Getter @Setter
public class User {
  @Id private String id;
  private String email;
  private String password;
  private String name;
  private String phone;
  private boolean phoneVerified;
  private String recoveryCallPhone;
  private Instant recoveryCallConsentAt;
  private Instant paymentCallOptOutAt;
  private boolean emailVerified;
  private Instant passwordChangedAt;
  private String role = "CUSTOMER";
  @Column(name = "isActive") private boolean active = true;
  private Instant createdAt;
  private Instant updatedAt;

  public boolean isActive() { return active; }

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = updatedAt = Instant.now(); }
  @PreUpdate void update() { updatedAt = Instant.now(); }
}
