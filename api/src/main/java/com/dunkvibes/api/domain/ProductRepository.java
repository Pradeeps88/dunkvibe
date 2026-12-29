package com.dunkvibes.api.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

public interface ProductRepository extends JpaRepository<Product, String>, JpaSpecificationExecutor<Product> {
  @EntityGraph(attributePaths = {"category", "variants"}) Optional<Product> findBySlug(String slug);
  @EntityGraph(attributePaths = {"category", "variants"}) Optional<Product> findWithAllById(String id);
  @EntityGraph(attributePaths = {"category", "variants"}) List<Product> findAllByOrderByCreatedAtDesc();
  @EntityGraph(attributePaths = {"category", "variants"}) List<Product> findByIdIn(List<String> ids);
  long countByActiveTrue();
  long countByCategoryId(String categoryId);
  long countByCategoryIdAndActiveTrue(String categoryId);
  long countByFabric(String fabric);
  long countByFit(String fit);
  long countByColor(String color);

  /** The best picture for a category tile: a featured, active product's image first. */
  @Query("select p.imageUrl from Product p where p.categoryId = ?1 and p.active = true and p.imageUrl is not null order by p.featured desc")
  List<String> imagesFor(String categoryId, org.springframework.data.domain.Pageable page);
}
