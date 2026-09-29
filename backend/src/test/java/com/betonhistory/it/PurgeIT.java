package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.data.DatasetPurger;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Clearing synthetic data from a database that still holds some. Runs on its
 * own database because it deletes everything the other suites read.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class PurgeIT {

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  @TempDir Path dir;
  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired DatasetPurger purger;
  @Autowired SeasonLoader loader;

  private long count(String table) { return jdbc.sql("SELECT count(*) FROM " + table).query(Long.class).single(); }

  @Test
  void purgingRemovesEveryReferenceRowAndKeepsUsersAndStrategies() {
    Instant first = LocalDateTime.of(2022, 8, 6, 15, 0).atZone(ZoneId.of("Europe/London")).toInstant();
    loader.load(SeasonFiles.write(dir, 2022, SeasonFiles.rows(first, SeasonFiles.ROUNDS + 1)));
    /* Stands in for an older database that still holds a synthetic dataset. */
    jdbc.sql("UPDATE dataset SET synthetic = true").update();

    Browser b = new Browser(mvc).csrf();
    assertThat(b.post("/api/auth/register", Map.of("name", "Keeper", "email", "keeper@example.com",
        "password", "blue harbour lantern 7", "adult", true, "terms", true)).status()).isEqualTo(201);
    b.csrf();
    Map<String, Object> scope = Map.of("competitions", List.of("EPL"), "season", SeasonFiles.PAST, "teams", List.of("northfield"));
    assertThat(b.post("/api/strategies", Map.of("name", "Kept", "scope", scope, "bankroll", 1000, "patterns",
        List.of(Map.of("id", "p1", "on", true, "n", 1, "trigger", "W", "venue", "any", "bet", "win", "stake", 10)))).status())
        .isEqualTo(201);

    DatasetPurger.Result r = purger.purgeSynthetic();

    assertThat(r.datasets()).isEqualTo(1);
    assertThat(r.fixtures()).isEqualTo(SeasonFiles.GAMES);
    for (String t : List.of("dataset", "competition", "season", "team", "competition_entry", "fixture", "fixture_odds")) {
      assertThat(count(t)).as(t).isZero();
    }
    assertThat(count("app_user")).isEqualTo(1);
    assertThat(count("strategy")).isEqualTo(1);

    var catalogue = new Browser(mvc).get("/api/catalogue").body();
    assertThat(catalogue.get("dataset").isNull()).isTrue();
    assertThat(catalogue.get("competitions")).isEmpty();
    assertThat(b.get("/api/strategies").body()).hasSize(1);
    assertThat(b.post("/api/scope/fixtures", scope).status()).isEqualTo(503);
  }
}
