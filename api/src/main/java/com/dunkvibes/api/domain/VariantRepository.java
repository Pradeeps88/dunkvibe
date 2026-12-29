package com.dunkvibes.api.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface VariantRepository extends JpaRepository<Variant, String> {
  long countByStockLessThanEqual(int stock);
  long countBySize(String size);

  /** Takes stock only if there is enough: concurrent checkouts can never oversell. 1 when taken, 0 when not. */
  @Modifying @Query("update Variant v set v.stock = v.stock - ?2 where v.id = ?1 and v.stock >= ?2")
  int take(String id, int qty);

  @Modifying @Query("update Variant v set v.stock = v.stock + ?2 where v.id = ?1")
  int giveBack(String id, int qty);
}
