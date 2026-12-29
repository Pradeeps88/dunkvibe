package com.dunkvibes.api.catalog;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Admin requests for the catalogue. */
public final class ProductDtos {
  private ProductDtos() {}

  public record VariantDto(@NotNull(message = "size must be a string") String size, @NotNull @Min(value = 0, message = "stock must not be less than 0") Integer stock) {}

  public record CreateProduct(
      @NotNull @Size(min = 2, message = "name must be longer than or equal to 2 characters") String name,
      @NotNull(message = "description must be a string") String description,
      @NotNull @Min(value = 1, message = "price must not be less than 1") Integer price,
      @NotNull @Min(value = 1, message = "mrp must not be less than 1") Integer mrp,
      @NotNull(message = "categoryId must be a string") String categoryId,
      String color, String imageUrl, String fabric, String fit, Boolean isFeatured,
      @NotEmpty(message = "variants must contain at least 1 elements") List<@Valid VariantDto> variants) {}

  public record UpdateProduct(String name, String description,
      @Min(value = 1, message = "price must not be less than 1") Integer price,
      @Min(value = 1, message = "mrp must not be less than 1") Integer mrp,
      String categoryId, String color, String imageUrl, String fabric, String fit, Boolean isFeatured, Boolean isActive) {}

  public record Stock(@NotNull @Min(value = 0, message = "stock must not be less than 0") Integer stock) {}
}
