package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface OtpCodeRepository extends JpaRepository<OtpCode, String> {
  List<OtpCode> findByEmailAndPurposeAndCreatedAtGreaterThanEqualOrderByCreatedAtDesc(String email, String purpose, Instant since);
  Optional<OtpCode> findFirstByEmailAndPurposeAndConsumedAtIsNullOrderByCreatedAtDesc(String email, String purpose);
  @Modifying @Query("update OtpCode o set o.consumedAt = ?3 where o.email = ?1 and o.purpose = ?2 and o.consumedAt is null")
  int consumeAll(String email, String purpose, Instant at);
}
