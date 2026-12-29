package com.dunkvibes.api.domain;

import java.util.Collection;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface OrderRepository extends JpaRepository<Order, String> {
  @Query("select distinct o from Order o left join fetch o.items i left join fetch i.variant v left join fetch v.product where o.userId = ?1 order by o.createdAt desc")
  List<Order> findMine(String userId);

  @Query("select o from Order o join fetch o.user order by o.createdAt desc")
  List<Order> findRecent(Pageable page);

  @Query("select o from Order o join fetch o.user where o.status = ?1 order by o.createdAt desc")
  List<Order> findRecentByStatus(String status, Pageable page);

  boolean existsByUserIdAndStatusAndPaymentStatusIn(String userId, String status, Collection<String> paymentStatuses);

  @Query("select coalesce(sum(o.total), 0) from Order o where o.status <> 'CANCELLED'") long revenue();

  @Query("select o.status, count(o) from Order o group by o.status") List<Object[]> countByStatus();
}
