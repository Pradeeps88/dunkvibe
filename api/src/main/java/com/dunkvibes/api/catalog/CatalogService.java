package com.dunkvibes.api.catalog;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.dunkvibes.api.catalog.Views.*;
import com.dunkvibes.api.common.ApiException;
import com.dunkvibes.api.common.Audit;
import com.dunkvibes.api.common.Ids;
import com.dunkvibes.api.domain.*;

import jakarta.persistence.criteria.Join;

@Service
public class CatalogService {
  private final ProductRepository products;
  private final CategoryRepository categories;
  private final VariantRepository variants;
  private final Audit audit;

  public CatalogService(ProductRepository products, CategoryRepository categories, VariantRepository variants, Audit audit) {
    this.products = products; this.categories = categories; this.variants = variants; this.audit = audit;
  }

  @Transactional(readOnly = true)
  public List<CategoryTile> categories() {
    return categories.findByActiveTrueOrderBySortOrderAscNameAsc().stream().map(c -> new CategoryTile(c.getId(), c.getName(), c.getSlug(),
        c.getSortOrder(), c.isActive(), new Count(products.countByCategoryIdAndActiveTrue(c.getId())),
        products.imagesFor(c.getId(), PageRequest.of(0, 1)).stream().map(Image::new).toList())).toList();
  }

  /** The shop's listing: by category, featured, a sort, and (when searching) the best matches first. */
  @Transactional(readOnly = true)
  public Page<ProductView> list(String category, String q, String featured, String sort, int page, int limit) {
    int take = Math.min(limit > 0 ? limit : 24, 100), pg = Math.max(page, 1), skip = (pg - 1) * take;
    Specification<Product> where = (root, query, cb) -> {
      Join<Product, Category> c = root.join("category");
      var preds = new ArrayList<jakarta.persistence.criteria.Predicate>();
      preds.add(cb.isTrue(root.get("active"))); preds.add(cb.isTrue(c.get("active")));
      if (category != null && !category.isBlank()) preds.add(cb.equal(c.get("slug"), category));
      if ("true".equals(featured)) preds.add(cb.isTrue(root.get("featured")));
      return cb.and(preds.toArray(jakarta.persistence.criteria.Predicate[]::new));
    };
    Sort order = "price_asc".equals(sort) ? Sort.by("price").ascending() : "price_desc".equals(sort) ? Sort.by("price").descending() : Sort.by("createdAt").descending();

    String query = q == null ? "" : q.trim();
    if (query.length() > 100) query = query.substring(0, 100);
    if (!query.isEmpty()) {
      String term = query;
      List<Product> all = withDetails(products.findAll(where, order));
      record Hit(Product p, double s) {}
      List<Hit> ranked = new ArrayList<>(all.stream().map(p -> new Hit(p, ProductSearch.score(p, term))).filter(h -> h.s() > 0).toList());
      if (sort == null || sort.isBlank()) ranked.sort(Comparator.comparingDouble(Hit::s).reversed());
      List<ProductView> items = ranked.stream().skip(skip).limit(take).map(h -> ProductView.of(h.p())).toList();
      return new Page<>(items, ranked.size(), pg, (int) Math.ceil(ranked.size() / (double) take));
    }
    var res = products.findAll(where, PageRequest.of(pg - 1, take, order));
    List<ProductView> items = withDetails(res.getContent()).stream().map(ProductView::of).toList();
    return new Page<>(items, res.getTotalElements(), pg, (int) Math.ceil(res.getTotalElements() / (double) take));
  }

  /** Reloads a page of products with their category and sizes in one query, keeping the order. */
  private List<Product> withDetails(List<Product> page) {
    if (page.isEmpty()) return page;
    var byId = new java.util.HashMap<String, Product>();
    products.findByIdIn(page.stream().map(Product::getId).toList()).forEach(p -> byId.put(p.getId(), p));
    return page.stream().map(p -> byId.get(p.getId())).toList();
  }

  @Transactional(readOnly = true)
  public ProductView one(String slug) {
    Product p = products.findBySlug(slug).filter(Product::isActive).orElseThrow(() -> ApiException.notFound("Product not found"));
    return ProductView.of(p);
  }

  @Transactional(readOnly = true)
  public List<ProductView> all() { return products.findAllByOrderByCreatedAtDesc().stream().map(ProductView::of).toList(); }

  @Transactional
  public VariantView setStock(String variantId, int stock, String adminId) {
    Variant v = variants.findById(variantId).orElseThrow(() -> ApiException.notFound("Size not found"));
    v.setStock(stock);
    audit.log(adminId, "SET_STOCK_" + stock, "Variant", variantId);
    return VariantView.of(v);
  }

  @Transactional
  public ProductView create(ProductDtos.CreateProduct d, String adminId) {
    if (!categories.existsById(d.categoryId())) throw ApiException.bad("Category not found");
    Product p = new Product();
    String slug = Ids.slugify(d.name()) + "-" + Long.toString(System.currentTimeMillis(), 36);
    p.setName(d.name()); p.setSlug(slug); p.setDescription(d.description()); p.setPrice(d.price()); p.setMrp(d.mrp());
    p.setCategoryId(d.categoryId());
    if (d.color() != null) p.setColor(d.color());
    p.setImageUrl(d.imageUrl()); p.setFabric(d.fabric()); p.setFit(d.fit());
    p.setFeatured(Boolean.TRUE.equals(d.isFeatured()));
    products.saveAndFlush(p);
    for (var vd : d.variants()) {
      Variant v = new Variant();
      v.setProductId(p.getId()); v.setSize(vd.size()); v.setStock(vd.stock()); v.setSku((slug + "-" + vd.size()).toUpperCase());
      variants.save(v);
      p.getVariants().add(v); // the product object in memory sees its new sizes too
    }
    variants.flush();
    audit.log(adminId, "CREATE_PRODUCT", "Product", p.getId());
    return reload(p.getId());
  }

  @Transactional
  public ProductView update(String id, ProductDtos.UpdateProduct d, String adminId) {
    Product p = products.findById(id).orElseThrow(() -> ApiException.notFound("Product not found"));
    if (d.name() != null) p.setName(d.name());
    if (d.description() != null) p.setDescription(d.description());
    if (d.price() != null) p.setPrice(d.price());
    if (d.mrp() != null) p.setMrp(d.mrp());
    if (d.categoryId() != null) { if (!categories.existsById(d.categoryId())) throw ApiException.bad("Category not found"); p.setCategoryId(d.categoryId()); }
    if (d.color() != null) p.setColor(d.color());
    if (d.imageUrl() != null) p.setImageUrl(d.imageUrl());
    if (d.fabric() != null) p.setFabric(d.fabric());
    if (d.fit() != null) p.setFit(d.fit());
    if (d.isFeatured() != null) p.setFeatured(d.isFeatured());
    if (d.isActive() != null) p.setActive(d.isActive());
    products.saveAndFlush(p);
    audit.log(adminId, "UPDATE_PRODUCT", "Product", id);
    return reload(id);
  }

  /** Archive, not delete: order history keeps its products. */
  @Transactional
  public void archive(String id, String adminId) {
    Product p = products.findById(id).orElseThrow(() -> ApiException.notFound("Product not found"));
    p.setActive(false);
    audit.log(adminId, "ARCHIVE_PRODUCT", "Product", id);
  }

  private ProductView reload(String id) {
    products.flush();
    var em = products.findWithAllById(id).orElseThrow();
    return ProductView.of(em);
  }
}
