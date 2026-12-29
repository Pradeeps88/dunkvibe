package com.dunkvibes.api.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface CategoryRepository extends JpaRepository<Category, String> {
  List<Category> findByActiveTrueOrderBySortOrderAscNameAsc();
  List<Category> findAllByOrderBySortOrderAscNameAsc();
  boolean existsBySlugOrName(String slug, String name);
  @Query("select coalesce(max(c.sortOrder), 0) from Category c") int maxSortOrder();
}
