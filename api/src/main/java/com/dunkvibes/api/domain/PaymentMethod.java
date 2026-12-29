package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.dunkvibes.api.common.Ids;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** Only safe details are kept: never a full card number or CVV. */
@Entity @Table(name = "PaymentMethod") @Getter @Setter
public class PaymentMethod {
  @Id private String id;
  private String userId;
  private String type; // UPI | CARD
  private String upiId;
  private String cardBrand;
  private String cardLast4;
  private String cardExpiry;
  private String nameOnCard;
  @Column(name = "isDefault") private boolean isDefault;
  private Instant createdAt;

  @PrePersist void create() { if (id == null) id = Ids.cuid(); createdAt = Instant.now(); }
}
