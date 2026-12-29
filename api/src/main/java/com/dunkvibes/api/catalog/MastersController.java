package com.dunkvibes.api.catalog;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.dunkvibes.api.catalog.Views.*;
import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.Audit;
import com.dunkvibes.api.common.Ids;
import com.dunkvibes.api.domain.*;
import com.dunkvibes.api.security.AuthUser;
import com.dunkvibes.api.security.Me;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Dropdown values (sizes, colours, fabrics, fits) and categories, for the storefront's filters and the admin. */
@RestController
public class MastersController {
  static final Set<String> TYPES = Set.of("SIZE", "COLOR", "FABRIC", "FIT");
  private static final Pattern HEX = Pattern.compile("^#[0-9a-fA-F]{6}$");

  public record CreateMaster(
      @NotNull @jakarta.validation.constraints.Pattern(regexp = "SIZE|COLOR|FABRIC|FIT", message = "type must be one of the following values: SIZE, COLOR, FABRIC, FIT") String type,
      @NotNull @Size(min = 1, message = "name must be longer than or equal to 1 characters") String name, String value, Integer sortOrder) {}
  public record UpdateMaster(@Size(min = 1, message = "name must be longer than or equal to 1 characters") String name, String value, Integer sortOrder, Boolean isActive) {}
  public record CreateCategory(@NotNull @Size(min = 2, message = "name must be longer than or equal to 2 characters") String name, Integer sortOrder) {}
  public record UpdateCategory(@Size(min = 2, message = "name must be longer than or equal to 2 characters") String name, Integer sortOrder, Boolean isActive) {}

  private final MasterItemRepository masters;
  private final CategoryRepository categories;
  private final ProductRepository products;
  private final VariantRepository variants;
  private final Audit audit;

  public MastersController(MasterItemRepository masters, CategoryRepository categories, ProductRepository products, VariantRepository variants, Audit audit) {
    this.masters = masters; this.categories = categories; this.products = products; this.variants = variants; this.audit = audit;
  }

  @GetMapping("/masters")
  public List<MasterView> list(@RequestParam(required = false) String type) {
    var rows = type == null || type.isBlank() ? masters.findByActiveTrueOrderByTypeAscSortOrderAscNameAsc()
        : masters.findByActiveTrueAndTypeOrderBySortOrderAscNameAsc(type.toUpperCase());
    return rows.stream().map(MasterView::of).toList();
  }

  // ---------- admin: masters ----------
  @PreAuthorize("hasRole('ADMIN')") @GetMapping("/manage/masters")
  public List<MasterView> all(@RequestParam(required = false) String type) {
    var rows = type == null || type.isBlank() ? masters.findAllByOrderBySortOrderAscNameAsc() : masters.findByTypeOrderBySortOrderAscNameAsc(type.toUpperCase());
    return rows.stream().map(MasterView::of).toList();
  }

  @PreAuthorize("hasRole('ADMIN')") @PostMapping("/manage/masters") @Transactional
  public MasterView create(@Valid @RequestBody CreateMaster d, @Me AuthUser me) {
    if ("COLOR".equals(d.type()) && (d.value() == null || !HEX.matcher(d.value()).matches())) throw ApiException.bad("Colour needs a hex code like #1f2937");
    String name = d.name().trim();
    if (masters.findByTypeAndName(d.type(), name).isPresent()) throw ApiException.bad("\"" + d.name() + "\" already exists");
    MasterItem m = new MasterItem();
    m.setType(d.type()); m.setName(name); m.setValue(d.value());
    m.setSortOrder(d.sortOrder() != null ? d.sortOrder() : masters.maxSortOrder(d.type()) + 1);
    masters.save(m);
    audit.log(me.id(), "CREATE_" + d.type(), "MasterItem", m.getId());
    return MasterView.of(m);
  }

  @PreAuthorize("hasRole('ADMIN')") @PatchMapping("/manage/masters/{id}") @Transactional
  public MasterView update(@PathVariable String id, @Valid @RequestBody UpdateMaster d, @Me AuthUser me) {
    MasterItem cur = masters.findById(id).orElseThrow(() -> ApiException.notFound("Not found"));
    if ("COLOR".equals(cur.getType()) && d.value() != null && !HEX.matcher(d.value()).matches()) throw ApiException.bad("Invalid hex colour");
    if ("SIZE".equals(cur.getType()) && d.name() != null && !d.name().equals(cur.getName()) && variants.countBySize(cur.getName()) > 0)
      throw ApiException.bad("This size is used by products — deactivate it instead of renaming");
    if (d.name() != null) cur.setName(d.name().trim());
    if (d.value() != null) cur.setValue(d.value());
    if (d.sortOrder() != null) cur.setSortOrder(d.sortOrder());
    if (d.isActive() != null) cur.setActive(d.isActive());
    audit.log(me.id(), "UPDATE_" + cur.getType(), "MasterItem", id);
    return MasterView.of(cur);
  }

  @PreAuthorize("hasRole('ADMIN')") @DeleteMapping("/manage/masters/{id}") @Transactional
  public Map<String, Boolean> remove(@PathVariable String id, @Me AuthUser me) {
    MasterItem cur = masters.findById(id).orElseThrow(() -> ApiException.notFound("Not found"));
    long used = switch (cur.getType()) {
      case "SIZE" -> variants.countBySize(cur.getName());
      case "FABRIC" -> products.countByFabric(cur.getName());
      case "FIT" -> products.countByFit(cur.getName());
      case "COLOR" -> products.countByColor(cur.getValue() == null ? "" : cur.getValue());
      default -> 0;
    };
    if (used > 0) throw ApiException.bad("In use by " + used + " product(s) — deactivate it instead");
    masters.delete(cur);
    audit.log(me.id(), "DELETE_" + cur.getType(), "MasterItem", id);
    return Map.of("ok", true);
  }

  // ---------- admin: categories ----------
  @PreAuthorize("hasRole('ADMIN')") @GetMapping("/manage/categories") @Transactional(readOnly = true)
  public List<CategoryAdmin> categories() {
    return categories.findAllByOrderBySortOrderAscNameAsc().stream().map(c -> new CategoryAdmin(c.getId(), c.getName(), c.getSlug(), c.getSortOrder(),
        c.isActive(), new Count(products.countByCategoryId(c.getId())))).toList();
  }

  @PreAuthorize("hasRole('ADMIN')") @PostMapping("/manage/categories") @Transactional
  public CategoryView createCategory(@Valid @RequestBody CreateCategory d, @Me AuthUser me) {
    String name = d.name().trim(), slug = Ids.slugify(d.name());
    if (categories.existsBySlugOrName(slug, name)) throw ApiException.bad("Category already exists");
    Category c = new Category();
    c.setName(name); c.setSlug(slug); c.setSortOrder(d.sortOrder() != null ? d.sortOrder() : categories.maxSortOrder() + 1);
    categories.save(c);
    audit.log(me.id(), "CREATE_CATEGORY", "Category", c.getId());
    return CategoryView.of(c);
  }

  @PreAuthorize("hasRole('ADMIN')") @PatchMapping("/manage/categories/{id}") @Transactional
  public CategoryView updateCategory(@PathVariable String id, @Valid @RequestBody UpdateCategory d, @Me AuthUser me) {
    Category c = categories.findById(id).orElseThrow(() -> ApiException.notFound("Category not found"));
    if (d.name() != null) { c.setName(d.name().trim()); c.setSlug(Ids.slugify(d.name())); }
    if (d.sortOrder() != null) c.setSortOrder(d.sortOrder());
    if (d.isActive() != null) c.setActive(d.isActive());
    audit.log(me.id(), "UPDATE_CATEGORY", "Category", id);
    return CategoryView.of(c);
  }

  @PreAuthorize("hasRole('ADMIN')") @DeleteMapping("/manage/categories/{id}") @Transactional
  public Map<String, Boolean> deleteCategory(@PathVariable String id, @Me AuthUser me) {
    long n = products.countByCategoryId(id);
    if (n > 0) throw ApiException.bad("Category has " + n + " product(s) — move or archive them, or deactivate the category");
    categories.deleteById(id);
    audit.log(me.id(), "DELETE_CATEGORY", "Category", id);
    return Map.of("ok", true);
  }
}
