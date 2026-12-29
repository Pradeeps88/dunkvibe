package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** One-time email codes, stored hashed. */
@Entity @Table(name = "OtpCode") @Getter @Setter
public class OtpCode {
  @Id private String id;
  private String email;
  private String codeHash;
  private String purpose = "REGISTER";
  private int attempts;
  private Instant expiresAt;
  private Instant consumedAt;
  private Instant createdAt;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = Instant.now(); }
}
