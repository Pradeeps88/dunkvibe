package com.dunkvibes.api.catalog;

import java.time.Instant;
import java.util.List;

import com.dunkvibes.api.domain.Category;
import com.dunkvibes.api.domain.MasterItem;
import com.dunkvibes.api.domain.Product;
import com.dunkvibes.api.domain.Variant;

/** Catalogue responses, field for field as the storefront reads them. */
public final class Views {
  private Views() {}

  public record CategoryView(String id, String name, String slug, int sortOrder, boolean isActive) {
    public static CategoryView of(Category c) { return new CategoryView(c.getId(), c.getName(), c.getSlug(), c.getSortOrder(), c.isActive()); }
  }

  public record Count(long products) {}
  public record Image(String imageUrl) {}
  public record CategoryTile(String id, String name, String slug, int sortOrder, boolean isActive, Count _count, List<Image> products) {}
  public record CategoryAdmin(String id, String name, String slug, int sortOrder, boolean isActive, Count _count) {}

  public record VariantView(String id, String productId, String size, int stock, String sku) {
    public static VariantView of(Variant v) { return new VariantView(v.getId(), v.getProductId(), v.getSize(), v.getStock(), v.getSku()); }
  }

  public record ProductView(String id, String name, String slug, String description, int price, int mrp, String color, String imageUrl,
      String fabric, String fit, boolean isActive, boolean isFeatured, String categoryId, Instant createdAt, Instant updatedAt,
      CategoryView category, List<VariantView> variants) {
    public static ProductView of(Product p) {
      return new ProductView(p.getId(), p.getName(), p.getSlug(), p.getDescription(), p.getPrice(), p.getMrp(), p.getColor(), p.getImageUrl(),
          p.getFabric(), p.getFit(), p.isActive(), p.isFeatured(), p.getCategoryId(), p.getCreatedAt(), p.getUpdatedAt(),
          p.getCategory() == null ? null : CategoryView.of(p.getCategory()), p.getVariants().stream().map(VariantView::of).toList());
    }
  }

  /** A product without its category and sizes (the cart's and the orders' nested shape). */
  public record ProductBasic(String id, String name, String slug, String description, int price, int mrp, String color, String imageUrl,
      String fabric, String fit, boolean isActive, boolean isFeatured, String categoryId, Instant createdAt, Instant updatedAt) {
    public static ProductBasic of(Product p) {
      return new ProductBasic(p.getId(), p.getName(), p.getSlug(), p.getDescription(), p.getPrice(), p.getMrp(), p.getColor(), p.getImageUrl(),
          p.getFabric(), p.getFit(), p.isActive(), p.isFeatured(), p.getCategoryId(), p.getCreatedAt(), p.getUpdatedAt());
    }
  }

  public record Page<T>(List<T> items, long total, int page, int pages) {}

  public record MasterView(String id, String type, String name, String value, int sortOrder, boolean isActive, Instant createdAt) {
    public static MasterView of(MasterItem m) { return new MasterView(m.getId(), m.getType(), m.getName(), m.getValue(), m.getSortOrder(), m.isActive(), m.getCreatedAt()); }
  }
}
