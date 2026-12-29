package com.dunkvibes.api.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface PaymentMethodRepository extends JpaRepository<PaymentMethod, String> {
  List<PaymentMethod> findByUserIdOrderByIsDefaultDescCreatedAtDesc(String userId);
  Optional<PaymentMethod> findByIdAndUserId(String id, String userId);
  Optional<PaymentMethod> findFirstByUserIdOrderByCreatedAtDesc(String userId);
  long countByUserId(String userId);
  @Modifying @Query("update PaymentMethod p set p.isDefault = false where p.userId = ?1") int clearDefault(String userId);
}
