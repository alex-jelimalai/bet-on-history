package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.data.CatalogueService;
import com.betonhistory.engine.Backtester;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** The whole application against a real PostgreSQL loaded by the Liquibase changelog, synthetic data included. */
@SpringBootTest(properties = {"spring.liquibase.contexts=main,mock", "boh.demo.enabled=true"})
@AutoConfigureMockMvc
@Import(PostgresContainer.class)
class ApiIT {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CatalogueService catalogue;

  private static final String PASSWORD = "blue harbour lantern 7";
  private static final List<Map<String, Object>> PATTERNS = List.of(
      Map.of("id", "p1", "on", true, "n", 2, "trigger", "W", "venue", "any", "bet", "win", "stake", 10),
      Map.of("id", "p2", "on", true, "n", 2, "trigger", "L", "venue", "any", "bet", "win", "stake", 10));

  private Browser signedIn() {
    Browser b = new Browser(mvc).csrf();
    var r = b.post("/api/auth/register", Map.of("name", "Test Punter", "email", "t-" + UUID.randomUUID() + "@example.com",
        "password", PASSWORD, "adult", true, "terms", true, "favCompetition", "EPL", "favTeam", "arsenal"));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    return b.csrf();
  }

  @Test
  void liquibaseLoadsTheSyntheticDatasetAndMovesIdentitiesPastIt() {
    assertThat(jdbc.sql("SELECT count(*) FROM fixture").query(Long.class).single()).isEqualTo(16830);
    assertThat(jdbc.sql("SELECT count(*) FROM fixture_odds").query(Long.class).single()).isEqualTo(16830);
    assertThat(jdbc.sql("SELECT synthetic FROM dataset WHERE code = 'synthetic'").query(Boolean.class).single()).isTrue();
    long next = jdbc.sql("INSERT INTO dataset (code, name, synthetic) VALUES ('probe', 'probe', true) RETURNING id").query(Long.class).single();
    jdbc.sql("DELETE FROM dataset WHERE id = :id").param("id", next).update();
    assertThat(next).isGreaterThan(1);
    assertThat(jdbc.sql("SELECT min(kickoff) FROM fixture").query(Instant.class).single()).isEqualTo(Instant.parse("2019-08-10T11:30:00Z"));
  }

  @Test
  void theCatalogueIsPublicAndSaysTheDataIsSynthetic() {
    JsonNode c = new Browser(mvc).get("/api/catalogue").body();
    assertThat(c.get("dataset").get("synthetic").asBoolean()).isTrue();
    assertThat(c.get("competitions")).hasSize(12);
    assertThat(c.get("competitions").get(0).get("kind").asString()).isEqualTo("LEAGUE");
    assertThat(c.get("competitions").get(11).get("kind").asString()).isEqualTo("EUROPE");
    assertThat(c.get("seasons")).hasSize(5);
    assertThat(c.get("liveSeason").get("sourceSeason").asString()).isEqualTo("2023/24");
    JsonNode e = new Browser(mvc).get("/api/entrants?season=2023/24").body();
    assertThat(e.get("competitions").get("UCL")).hasSize(32);
    assertThat(e.get("competitions").get("EPL").get(0).get("code").asString()).isEqualTo("man-city");
  }

  @Test
  void everythingElseNeedsASessionAndACsrfToken() {
    assertThat(new Browser(mvc).get("/api/meta").status()).isEqualTo(401);
    assertThat(new Browser(mvc).get("/api/strategies").status()).isEqualTo(401);
    Browser b = signedIn();
    assertThat(b.get("/api/meta").status()).isEqualTo(200);
    String scope = "{\"competitions\":[\"EPL\"],\"season\":\"2023/24\",\"teams\":[\"arsenal\"]}";
    assertThat(b.withoutCsrf().post("/api/scope/fixtures", scope).status()).isEqualTo(403);
  }

  @Test
  void registeringSignsInAndSignOutEndsTheSession() {
    Browser b = signedIn();
    JsonNode me = b.get("/api/auth/me").body().get("user");
    assertThat(me.get("name").asString()).isEqualTo("Test Punter");
    assertThat(me.get("favTeam").asString()).isEqualTo("arsenal");
    String hash = jdbc.sql("SELECT password_hash FROM app_user WHERE id = :id").param("id", me.get("id").asLong()).query(String.class).single();
    assertThat(hash).startsWith("{pbkdf2@SpringSecurity_v5_8}").doesNotContain(PASSWORD);
    assertThat(b.post("/api/auth/logout", null).status()).isEqualTo(204);
    assertThat(b.get("/api/auth/me").body().get("user").isNull()).isTrue();
    assertThat(b.get("/api/meta").status()).isEqualTo(401);
  }

  @Test
  void registrationRejectsWeakInputFieldByField() {
    Browser b = new Browser(mvc).csrf();
    var r = b.post("/api/auth/register", Map.of("name", "A", "email", "nope", "password", "password123",
        "adult", false, "terms", false));
    assertThat(r.status()).isEqualTo(400);
    assertThat(r.body().get("fieldErrors").propertyNames()).contains("name", "email", "password", "adult", "terms");
  }

  @Test
  void aWrongPasswordAndAnUnknownEmailLookTheSame() {
    Browser owner = signedIn();
    String email = owner.get("/api/auth/me").body().get("user").get("email").asString();
    Browser b = new Browser(mvc).csrf();
    var wrong = b.post("/api/auth/login", Map.of("email", email, "password", "not the password at all", "remember", false));
    var unknown = b.post("/api/auth/login", Map.of("email", "nobody-" + UUID.randomUUID() + "@example.com",
        "password", "not the password at all", "remember", false));
    assertThat(wrong.status()).isEqualTo(401).isEqualTo(unknown.status());
    assertThat(wrong.raw()).isEqualTo(unknown.raw());
  }

  @Test
  void fiveFailuresLockTheEmailEvenForTheRightPassword() {
    Browser owner = signedIn();
    String email = owner.get("/api/auth/me").body().get("user").get("email").asString();
    Browser b = new Browser(mvc).csrf();
    Browser.Response last = null;
    for (int i = 0; i < 5; i++) last = b.post("/api/auth/login", Map.of("email", email, "password", "wrong password " + i, "remember", false));
    assertThat(last.status()).isEqualTo(429);
    assertThat(last.body().get("retryAfterSeconds").asLong()).isPositive();
    assertThat(b.post("/api/auth/login", Map.of("email", email, "password", PASSWORD, "remember", false)).status()).isEqualTo(429);
  }

  @Test
  void signInRotatesTheSessionId() {
    Browser owner = signedIn();
    String email = owner.get("/api/auth/me").body().get("user").get("email").asString();
    Browser b = new Browser(mvc).csrf();
    b.post("/api/auth/login", Map.of("email", "nobody@example.com", "password", "x", "remember", false));
    String before = b.cookie("SESSION");
    assertThat(b.post("/api/auth/login", Map.of("email", email, "password", PASSWORD, "remember", true)).status()).isEqualTo(200);
    assertThat(b.cookie("SESSION")).isNotNull().isNotEqualTo(before);
  }

  @Test
  void aResetRequestAnswersTheSameForAnyEmail() {
    Browser b = new Browser(mvc).csrf();
    var a = b.post("/api/auth/reset", Map.of("email", "demo@example.com"));
    var c = b.post("/api/auth/reset", Map.of("email", "demo2@example.com"));
    assertThat(a.status()).isEqualTo(202).isEqualTo(c.status());
    assertThat(a.body().get("message").asString().replace("demo@", "demo2@")).isEqualTo(c.body().get("message").asString());
  }

  @Test
  void theDemoAccountSignsInWithoutAPassword() {
    Browser b = new Browser(mvc).csrf();
    assertThat(b.get("/api/auth/me").body().get("demoEnabled").asBoolean()).isTrue();
    var r = b.post("/api/auth/demo", null);
    assertThat(r.status()).isEqualTo(200);
    assertThat(r.body().get("demo").asBoolean()).isTrue();
    assertThat(b.post("/api/auth/login", Map.of("email", "demo@example.com", "password", "anything at all 1", "remember", false)).status())
        .isEqualTo(401);
  }

  @Test
  void manualPlayHidesResultsUntilTheReveal() {
    Browser b = signedIn();
    var list = b.post("/api/scope/fixtures", Map.of("competitions", List.of("EPL", "UCL"), "season", "2023/24", "teams", List.of("arsenal")));
    assertThat(list.status()).isEqualTo(200);
    assertThat(list.raw()).doesNotContain("Goals");
    JsonNode fixtures = list.body().get("fixtures");
    assertThat(fixtures.size()).isGreaterThanOrEqualTo(38);
    long id = fixtures.get(10).get("id").asLong();
    JsonNode preview = b.get("/api/fixtures/" + id + "/preview").body();
    assertThat(preview.get("home").get("form")).hasSize(5);
    assertThat(preview.get("markets")).hasSize(8);
    assertThat(preview.toString()).doesNotContain("homeGoals");
    JsonNode reveal = b.post("/api/fixtures/" + id + "/reveal", Map.of("market", "1", "stake", 25)).body();
    assertThat(reveal.get("bet").get("stake").asDouble()).isEqualTo(25);
    assertThat(reveal.get("winningMarkets").size()).isBetween(3, 4);
    assertThat(b.post("/api/fixtures/" + id + "/reveal", Map.of("market", "1", "stake", -5)).status()).isEqualTo(400);
    JsonNode summary = b.post("/api/summary", Map.of("bankroll", 1000, "bets", List.of(
        Map.of("stake", 10, "odds", 2.0, "won", true, "pl", 10), Map.of("stake", 10, "odds", 2.0, "won", false, "pl", -10)))).body();
    assertThat(summary.get("final").asDouble()).isEqualTo(1000);
    assertThat(summary.get("equity")).hasSize(3);
  }

  @Test
  void aBacktestMatchesTheEngineAndSavedStrategiesArePrivate() {
    Browser a = signedIn(), other = signedIn();
    Map<String, Object> scope = Map.of("competitions", List.of("EPL", "UCL"), "season", "2022/23",
        "teams", List.of("arsenal", "liverpool", "man-city", "newcastle", "tottenham"));
    JsonNode run = a.post("/api/backtest", Map.of("scope", scope, "patterns", PATTERNS, "bankroll", 1000)).body();
    List<Pattern> patterns = List.of(new Pattern("p1", true, 2, "W", "any", "win", 10), new Pattern("p2", true, 2, "L", "any", "win", 10));
    int expected = Backtester.run(catalogue.current().book(), new Scope(List.of("EPL", "UCL"), "2022/23",
        List.of("arsenal", "liverpool", "man-city", "newcastle", "tottenham")), patterns).size();
    assertThat(run.get("summary").get("n").asInt()).isEqualTo(expected).isPositive();
    assertThat(run.get("bets")).hasSize(expected);
    assertThat(run.get("summary").get("equity")).hasSize(expected + 1);
    assertThat(run.get("byCompetition").size()).isBetween(1, 2);

    var saved = a.post("/api/strategies", Map.of("name", "Streaks", "scope", scope, "patterns", PATTERNS, "bankroll", 1000));
    assertThat(saved.status()).isEqualTo(201);
    long id = saved.body().get("id").asLong();
    assertThat(saved.body().get("bets").asInt()).isEqualTo(expected);
    assertThat(other.get("/api/strategies").body()).isEmpty();
    assertThat(other.delete("/api/strategies/" + id).status()).isEqualTo(404);
    assertThat(a.get("/api/strategies").body()).hasSize(1);
    assertThat(a.delete("/api/strategies/" + id).status()).isEqualTo(204);

    var tooMany = a.post("/api/backtest", Map.of("scope", scope, "patterns", List.of(Map.of("id", "x", "on", true, "n", 99,
        "trigger", "W", "venue", "any", "bet", "win", "stake", 10)), "bankroll", 1000));
    assertThat(tooMany.status()).isEqualTo(400);
  }

  @Test
  void liveStrategiesRaiseSignalsAndMarksStayWithTheirOwner() {
    Browser a = signedIn(), other = signedIn();
    JsonNode season = a.get("/api/live/season").body();
    assertThat(season.get("synthetic").asBoolean()).isTrue();
    Instant clock = Instant.parse(season.get("serverNow").asString());
    var created = a.post("/api/live/strategies", Map.of("name", "Big six", "competitions", List.of("EPL", "UCL"),
        "teams", List.of("man-city", "arsenal", "liverpool", "man-united", "newcastle", "tottenham", "chelsea", "aston-villa"),
        "patterns", PATTERNS, "clock", clock.toString()));
    assertThat(created.status()).as(created.raw()).isEqualTo(201);
    long sid = created.body().get("id").asLong();

    JsonNode next = a.post("/api/live/next-alert", Map.of("clock", clock.toString(), "lead", 10_800_000)).body();
    assertThat(next.get("clock").isNull()).isFalse();
    String at = next.get("clock").asString();
    JsonNode board = a.get("/api/live/board?clock=" + at + "&lead=10800000").body();
    assertThat(board.get("radar").get(String.valueOf(sid))).hasSize(8);
    JsonNode due = null;
    for (JsonNode s : board.get("signals")) if (s.get("state").asString().equals("due")) due = s;
    assertThat(due).isNotNull();
    assertThat(due.get("game").get("homeGoals").isNull()).isTrue();

    String sig = java.net.URLEncoder.encode(due.get("id").asString(), java.nio.charset.StandardCharsets.UTF_8);
    assertThat(other.put("/api/live/marks/" + sig, Map.of("mark", "PLACED")).status()).isEqualTo(404);
    assertThat(a.put("/api/live/marks/" + sig, Map.of("mark", "PLACED")).status()).isEqualTo(204);
    assertThat(a.get("/api/live/board?clock=" + at).body().get("marks").get(due.get("id").asString()).asString()).isEqualTo("PLACED");
    assertThat(other.patch("/api/live/strategies/" + sid, Map.of("active", false)).status()).isEqualTo(404);
    assertThat(a.patch("/api/live/strategies/" + sid, Map.of("active", false)).body().get("active").asBoolean()).isFalse();
    assertThat(a.get("/api/live/board?clock=" + at).body().get("signals")).isEmpty();
  }
}
