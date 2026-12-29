package com.dunkvibes.api;

import java.net.URI;
import java.util.TimeZone;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class DunkVibesApi {

  public static void main(String[] args) {
    TimeZone.setDefault(TimeZone.getTimeZone("UTC")); // the database keeps UTC times without a zone
    databaseFromUrl(System.getenv("DATABASE_URL"));
    SpringApplication.run(DunkVibesApi.class, args);
  }

  /** Hosts give a postgresql://user:pass@host/db?sslmode=require URL; JDBC wants it split. */
  static void databaseFromUrl(String url) {
    if (url == null || url.isBlank() || System.getenv("JDBC_URL") != null) return;
    if (url.startsWith("jdbc:")) { System.setProperty("JDBC_URL", url); return; }
    URI u = URI.create(url.replaceFirst("^postgres(ql)?://", "http://"));
    String query = u.getRawQuery() == null ? "" : "?" + u.getRawQuery();
    int port = u.getPort() < 0 ? 5432 : u.getPort();
    System.setProperty("JDBC_URL", "jdbc:postgresql://" + u.getHost() + ":" + port + u.getRawPath() + query);
    if (u.getRawUserInfo() != null) {
      String[] up = u.getRawUserInfo().split(":", 2);
      System.setProperty("DB_USER", java.net.URLDecoder.decode(up[0], java.nio.charset.StandardCharsets.UTF_8));
      if (up.length > 1) System.setProperty("DB_PASSWORD", java.net.URLDecoder.decode(up[1], java.nio.charset.StandardCharsets.UTF_8));
    }
  }
}
