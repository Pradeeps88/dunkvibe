package com.dunkvibes.api.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface AddressRepository extends JpaRepository<Address, String> {
  List<Address> findByUserIdOrderByIsDefaultDescCreatedAtDesc(String userId);
  Optional<Address> findByIdAndUserId(String id, String userId);
  Optional<Address> findFirstByUserIdOrderByCreatedAtDesc(String userId);
  long countByUserId(String userId);
  @Modifying @Query("update Address a set a.isDefault = false where a.userId = ?1") int clearDefault(String userId);
}
