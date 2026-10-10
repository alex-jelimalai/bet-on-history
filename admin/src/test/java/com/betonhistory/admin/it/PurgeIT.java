package com.betonhistory.admin.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.admin.purge.DatasetPurger;
import com.betonhistory.data.load.DataVersion;
import com.betonhistory.data.load.SeasonLoader;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Clearing synthetic data from a database that still holds some. What the web
 * app serves afterwards is its own PurgeIT. Clubs, scores and prices are made up.
 */
@SpringBootTest
@Testcontainers
class PurgeIT {

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  @TempDir Path dir;
  @Autowired JdbcClient jdbc;
  @Autowired DatasetPurger purger;
  @Autowired SeasonLoader loader;

  private long count(String table) { return jdbc.sql("SELECT count(*) FROM " + table).query(Long.class).single(); }

  @Test
  void purgingRemovesEveryReferenceRowAndKeepsUsersAndStrategies() throws IOException {
    Path file = dir.resolve("EnglandPL-2022-2023.csv");
    Files.writeString(file, """
        Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA
        E0,06/08/2022,15:00,Northfield,Harbour City,2,0,2.10,3.40,3.60
        E0,06/08/2022,17:30,Kingsbridge,Westmoor Rovers,1,1,1.80,3.60,4.50
        E0,13/08/2022,15:00,Harbour City,Kingsbridge,0,1,2.60,3.20,2.80
        """);
    loader.load(file);
    /* Stands in for an older database that still holds a synthetic dataset. */
    jdbc.sql("UPDATE dataset SET synthetic = true").update();
    long user = jdbc.sql("INSERT INTO app_user (email, name, password_hash) VALUES ('keeper@example.com', 'Keeper', 'x') RETURNING id")
        .query(Long.class).single();
    jdbc.sql("""
        INSERT INTO strategy (user_id, name, scope, patterns, bankroll, profit, roi, bets)
        VALUES (:u, 'Kept', '{"competitions":["EPL"]}', '[]', 1000, 0, 0, 0)""").param("u", user).update();
    long version = DataVersion.current(jdbc);

    DatasetPurger.Result r = purger.purgeSynthetic();

    assertThat(r.datasets()).isEqualTo(1);
    assertThat(r.fixtures()).isEqualTo(3);
    for (String t : List.of("dataset", "competition", "season", "team", "competition_entry", "fixture", "fixture_odds")) {
      assertThat(count(t)).as(t).isZero();
    }
    assertThat(count("app_user")).isEqualTo(1);
    assertThat(count("strategy")).isEqualTo(1);
    assertThat(DataVersion.current(jdbc)).isEqualTo(version + 1);

    /* Nothing left to purge, so the web instances are not told to reload. */
    assertThat(purger.purgeSynthetic().datasets()).isZero();
    assertThat(DataVersion.current(jdbc)).isEqualTo(version + 1);
  }
}
