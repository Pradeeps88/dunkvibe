package com.dunkvibes.api.catalog;

import java.util.List;
import java.util.Map;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.catalog.Views.*;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;

@RestController
@Validated
public class CatalogController {
  private final CatalogService catalog;
  public CatalogController(CatalogService catalog) { this.catalog = catalog; }

  // ---------- public ----------
  @GetMapping("/categories") public List<CategoryTile> categories() { return catalog.categories(); }

  @GetMapping("/products")
  public Page<ProductView> list(@RequestParam(required = false) String category, @RequestParam(required = false) String q,
      @RequestParam(required = false) String featured, @RequestParam(required = false) String sort,
      @RequestParam(defaultValue = "1") String page, @RequestParam(defaultValue = "24") String limit) {
    return catalog.list(category, q, featured, sort, num(page, 1), num(limit, 24));
  }

  @GetMapping("/products/{slug}") public ProductView one(@PathVariable String slug) { return catalog.one(slug); }

  // ---------- admin ----------
  @PreAuthorize("hasRole('ADMIN')") @GetMapping("/manage/products")
  public List<ProductView> all() { return catalog.all(); }

  @PreAuthorize("hasRole('ADMIN')") @PatchMapping("/manage/variants/{id}/stock")
  public VariantView stock(@PathVariable String id, @Valid @RequestBody ProductDtos.Stock d, @Me AuthUser me) { return catalog.setStock(id, d.stock(), me.id()); }

  @PreAuthorize("hasRole('ADMIN')") @PostMapping("/manage/products")
  public ProductView create(@Valid @RequestBody ProductDtos.CreateProduct d, @Me AuthUser me) { return catalog.create(d, me.id()); }

  @PreAuthorize("hasRole('ADMIN')") @PatchMapping("/manage/products/{id}")
  public ProductView update(@PathVariable String id, @Valid @RequestBody ProductDtos.UpdateProduct d, @Me AuthUser me) { return catalog.update(id, d, me.id()); }

  @PreAuthorize("hasRole('ADMIN')") @DeleteMapping("/manage/products/{id}")
  public Map<String, Boolean> remove(@PathVariable String id, @Me AuthUser me) { catalog.archive(id, me.id()); return Map.of("ok", true); }

  private static int num(String s, int dflt) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return dflt; } }
}
