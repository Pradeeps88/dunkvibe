package com.dunkvibes.api.domain;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AuditLogRepository extends JpaRepository<AuditLog, String> {
  @Query("select a from AuditLog a join fetch a.user order by a.createdAt desc") List<AuditLog> findRecent(Pageable page);
}
