package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.data.CatalogueService;
import com.betonhistory.data.load.DataVersion;
import com.betonhistory.data.load.SeasonLoader;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The web app after the admin app clears synthetic data: users and their
 * strategies stay, and the app serves no dataset. The purge itself is the
 * admin app's and tested there; this stands in for it with the same delete.
 * Runs on its own database because it deletes everything the other suites read.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@Import(TestLoader.class)
class PurgeIT {

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  @TempDir Path dir;
  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired SeasonLoader loader;
  @Autowired CatalogueService catalogue;

  @Test
  void afterAPurgeUsersAndStrategiesStayAndNoDatasetIsServed() {
    Instant first = LocalDateTime.of(2022, 8, 6, 15, 0).atZone(ZoneId.of("Europe/London")).toInstant();
    loader.load(SeasonFiles.write(dir, 2022, SeasonFiles.rows(first, SeasonFiles.ROUNDS + 1)));
    /* Stands in for an older database that still holds a synthetic dataset. */
    jdbc.sql("UPDATE dataset SET synthetic = true").update();
    catalogue.checkForChanges();

    Browser b = new Browser(mvc).csrf();
    assertThat(b.post("/api/auth/register", Map.of("name", "Keeper", "email", "keeper@example.com",
        "password", "blue harbour lantern 7", "adult", true, "terms", true)).status()).isEqualTo(201);
    b.csrf();
    Map<String, Object> scope = Map.of("competitions", List.of("EPL"), "season", SeasonFiles.PAST, "teams", List.of("northfield"));
    assertThat(b.post("/api/strategies", Map.of("name", "Kept", "scope", scope, "bankroll", 1000, "patterns",
        List.of(Map.of("id", "p1", "on", true, "n", 1, "trigger", "W", "venue", "any", "bet", "win", "stake", 10)))).status())
        .isEqualTo(201);
    assertThat(new Browser(mvc).get("/api/catalogue").body().get("dataset").get("synthetic").asBoolean()).isTrue();

    jdbc.sql("DELETE FROM dataset WHERE synthetic").update();
    DataVersion.bump(jdbc);
    catalogue.checkForChanges();

    var c = new Browser(mvc).get("/api/catalogue").body();
    assertThat(c.get("dataset").isNull()).isTrue();
    assertThat(c.get("competitions")).isEmpty();
    assertThat(b.get("/api/strategies").body()).hasSize(1);
    assertThat(b.post("/api/scope/fixtures", scope).status()).isEqualTo(503);
  }
}
