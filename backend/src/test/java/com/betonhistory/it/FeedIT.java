package com.betonhistory.it;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.data.CatalogueService;
import com.betonhistory.data.feed.FeedProperties;
import com.betonhistory.data.feed.FeedProvider;
import com.betonhistory.data.feed.SeasonFeed;
import com.betonhistory.data.feed.footballdata.FootballDataFeed;
import com.betonhistory.data.load.MatchFile;
import com.betonhistory.data.load.SeasonLoader;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The daily import over a run of made-up days, into an empty database:
 * football-data.co.uk first, then a made-up licensed provider that names clubs
 * its own way. Files are served from memory, never fetched, and the clubs,
 * scores and prices are invented.
 */
@SpringBootTest
@Testcontainers
class FeedIT {

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  static final String SEASON = "mmz4281/3031/E0.csv";
  static final String FIXTURES = "fixtures.csv";
  static final String SEASON_HEADER = "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA";
  static final String FIXTURES_HEADER = "Div,Date,Time,HomeTeam,AwayTeam,AvgH,AvgD,AvgA";

  @Autowired SeasonLoader loader;
  @Autowired CatalogueService catalogue;
  @Autowired JdbcClient jdbc;

  /** The published files; a null value is a file that is not there, a missing key a fetch that fails. */
  final Map<String, String> files = new HashMap<>();

  SeasonFeed.Report runOn(String instant) { return runOn(instant, FootballDataFeed.ID); }

  SeasonFeed.Report runOn(String instant, String provider) {
    var props = new FeedProperties(true, "-", ZoneId.of("Europe/London"), provider, List.of("EnglandPL", "SpainLaLiga"));
    FootballDataFeed footballData = new FootballDataFeed(path -> {
      if (!files.containsKey(path)) throw new IOException("connection reset");
      String body = files.get(path);
      return body == null ? null : body.getBytes(UTF_8);
    });
    return new SeasonFeed(props, List.of(footballData, licensed()), loader,
        Clock.fixed(Instant.parse(instant), ZoneOffset.UTC)).run();
  }

  /** Games as a licensed service might send them, with its own club names; see data-load/feeds/test-licensed/clubs.csv. */
  final List<MatchFile.Match> licensedGames = new ArrayList<>();

  FeedProvider licensed() {
    return new FeedProvider() {
      @Override public String id() { return "test-licensed"; }
      @Override public Run open(int start) {
        return league -> MatchFile.of(new MatchFile.Name("test-licensed " + league.code(), league.prefix(), start), league,
            league.code().equals("EPL") ? licensedGames : List.of());
      }
    };
  }

  void publish(String path, String header, String... rows) { files.put(path, header + "\n" + String.join("\n", rows) + "\n"); }

  long count(String sql) { return jdbc.sql(sql).query(Long.class).single(); }

  Long fixture(String home, String away) {
    return jdbc.sql("""
            SELECT f.id FROM fixture f JOIN team h ON h.id = f.home_team_id JOIN team a ON a.id = f.away_team_id
            WHERE h.code = :h AND a.code = :a""")
        .param("h", home).param("a", away).query(Long.class).optional().orElse(null);
  }

  double avgHome(long fixture) {
    return jdbc.sql("SELECT home FROM fixture_odds WHERE fixture_id = :f AND source = 'avg'").param("f", fixture)
        .query(Double.class).single();
  }

  @Test
  void importsPlayedAndUpcomingGamesDayByDay() {
    /* Wednesday 09/10/2030. Two games played, three to come, and La Liga's
       first game is listed before its season file exists. The bad row is
       another division's and does not stop either league. */
    files.put("mmz4281/3031/SP1.csv", null);
    publish(SEASON, SEASON_HEADER,
        "E0,21/09/2030,15:00,Northfield,Harbour City,2,0,1.80,3.60,4.40",
        "E0,28/09/2030,15:00,Kingsbridge,Westmoor Rovers,1,1,2.40,3.30,3.00");
    publish(FIXTURES, FIXTURES_HEADER,
        "E0,12/10/2030,15:00,Harbour City,Kingsbridge,2.10,3.40,3.60",
        "E0,12/10/2030,17:30,Westmoor Rovers,Northfield,3.10,3.30,2.35",
        "E0,19/10/2030,15:00,Northfield,Kingsbridge,1.70,3.80,4.80",
        "SP1,12/10/2030,20:00,Costa Azul,Sierra Alta,2.00,3.40,3.90",
        "D1,99/10/2030,xx,Nowhere,Nowhere,,,");

    SeasonFeed.Report day1 = runOn("2030-10-09T08:00:00Z");
    assertThat(day1.failed()).isEmpty();
    assertThat(day1.loaded()).extracting(SeasonLoader.Result::competition).containsExactly("EPL", "LIGA");
    SeasonLoader.Result epl = day1.loaded().get(0);
    assertThat(epl.season()).isEqualTo("2030/31");
    assertThat(epl.games()).isEqualTo(5);
    assertThat(epl.played()).isEqualTo(2);
    assertThat(epl.added()).isEqualTo(5);

    /* The live alerts now watch the new season, upcoming games included. */
    var live = catalogue.current().liveSeason();
    assertThat(live.label()).isEqualTo("2030/31");
    assertThat(live.games()).hasSize(6);

    /* Thursday: the price of one upcoming game moves. The game keeps its id,
       which live alerts are keyed by. */
    long harbourKings = fixture("harbour-city", "kingsbridge");
    publish(FIXTURES, FIXTURES_HEADER,
        "E0,12/10/2030,15:00,Harbour City,Kingsbridge,2.25,3.40,3.40",
        "E0,12/10/2030,17:30,Westmoor Rovers,Northfield,3.10,3.30,2.35",
        "E0,19/10/2030,15:00,Northfield,Kingsbridge,1.70,3.80,4.80",
        "SP1,12/10/2030,20:00,Costa Azul,Sierra Alta,2.00,3.40,3.90");
    SeasonFeed.Report day2 = runOn("2030-10-10T08:00:00Z");
    assertThat(day2.loaded().get(0).added()).isZero();
    assertThat(day2.loaded().get(0).updated()).isEqualTo(5);
    assertThat(fixture("harbour-city", "kingsbridge")).isEqualTo(harbourKings);
    assertThat(avgHome(harbourKings)).isEqualTo(2.25);

    /* Monday 14/10. One weekend game has its result. The other has none yet
       and has left the fixtures file: it stays, so alerts wait for it. The
       19/10 game has gone from the list, so it was put back, and it goes. La
       Liga lists nothing this week, which changes nothing. */
    publish(SEASON, SEASON_HEADER,
        "E0,21/09/2030,15:00,Northfield,Harbour City,2,0,1.80,3.60,4.40",
        "E0,28/09/2030,15:00,Kingsbridge,Westmoor Rovers,1,1,2.40,3.30,3.00",
        "E0,12/10/2030,15:00,Harbour City,Kingsbridge,0,1,2.20,3.40,3.45");
    publish(FIXTURES, FIXTURES_HEADER, "E0,20/10/2030,14:00,Westmoor Rovers,Harbour City,2.50,3.30,2.90");
    SeasonFeed.Report day3 = runOn("2030-10-14T08:00:00Z");
    assertThat(day3.failed()).isEmpty();
    assertThat(day3.skipped()).containsExactly("SpainLaLiga");
    SeasonLoader.Result monday = day3.loaded().get(0);
    assertThat(monday.played()).isEqualTo(3);
    assertThat(monday.added()).isEqualTo(1);
    assertThat(monday.kept()).isEqualTo(1);
    assertThat(monday.removed()).isEqualTo(1);
    assertThat(fixture("harbour-city", "kingsbridge")).isEqualTo(harbourKings);
    assertThat(count("SELECT home_goals FROM fixture WHERE id = " + harbourKings)).isZero();
    assertThat(fixture("westmoor-rovers", "northfield")).isNotNull();
    assertThat(fixture("northfield", "kingsbridge")).isNull();
    assertThat(fixture("costa-azul", "sierra-alta")).isNotNull();

    /* The season file goes missing for a day. Loading the fixtures alone
       would drop three results, so the league is left as it was. */
    long fixtures = count("SELECT count(*) FROM fixture");
    files.put(SEASON, null);
    SeasonFeed.Report glitch = runOn("2030-10-15T08:00:00Z");
    assertThat(glitch.loaded()).isEmpty();
    assertThat(glitch.failed()).singleElement().asString().contains("3 games would lose a stored result");
    assertThat(count("SELECT count(*) FROM fixture")).isEqualTo(fixtures);

    /* Nor does anything change when the fixtures file cannot be fetched. */
    files.remove(FIXTURES);
    SeasonFeed.Report offline = runOn("2030-10-16T08:00:00Z");
    assertThat(offline.failed()).containsExactly("football-data: fixtures.csv: connection reset");
    assertThat(count("SELECT count(*) FROM fixture")).isEqualTo(fixtures);

    /* Two weeks on, a game still without a result was most likely postponed,
       and it goes until it is rescheduled. The 20/10 game is still awaited. */
    publish(SEASON, SEASON_HEADER,
        "E0,21/09/2030,15:00,Northfield,Harbour City,2,0,1.80,3.60,4.40",
        "E0,28/09/2030,15:00,Kingsbridge,Westmoor Rovers,1,1,2.40,3.30,3.00",
        "E0,12/10/2030,15:00,Harbour City,Kingsbridge,0,1,2.20,3.40,3.45");
    publish(FIXTURES, FIXTURES_HEADER, "SP1,02/11/2030,20:00,Sierra Alta,Costa Azul,2.00,3.40,3.90");
    SeasonFeed.Report later = runOn("2030-10-27T08:00:00Z");
    SeasonLoader.Result sunday = later.loaded().get(0);
    assertThat(sunday.removed()).isEqualTo(1);
    assertThat(sunday.kept()).isEqualTo(1);
    assertThat(fixture("westmoor-rovers", "northfield")).isNull();
    assertThat(fixture("westmoor-rovers", "harbour-city")).isNotNull();
    /* The same holds for La Liga's opener, which never got a result. */
    assertThat(later.loaded().get(1).removed()).isEqualTo(1);
    assertThat(fixture("costa-azul", "sierra-alta")).isNull();
    assertThat(fixture("sierra-alta", "costa-azul")).isNotNull();

    /* The next day a licensed provider takes over, naming clubs its own way.
       Its clubs.csv maps them back, so every game keeps its id and no club
       is created twice. It has the 20/10 result and a new upcoming game. */
    long teams = count("SELECT count(*) FROM team");
    List<Long> ids = jdbc.sql("SELECT id FROM fixture ORDER BY id").query(Long.class).list();
    licensedGames.addAll(List.of(
        MatchFile.game(Instant.parse("2030-09-21T14:00:00Z"), "Northfield FC", "Harbour City AFC", 2, 0, null),
        MatchFile.game(Instant.parse("2030-09-28T14:00:00Z"), "Kingsbridge Town", "Westmoor Rovers FC", 1, 1, null),
        MatchFile.game(Instant.parse("2030-10-12T14:00:00Z"), "Harbour City AFC", "Kingsbridge Town", 0, 1, null),
        MatchFile.game(Instant.parse("2030-10-20T13:00:00Z"), "Westmoor Rovers FC", "Harbour City AFC", 2, 2,
            Map.of("acme", new MatchFile.Prices(2.45, 3.30, 2.95, null, null))),
        MatchFile.game(Instant.parse("2030-11-02T15:00:00Z"), "Northfield FC", "Westmoor Rovers FC", null, null,
            Map.of("acme", new MatchFile.Prices(1.60, 4.00, 5.25, 1.70, 2.15)))));
    SeasonFeed.Report switched = runOn("2030-10-28T08:00:00Z", "test-licensed");
    assertThat(switched.provider()).isEqualTo("test-licensed");
    assertThat(switched.failed()).isEmpty();
    assertThat(switched.skipped()).containsExactly("SpainLaLiga");
    SeasonLoader.Result handover = switched.loaded().get(0);
    assertThat(handover.removed()).isZero();
    assertThat(handover.added()).isEqualTo(1);
    assertThat(handover.played()).isEqualTo(4);
    assertThat(handover.priced()).containsOnlyKeys("acme");
    assertThat(count("SELECT count(*) FROM team")).isEqualTo(teams);
    assertThat(jdbc.sql("SELECT id FROM fixture ORDER BY id").query(Long.class).list()).containsAll(ids);
    assertThat(count("SELECT home_goals FROM fixture WHERE id = " + fixture("westmoor-rovers", "harbour-city"))).isEqualTo(2);
  }
}
