package com.dunkvibes.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.dunkvibes.api.catalog.ProductSearch;
import com.dunkvibes.api.common.Ids;
import com.dunkvibes.api.domain.Category;
import com.dunkvibes.api.domain.Product;
import com.dunkvibes.api.recovery.RecoveryService;
import com.dunkvibes.api.security.JwtServiceAccess;

/** Rules that need no database: search, ids, phone numbers, token lifetimes. */
class CoreRulesTest {

  private static Product product(String name, String category, String fabric, String description) {
    Product p = new Product();
    Category c = new Category(); c.setName(category);
    p.setName(name); p.setCategory(c); p.setFabric(fabric); p.setDescription(description);
    return p;
  }

  @Test
  void searchUnderstandsSynonymsPluralsAndTypos() {
    Product tee = product("DV Essential Tee — Black", "T-Shirts", "240 GSM cotton", "Everyday crew neck");
    Product jeans = product("Baggy Light Blue Jeans", "Jeans", "Denim", "Relaxed fit");
    assertThat(ProductSearch.score(tee, "black t-shirt")).isPositive();
    assertThat(ProductSearch.score(tee, "tshirts")).isPositive();
    assertThat(ProductSearch.score(jeans, "pants")).isPositive();
    assertThat(ProductSearch.score(jeans, "jeanz")).isPositive(); // one typo
    assertThat(ProductSearch.score(tee, "black jeans")).isZero(); // every word must match
    assertThat(ProductSearch.score(tee, "shirt")).isZero(); // a shirt is not a t-shirt
    assertThat(ProductSearch.score(tee, "essential tee")).isGreaterThan(ProductSearch.score(tee, "tee"));
  }

  @Test
  void idsAreUniqueAndShapedLikeTheExistingOnes() {
    List<String> ids = java.util.stream.IntStream.range(0, 5000).mapToObj(i -> Ids.cuid()).toList();
    assertThat(ids).doesNotHaveDuplicates().allMatch(s -> s.length() == 25 && s.startsWith("c") && s.matches("[a-z0-9]+"));
    assertThat(Ids.slugify("  DV Tee — Black!  ")).isEqualTo("dv-tee-black");
  }

  @Test
  void phoneNumbersAreNormalisedToIndianFormat() {
    assertThat(RecoveryService.normalizePhone("98765 43210")).isEqualTo("+919876543210");
    assertThat(RecoveryService.normalizePhone("+91-9876543210")).isEqualTo("+919876543210");
    assertThatThrownBy(() -> RecoveryService.normalizePhone("12345")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void tokenLifetimesReadLikeTheCurrentApi() {
    assertThat(JwtServiceAccess.parse("1d")).isEqualTo(Duration.ofDays(1));
    assertThat(JwtServiceAccess.parse("12h")).isEqualTo(Duration.ofHours(12));
    assertThat(JwtServiceAccess.parse("3600")).isEqualTo(Duration.ofSeconds(3600));
    assertThat(JwtServiceAccess.parse("nonsense")).isEqualTo(Duration.ofDays(1));
  }
}
