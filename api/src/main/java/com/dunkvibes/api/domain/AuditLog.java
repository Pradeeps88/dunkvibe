package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name = "AuditLog") @Getter @Setter
public class AuditLog {
  @Id private String id;
  private String userId;
  private String action;
  private String entity;
  private String entityId;
  private Instant createdAt;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "userId", insertable = false, updatable = false)
  private User user;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = Instant.now(); }
}
