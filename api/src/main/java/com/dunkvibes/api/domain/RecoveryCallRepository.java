package com.dunkvibes.api.domain;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface RecoveryCallRepository extends JpaRepository<RecoveryCall, String> {
  Collection<String> OPEN = List.of("PENDING", "PROCESSING");

  Optional<RecoveryCall> findByDedupeKey(String key);
  Optional<RecoveryCall> findFirstByOrderIdAndType(String orderId, String type);

  @Query("select c from RecoveryCall c where c.status = 'PENDING' and c.scheduledAt <= ?1 order by c.scheduledAt")
  List<RecoveryCall> findDue(Instant now, Pageable page);

  @Modifying @Query("update RecoveryCall c set c.status = 'CANCELLED', c.updatedAt = CURRENT_TIMESTAMP where c.userId = ?1 and c.type = ?2 and c.status in ('PENDING', 'PROCESSING')")
  int cancelOpen(String userId, String type);

  @Modifying @Query("update RecoveryCall c set c.status = 'CANCELLED', c.updatedAt = CURRENT_TIMESTAMP where c.userId = ?1 and c.status in ('PENDING', 'PROCESSING')")
  int cancelAllOpen(String userId);

  @Modifying @Query("update RecoveryCall c set c.status = 'CANCELLED', c.updatedAt = CURRENT_TIMESTAMP where c.orderId = ?1 and c.status in ('PENDING', 'PROCESSING')")
  int cancelForOrder(String orderId);

  @Modifying @Query("update RecoveryCall c set c.status = 'CANCELLED', c.updatedAt = CURRENT_TIMESTAMP where c.orderId = ?1 and c.type = 'PAYMENT_PENDING' and c.status in ('PENDING', 'PROCESSING')")
  int cancelPaymentForOrder(String orderId);

  /** Moves a call from one status to the next only if nobody else has: returns 1 when this caller won. */
  @Modifying @Query("update RecoveryCall c set c.status = ?3, c.updatedAt = CURRENT_TIMESTAMP where c.id = ?1 and c.status = ?2")
  int claim(String id, String from, String to);
}
