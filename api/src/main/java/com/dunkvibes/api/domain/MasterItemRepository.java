package com.dunkvibes.api.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface MasterItemRepository extends JpaRepository<MasterItem, String> {
  List<MasterItem> findByActiveTrueOrderByTypeAscSortOrderAscNameAsc();
  List<MasterItem> findByActiveTrueAndTypeOrderBySortOrderAscNameAsc(String type);
  List<MasterItem> findAllByOrderBySortOrderAscNameAsc();
  List<MasterItem> findByTypeOrderBySortOrderAscNameAsc(String type);
  Optional<MasterItem> findByTypeAndName(String type, String name);
  @Query("select coalesce(max(m.sortOrder), 0) from MasterItem m where m.type = ?1") int maxSortOrder(String type);
}
