package com.dunkvibes.api.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface CartItemRepository extends JpaRepository<CartItem, String> {
  @Query("select c from CartItem c join fetch c.variant v join fetch v.product where c.userId = ?1 order by c.createdAt")
  List<CartItem> findFull(String userId);
  List<CartItem> findByUserId(String userId);
  Optional<CartItem> findByUserIdAndVariantId(String userId, String variantId);
  long countByUserIdAndVariantIdIn(String userId, Collection<String> variantIds);
  @Modifying @Query("delete from CartItem c where c.userId = ?1 and c.variantId = ?2") int deleteOne(String userId, String variantId);
  @Modifying @Query("delete from CartItem c where c.userId = ?1") int deleteAllFor(String userId);
}
