package com.dunkvibes.api.catalog;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.dunkvibes.api.domain.Product;

/**
 * Smart product search: every word of the query is matched against a product's name, category, fabric, fit and
 * description. It understands synonyms (tee = t-shirt, pants = jeans), plurals and small typos, and scores products so
 * the best matches come first. The catalogue is small, so it runs in memory and behaves the same on every database.
 */
public final class ProductSearch {
  private ProductSearch() {}

  /** Words that mean the same thing to shoppers; each group maps to its first word. */
  private static final List<List<String>> SYNONYMS = List.of(
      List.of("tshirt", "tee", "tees", "tshirts", "top", "tops"),
      List.of("hoodie", "hoody", "hood", "hooded", "sweatshirt", "sweat", "pullover", "hoodies"),
      List.of("jeans", "jean", "denim", "denims", "pant", "pants", "trouser", "trousers", "bottom", "bottoms"),
      List.of("jacket", "jackets", "bomber", "biker", "coat", "coats", "outerwear"),
      List.of("jogger", "joggers", "trackpant", "trackpants", "track", "cargo", "cargos"),
      List.of("shirt", "shirts", "formal", "buttondown"),
      List.of("grey", "gray", "ash", "charcoal"),
      List.of("black", "jet"),
      List.of("white", "offwhite", "ivory"),
      List.of("navy", "blue", "indigo"),
      List.of("olive", "green", "khaki", "army"),
      List.of("rust", "brown", "orange", "tan", "copper"),
      List.of("cotton", "combed", "gsm", "heavyweight"));
  private static final Map<String, String> CANON = new HashMap<>();
  private static final Set<String> KNOWN = SYNONYMS.stream().map(g -> g.get(0)).collect(Collectors.toSet());
  static { SYNONYMS.forEach(g -> g.forEach(w -> CANON.put(w, g.get(0)))); }

  static String norm(String s) {
    return Normalizer.normalize(s.toLowerCase(), Normalizer.Form.NFKD).replaceAll("\\p{M}", "")
        .replaceAll("t[\\s-]?shirts?", "tshirt").replaceAll("[^a-z0-9]+", " ").trim();
  }

  /** Light stemming: hoodies → hoodie, shirts → shirt, boxes → box. */
  static String stem(String w) {
    if (w.length() > 4 && w.endsWith("es") && !w.endsWith("ies")) return w.substring(0, w.length() - 2);
    if (w.length() > 3 && w.endsWith("s")) return w.substring(0, w.length() - 1);
    return w;
  }

  static String canon(String w) {
    String c = CANON.get(w);
    if (c != null) return c;
    c = CANON.get(stem(w));
    return c != null ? c : stem(w);
  }

  static List<String> words(String s) {
    String n = norm(s);
    return n.isEmpty() ? List.of() : Arrays.stream(n.split(" ")).filter(w -> !w.isEmpty()).map(ProductSearch::canon).toList();
  }

  /** Edit distance, capped: only used to allow one or two typos. */
  static boolean within(String a, String b, int max) {
    if (Math.abs(a.length() - b.length()) > max) return false;
    int[] prev = new int[b.length() + 1];
    for (int j = 0; j <= b.length(); j++) prev[j] = j;
    for (int i = 1; i <= a.length(); i++) {
      int[] cur = new int[b.length() + 1];
      cur[0] = i; int best = i;
      for (int j = 1; j <= b.length(); j++) {
        cur[j] = Math.min(Math.min(prev[j] + 1, cur[j - 1] + 1), prev[j - 1] + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
        best = Math.min(best, cur[j]);
      }
      if (best > max) return false;
      prev = cur;
    }
    return prev[b.length()] <= max;
  }

  /** How well one query word matches one field word: exact 1, prefix 0.7, typo 0.5, none 0. */
  static double wordScore(String q, String w) {
    if (q.equals(w)) return 1;
    if (KNOWN.contains(q) && KNOWN.contains(w)) return 0; // "shirt" and "tshirt" are different things, not a typo
    if (q.length() >= 3 && w.startsWith(q)) return 0.7;
    if (q.length() >= 4 && w.length() >= 4 && within(q, w, q.length() >= 7 ? 2 : 1)) return 0.5;
    return 0;
  }

  /** 0 means "not a match": every query word must match somewhere. A hit in the name counts most. */
  public static double score(Product p, String query) {
    List<String> q = words(query);
    if (q.isEmpty()) return 0;
    record Field(double weight, List<String> list) {}
    List<Field> fields = List.of(
        new Field(5, words(p.getName())),
        new Field(4, words(p.getCategory() == null ? "" : p.getCategory().getName())),
        new Field(2, words(p.getFabric() == null ? "" : p.getFabric())),
        new Field(2, words(p.getFit() == null ? "" : p.getFit())),
        new Field(1, words(p.getDescription() == null ? "" : p.getDescription())));
    double total = 0;
    for (String qw : q) {
      double best = 0;
      for (Field f : fields) for (String w : f.list()) best = Math.max(best, wordScore(qw, w) * f.weight());
      if (best == 0) return 0;
      total += best;
    }
    if (norm(p.getName()).contains(norm(query))) total += 3;
    return total;
  }
}
