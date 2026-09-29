package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.betonhistory.data.CatalogueService;
import com.betonhistory.data.load.LoadException;
import com.betonhistory.data.load.SeasonLoader;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Loading season files into an empty database, as a real deployment does: the
 * application changelog only, no synthetic seed. Clubs and prices are made up.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class LoadIT {

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  static final String HEADER = "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5,B365H,B365D,B365A";
  static final List<String> ROWS = List.of(
      "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,2.10,3.40,3.60,1.90,1.95,2.15,3.30,3.50",
      "E0,12/09/2020,17:30,Kingsbridge,Westmoor Rovers,2,2,1.80,3.60,4.50,1.70,2.20,1.83,3.50,4.40",
      "E0,19/09/2020,15:00,Harbour City,Kingsbridge,0,1,2.60,3.20,2.80,2.00,1.85,,,",
      "E0,19/09/2020,15:00,Westmoor Rovers,Northfield,,,3.10,3.30,2.35,1.95,1.90,3.00,3.25,2.40");

  @TempDir Path dir;
  @Autowired SeasonLoader loader;
  @Autowired CatalogueService catalogue;
  @Autowired JdbcClient jdbc;
  @Autowired MockMvc mvc;

  Path file(String name, List<String> rows) throws IOException {
    Path p = dir.resolve(name);
    Files.writeString(p, HEADER + "\n" + String.join("\n", rows) + "\n");
    return p;
  }

  long count(String sql) { return jdbc.sql(sql).query(Long.class).single(); }

  List<Long> fixtureIds() { return jdbc.sql("SELECT id FROM fixture ORDER BY id").query(Long.class).list(); }

  @Test
  void loadsASeasonAndReloadsItInPlace() throws IOException {
    SeasonLoader.Result r = loader.load(file("EnglandPL-2020-2021.csv", ROWS));

    assertThat(r.competition()).isEqualTo("EPL");
    assertThat(r.season()).isEqualTo("2020/21");
    assertThat(r.games()).isEqualTo(4);
    assertThat(r.played()).isEqualTo(3);
    assertThat(r.clubs()).isEqualTo(4);
    assertThat(r.added()).isEqualTo(4);
    assertThat(r.priced()).containsEntry("avg", 4).containsEntry("b365", 3);
    assertThat(jdbc.sql("SELECT synthetic FROM dataset WHERE code = 'history'").query(Boolean.class).single()).isFalse();
    assertThat(count("SELECT count(*) FROM competition_entry")).isEqualTo(4);
    assertThat(jdbc.sql("SELECT code FROM team ORDER BY code").query(String.class).list())
        .containsExactly("harbour-city", "kingsbridge", "northfield", "westmoor-rovers");

    /* The app now serves the real dataset, priced from the market average. */
    var c = catalogue.current();
    assertThat(c.dataset().code()).isEqualTo("history");
    assertThat(c.dataset().synthetic()).isFalse();
    assertThat(c.book().all()).hasSize(4);
    assertThat(c.book().all().get(0).odds().home()).isEqualTo(2.10);

    /* Reload with one score corrected and one game gone: ids are kept. */
    List<Long> before = fixtureIds();
    List<String> changed = List.of(ROWS.get(0).replace(",1,0,", ",3,0,"), ROWS.get(1), ROWS.get(2));
    SeasonLoader.Result again = loader.load(file("EnglandPL-2020-2021.csv", changed));

    assertThat(again.added()).isZero();
    assertThat(again.updated()).isEqualTo(3);
    assertThat(again.removed()).isEqualTo(1);
    assertThat(fixtureIds()).containsExactlyElementsOf(before.subList(0, 3));
    assertThat(count("SELECT home_goals FROM fixture WHERE id = " + before.get(0))).isEqualTo(3);
    assertThat(count("SELECT count(*) FROM fixture_odds")).isEqualTo(5);
    assertThat(catalogue.current().book().all()).hasSize(3);

    /* A second season joins the same dataset and clubs. */
    loader.load(file("EnglandPL-2021-2022.csv", List.of(
        "E0,14/08/2021,15:00,Northfield,Kingsbridge,1,1,2.00,3.40,3.80,1.90,1.95,,,")));
    assertThat(count("SELECT count(*) FROM dataset")).isEqualTo(1);
    assertThat(count("SELECT count(*) FROM season")).isEqualTo(2);
    assertThat(count("SELECT count(*) FROM team")).isEqualTo(4);

    /* The catalogue offers only what has games. La Liga has one game in
       2020/21, and Serie A exists with none, so it is not offered at all. */
    long ds = count("SELECT id FROM dataset");
    long s2020 = count("SELECT id FROM season WHERE label = '2020/21'");
    jdbc.sql("""
        INSERT INTO competition (dataset_id, code, name, kind, country, country_code, short_name, sort_order)
        VALUES (:d, 'LIGA', 'La Liga', 'LEAGUE', 'Spain', 'ESP', 'LIGA', 2),
               (:d, 'SERIEA', 'Serie A', 'LEAGUE', 'Italy', 'ITA', 'SA', 3)""").param("d", ds).update();
    jdbc.sql("""
        INSERT INTO team (dataset_id, code, name, country_code)
        VALUES (:d, 'costa-azul', 'Costa Azul', 'ESP'), (:d, 'sierra-alta', 'Sierra Alta', 'ESP')""").param("d", ds).update();
    jdbc.sql("""
        INSERT INTO fixture (dataset_id, competition_id, season_id, stage, round, kickoff, home_team_id, away_team_id,
                             home_goals, away_goals)
        SELECT :d, (SELECT id FROM competition WHERE code = 'LIGA'), :s, 'LEAGUE', 1, '2020-09-13T19:00:00Z',
               (SELECT id FROM team WHERE code = 'costa-azul'), (SELECT id FROM team WHERE code = 'sierra-alta'), 1, 0""")
        .param("d", ds).param("s", s2020).update();
    catalogue.refresh();

    JsonNode api = new Browser(mvc).get("/api/catalogue").body();
    assertThat(api.get("competitions")).extracting(n -> n.get("code").asString()).containsExactly("EPL", "LIGA");
    assertThat(api.get("competitions").get(0).get("seasons")).extracting(JsonNode::asString).containsExactly("2020/21", "2021/22");
    assertThat(api.get("competitions").get(1).get("seasons")).extracting(JsonNode::asString).containsExactly("2020/21");
    assertThat(api.get("seasons")).extracting(JsonNode::asString).containsExactly("2020/21", "2021/22");
  }

  @Test
  void aRejectedFileWritesNothing() throws IOException {
    long fixtures = count("SELECT count(*) FROM fixture");
    Path bad = file("EnglandPL-2019-2020.csv", List.of(
        "E0,10/08/2019,15:00,Northfield,Harbour City,1,0,2.10,3.40,3.60,1.90,1.95,,,",
        "E0,11/08/2019,15:00,Kingsbridge,Kingsbridge,1,0,2.10,3.40,3.60,1.90,1.95,,,"));
    assertThatThrownBy(() -> loader.load(bad)).isInstanceOf(LoadException.class);
    assertThat(count("SELECT count(*) FROM fixture")).isEqualTo(fixtures);
    assertThat(count("SELECT count(*) FROM season WHERE label = '2019/20'")).isZero();

    assertThatThrownBy(() -> loader.load(file("ScotlandSP-2020-2021.csv", ROWS)))
        .isInstanceOf(LoadException.class).hasMessageContaining("unknown league 'ScotlandSP'");
  }
}
