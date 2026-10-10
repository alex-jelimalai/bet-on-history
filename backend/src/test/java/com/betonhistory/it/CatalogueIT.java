package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.data.CatalogueService;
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
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The web app picking up what the admin app writes, from an empty database
 * as a real deployment starts: the changelog only, no synthetic seed. Writes
 * go through the season loader (see TestLoader), and the app only sees them
 * once it checks the data version, as it would across processes. Clubs and
 * prices are made up.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@Import(TestLoader.class)
class CatalogueIT {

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

  @Test
  void servesWhatIsLoadedOnceTheDataVersionMoves() throws IOException {
    assertThat(catalogue.current().dataset()).isNull();

    loader.load(file("EnglandPL-2020-2021.csv", ROWS));
    /* Nothing changes until the next check, and a check with nothing new
       keeps the snapshot as it is. */
    assertThat(catalogue.current().dataset()).isNull();
    catalogue.checkForChanges();

    /* The app now serves the real dataset, priced from the market average. */
    var c = catalogue.current();
    assertThat(c.dataset().code()).isEqualTo("history");
    assertThat(c.dataset().synthetic()).isFalse();
    assertThat(c.book().all()).hasSize(4);
    assertThat(c.book().all().get(0).odds().home()).isEqualTo(2.10);
    catalogue.checkForChanges();
    assertThat(catalogue.current()).isSameAs(c);

    /* A reload with one game gone shows once checked. */
    loader.load(file("EnglandPL-2020-2021.csv", ROWS.subList(0, 3)));
    catalogue.checkForChanges();
    assertThat(catalogue.current().book().all()).hasSize(3);

    loader.load(file("EnglandPL-2021-2022.csv", List.of(
        "E0,14/08/2021,15:00,Northfield,Kingsbridge,1,1,2.00,3.40,3.80,1.90,1.95,,,")));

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
    DataVersion.bump(jdbc);
    catalogue.checkForChanges();

    JsonNode api = new Browser(mvc).get("/api/catalogue").body();
    assertThat(api.get("competitions")).extracting(n -> n.get("code").asString()).containsExactly("EPL", "LIGA");
    assertThat(api.get("competitions").get(0).get("seasons")).extracting(JsonNode::asString).containsExactly("2020/21", "2021/22");
    assertThat(api.get("competitions").get(1).get("seasons")).extracting(JsonNode::asString).containsExactly("2020/21");
    assertThat(api.get("seasons")).extracting(JsonNode::asString).containsExactly("2020/21", "2021/22");
  }
}
