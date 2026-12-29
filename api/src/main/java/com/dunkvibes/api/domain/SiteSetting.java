package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** Admin-editable website content (hero image, story, lookbook). */
@Entity @Table(name = "SiteSetting") @Getter @Setter
public class SiteSetting {
  @Id private String key;
  private String value;
  private Instant updatedAt;

  @PrePersist @PreUpdate void touch() { updatedAt = Instant.now(); }
}
