package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.betonhistory.data.CatalogueService;
import com.betonhistory.data.load.SeasonLoader;
import com.betonhistory.engine.Backtester;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import java.io.IOException;
import org.springframework.core.io.ClassPathResource;
import org.junit.jupiter.api.Assumptions;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/**
 * The whole application against a real PostgreSQL: the Liquibase schema, then
 * two made-up seasons loaded through the season loader (see SeasonFiles).
 */
@SpringBootTest(properties = {"boh.demo.enabled=true"})
@AutoConfigureMockMvc
@Import({PostgresContainer.class, TestLoader.class})
class ApiIT {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CatalogueService catalogue;
  @Autowired SeasonLoader loader;

  /* Loaded once for the shared context; every test reads the same data. */
  private static SeasonFiles.Current current;

  @BeforeEach
  void loadSeasons() throws IOException {
    if (current == null) {
      current = SeasonFiles.load(loader, Files.createTempDirectory("seasons"), Instant.now());
      catalogue.checkForChanges();
    }
  }

  private static final String PASSWORD = "blue harbour lantern 7";
  private static final List<Map<String, Object>> PATTERNS = List.of(
      Map.of("id", "p1", "on", true, "n", 2, "trigger", "W", "venue", "any", "bet", "win", "stake", 10),
      Map.of("id", "p2", "on", true, "n", 2, "trigger", "L", "venue", "any", "bet", "win", "stake", 10));

  private Browser signedIn() {
    Browser b = new Browser(mvc).csrf();
    var r = b.post("/api/auth/register", Map.of("name", "Test Punter", "email", "t-" + UUID.randomUUID() + "@example.com",
        "password", PASSWORD, "adult", true, "terms", true, "favCompetition", "EPL", "favTeam", "northfield"));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    return b.csrf();
  }

  /* Only meaningful with the frontend packaged (not under -DskipFrontend). */
  @Test
  void theBuiltBundleIsServedAndUnknownPagesAreNot() throws Exception {
    var index = new ClassPathResource("META-INF/resources/index.html");
    Assumptions.assumeTrue(index.exists(), "frontend not packaged");
    String html = index.getContentAsString(StandardCharsets.UTF_8);
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("/assets/[^\"]+\\.js").matcher(html);
    assertThat(m.find()).as("index.html names its script").isTrue();
    /* The front page is prerendered into the HTML for crawlers that run no JavaScript. */
    assertThat(html).contains("<div id=\"root\"><div class=\"auth\">").contains("<h1>");
    var script = mvc.perform(get(m.group())).andReturn().getResponse();
    assertThat(script.getStatus()).as(m.group()).isEqualTo(200);
    assertThat(script.getContentType()).contains("javascript");
    /* Hashed files are kept for a year; the page that names them is revalidated every time. */
    assertThat(script.getHeader("Cache-Control")).contains("max-age=31536000").contains("immutable");
    for (String page : List.of("/terms", "/privacy", "/reset", "/plans")) {
      assertThat(new Browser(mvc).get(page).status()).as(page).isEqualTo(200);
    }
    /* The findings are prerendered one file each, served on their own address. */
    var findings = mvc.perform(get("/findings")).andReturn().getResponse();
    assertThat(findings.getForwardedUrl()).isEqualTo("/findings/index.html");
    assertThat(findings.getHeader("Cache-Control")).isEqualTo("no-cache");
    String page = new ClassPathResource("META-INF/resources/findings/every-home-team/index.html").getContentAsString(StandardCharsets.UTF_8);
    assertThat(page).contains("<link rel=\"canonical\" href=\"https://pastpitch.com/findings/every-home-team\">")
        .contains("<title>What backing every home team costs | PastPitch</title>")
        .contains("<h1>What backing every home team costs</h1>");
    assertThat(new ClassPathResource("META-INF/resources/sitemap.xml").getContentAsString(StandardCharsets.UTF_8))
        .contains("<loc>https://pastpitch.com/findings/every-home-team</loc>");
    assertThat(new Browser(mvc).get("/findings/no-such-finding").status()).isEqualTo(404);
    assertThat(new Browser(mvc).get("/no-such-page").status()).isEqualTo(404);
    assertThat(new Browser(mvc).get("/assets/no-such-file.js").status()).isEqualTo(404);
  }

  @Test
  void theSchemaHoldsOnlyWhatWasLoaded() {
    /* Liquibase creates tables only: no seed, synthetic or otherwise. */
    assertThat(jdbc.sql("SELECT code FROM dataset").query(String.class).list()).containsExactly("history");
    assertThat(jdbc.sql("SELECT count(*) FROM dataset WHERE synthetic").query(Long.class).single()).isZero();
    assertThat(jdbc.sql("SELECT count(*) FROM fixture").query(Long.class).single()).isEqualTo(2L * SeasonFiles.GAMES);
    assertThat(jdbc.sql("SELECT count(*) FROM fixture_odds").query(Long.class).single()).isEqualTo(2L * SeasonFiles.GAMES);
  }

  @Test
  void theCatalogueIsPublicAndListsWhatWasLoaded() {
    JsonNode c = new Browser(mvc).get("/api/catalogue").body();
    assertThat(c.get("dataset").get("synthetic").asBoolean()).isFalse();
    assertThat(c.get("competitions")).hasSize(1);
    assertThat(c.get("competitions").get(0).get("code").asString()).isEqualTo("EPL");
    assertThat(c.get("competitions").get(0).get("seasons")).extracting(JsonNode::asString)
        .containsExactly(SeasonFiles.PAST, current.season());
    assertThat(c.get("seasons")).extracting(JsonNode::asString).containsExactly(SeasonFiles.PAST, current.season());
    assertThat(c.get("liveSeason").get("sourceSeason").asString()).isEqualTo(current.season());
    JsonNode e = new Browser(mvc).get("/api/entrants?season=" + SeasonFiles.PAST).body();
    assertThat(e.get("competitions").get("EPL")).extracting(t -> t.get("code").asString())
        .containsExactlyInAnyOrderElementsOf(SeasonFiles.CODES);
  }

  @Test
  void onlyTheAppsOwnPagesServeTheApp() throws Exception {
    for (String page : List.of("/", "/manual", "/auto", "/live", "/s/AbC123-_xyz", "/login", "/plans")) {
      var res = mvc.perform(get(page)).andReturn().getResponse();
      assertThat(res.getForwardedUrl()).as(page).isEqualTo("/index.html");
      assertThat(res.getHeader("Cache-Control")).as(page).isEqualTo("no-cache");
    }
    /* Anything else is a real 404, so search engines see no copies of the app. */
    for (String page : List.of("/no-such-page", "/plans/extra", "/s/", "/auto/extra", "/findings/no-such-finding", "/findings/Bad_Slug", "/findings/a/b")) {
      assertThat(mvc.perform(get(page)).andReturn().getResponse().getStatus()).as(page).isEqualTo(404);
    }
  }

  @Test
  void everythingElseNeedsASessionAndACsrfToken() {
    assertThat(new Browser(mvc).get("/api/meta").status()).isEqualTo(401);
    assertThat(new Browser(mvc).get("/api/strategies").status()).isEqualTo(401);
    Browser b = signedIn();
    assertThat(b.get("/api/meta").status()).isEqualTo(200);
    String scope = "{\"competitions\":[\"EPL\"],\"season\":\"2022/23\",\"teams\":[\"northfield\"]}";
    assertThat(b.withoutCsrf().post("/api/scope/fixtures", scope).status()).isEqualTo(403);
  }

  @Test
  void registeringSignsInAndSignOutEndsTheSession() {
    Browser b = signedIn();
    JsonNode me = b.get("/api/auth/me").body().get("user");
    assertThat(me.get("name").asString()).isEqualTo("Test Punter");
    assertThat(me.get("favTeam").asString()).isEqualTo("northfield");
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
  void messagesFollowTheRequestedLanguage() {
    Map<String, Object> bad = Map.of("email", "nobody-" + UUID.randomUUID() + "@example.com", "password", "x", "remember", false);
    String english = new Browser(mvc).csrf().post("/api/auth/login", bad).body().get("message").asString();
    String romanian = new Browser(mvc).language("ro-RO").csrf().post("/api/auth/login", bad).body().get("message").asString();
    String unknown = new Browser(mvc).language("ja").csrf().post("/api/auth/login", bad).body().get("message").asString();
    assertThat(english).isEqualTo("That email and password do not match an account.");
    assertThat(romanian).isNotBlank().isNotEqualTo(english);
    assertThat(unknown).isEqualTo(english);
    var fields = new Browser(mvc).language("de-DE").csrf().post("/api/auth/register", Map.of("name", "A", "email", "nope",
        "password", "password123", "adult", false, "terms", false)).body().get("fieldErrors");
    assertThat(fields.get("email").asString()).isNotEqualTo("Enter a valid email address.").doesNotContain("reg.");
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
  void theChannelTagOnTheSignUpLinkIsKeptAsASlugAndNeverRefused() {
    String q = "SELECT signup_ref FROM app_user WHERE email = :e";
    String tagged = "t-" + UUID.randomUUID() + "@example.com";
    var r = new Browser(mvc).csrf().post("/api/auth/register", Map.of("name", "Test Punter", "email", tagged,
        "password", PASSWORD, "adult", true, "terms", true, "ref", " Reddit-SoccerBetting "));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    assertThat(jdbc.sql(q).param("e", tagged).query(String.class).single()).isEqualTo("reddit-soccerbetting");
    /* A tag that is not a plain slug is dropped, and the sign-up still goes through. */
    String junk = "t-" + UUID.randomUUID() + "@example.com";
    r = new Browser(mvc).csrf().post("/api/auth/register", Map.of("name", "Test Punter", "email", junk,
        "password", PASSWORD, "adult", true, "terms", true, "ref", "<script>alert(1)</script>"));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    assertThat(jdbc.sql(q).param("e", junk).query(String.class).optional()).isEmpty();
    String plain = "t-" + UUID.randomUUID() + "@example.com";
    r = new Browser(mvc).csrf().post("/api/auth/register", Map.of("name", "Test Punter", "email", plain,
        "password", PASSWORD, "adult", true, "terms", true));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    assertThat(jdbc.sql(q).param("e", plain).query(String.class).optional()).isEmpty();
  }

  @Test
  void everySignInIsRecordedOnTheAccount() {
    Browser b = new Browser(mvc).csrf();
    String email = "t-" + UUID.randomUUID() + "@example.com";
    b.post("/api/auth/register", Map.of("name", "Test Punter", "email", email, "password", PASSWORD, "adult", true, "terms", true));
    String q = "SELECT last_login_at FROM app_user WHERE email = :e";
    Instant first = jdbc.sql(q).param("e", email).query(Instant.class).single();
    assertThat(first).as("registration signs the account in").isNotNull();
    b.csrf().post("/api/auth/logout", null);
    b = new Browser(mvc).csrf();
    assertThat(b.post("/api/auth/login", Map.of("email", email, "password", PASSWORD, "remember", false)).status()).isEqualTo(200);
    assertThat(jdbc.sql(q).param("e", email).query(Instant.class).single()).isAfterOrEqualTo(first);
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
    var list = b.post("/api/scope/fixtures", Map.of("competitions", List.of("EPL"), "season", SeasonFiles.PAST, "teams", List.of("northfield")));
    assertThat(list.status()).isEqualTo(200);
    assertThat(list.raw()).doesNotContain("Goals");
    JsonNode fixtures = list.body().get("fixtures");
    assertThat(fixtures.size()).isEqualTo(SeasonFiles.ROUNDS);
    /* Round 7, so both clubs have five earlier games of form. */
    long id = fixtures.get(6).get("id").asLong();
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
  void aSavedStrategyCanBeSharedByLink() {
    Browser a = signedIn(), other = signedIn();
    Map<String, Object> scope = Map.of("competitions", List.of("EPL"), "season", SeasonFiles.PAST, "teams", SeasonFiles.CODES);
    long id = a.post("/api/strategies", Map.of("name", "Streaks", "scope", scope, "patterns", PATTERNS, "bankroll", 1000)).body().get("id").asLong();

    /* Only the owner can mint the link, and it is the same link every time. */
    assertThat(other.post("/api/strategies/" + id + "/share", Map.of()).status()).isEqualTo(404);
    String token = a.post("/api/strategies/" + id + "/share", Map.of()).body().get("token").asString();
    assertThat(token).matches("[A-Za-z0-9_-]{22}");
    assertThat(a.post("/api/strategies/" + id + "/share", Map.of()).body().get("token").asString()).isEqualTo(token);

    /* Another account opens the definition and nothing else: no id, no owner. */
    JsonNode shared = other.get("/api/strategies/shared/" + token).body();
    assertThat(shared.get("name").asString()).isEqualTo("Streaks");
    assertThat(shared.get("bankroll").asDouble()).isEqualTo(1000);
    assertThat(shared.get("patterns")).hasSize(2);
    assertThat(shared.get("scope").get("teams")).hasSize(SeasonFiles.CODES.size());
    assertThat(shared.has("id")).isFalse();
    assertThat(shared.has("profit")).isFalse();
    assertThat(other.get("/api/strategies").body()).isEmpty();

    /* A link needs a session, a wrong token is a plain 404, and a deleted strategy takes its link with it. */
    assertThat(new Browser(mvc).get("/api/strategies/shared/" + token).status()).isEqualTo(401);
    assertThat(other.get("/api/strategies/shared/" + token.substring(1) + "A").status()).isEqualTo(404);
    assertThat(other.get("/api/strategies/shared/not-a-token").status()).isEqualTo(404);
    assertThat(a.delete("/api/strategies/" + id).status()).isEqualTo(204);
    assertThat(other.get("/api/strategies/shared/" + token).status()).isEqualTo(404);
  }

  @Test
  void aBacktestMatchesTheEngineAndSavedStrategiesArePrivate() {
    Browser a = signedIn(), other = signedIn();
    Map<String, Object> scope = Map.of("competitions", List.of("EPL"), "season", SeasonFiles.PAST, "teams", SeasonFiles.CODES);
    JsonNode run = a.post("/api/backtest", Map.of("scope", scope, "patterns", PATTERNS, "bankroll", 1000)).body();
    List<Pattern> patterns = List.of(new Pattern("p1", true, 2, "W", "any", "win", 10), new Pattern("p2", true, 2, "L", "any", "win", 10));
    int expected = Backtester.run(catalogue.current().book(), new Scope(List.of("EPL"), SeasonFiles.PAST, SeasonFiles.CODES),
        patterns).size();
    assertThat(run.get("summary").get("n").asInt()).isEqualTo(expected).isPositive();
    assertThat(run.get("bets")).hasSize(expected);
    assertThat(run.get("summary").get("equity")).hasSize(expected + 1);
    assertThat(run.get("byCompetition").size()).isEqualTo(1);

    var saved = a.post("/api/strategies", Map.of("name", "Streaks", "scope", scope, "patterns", PATTERNS, "bankroll", 1000));
    assertThat(saved.status()).isEqualTo(201);
    long id = saved.body().get("id").asLong();
    assertThat(saved.body().get("bets").asInt()).isEqualTo(expected);
    assertThat(other.get("/api/strategies").body()).isEmpty();
    assertThat(other.delete("/api/strategies/" + id).status()).isEqualTo(404);
    assertThat(a.get("/api/strategies").body()).hasSize(1);
    assertThat(a.delete("/api/strategies/" + id).status()).isEqualTo(204);

    /* Two chosen clubs meeting is one bet, from the side the scope follows; home unless said otherwise. */
    Map<String, Object> awaySide = new java.util.HashMap<>(scope) {{ put("meeting", "away"); }};
    JsonNode away = a.post("/api/backtest", Map.of("scope", awaySide, "patterns", PATTERNS, "bankroll", 1000)).body();
    assertThat(away.get("summary").get("n").asInt()).isEqualTo(Backtester.run(catalogue.current().book(),
        new Scope(List.of("EPL"), SeasonFiles.PAST, SeasonFiles.CODES, "away"), patterns).size());
    for (JsonNode b : run.get("bets")) assertThat(b.get("home").asBoolean()).isTrue();
    for (JsonNode b : away.get("bets")) assertThat(b.get("home").asBoolean()).isFalse();
    Map<String, Object> badSide = new java.util.HashMap<>(scope) {{ put("meeting", "both"); }};
    assertThat(a.post("/api/backtest", Map.of("scope", badSide, "patterns", PATTERNS, "bankroll", 1000)).status()).isEqualTo(400);

    var tooMany = a.post("/api/backtest", Map.of("scope", scope, "patterns", List.of(Map.of("id", "x", "on", true, "n", 99,
        "trigger", "W", "venue", "any", "bet", "win", "stake", 10)), "bankroll", 1000));
    assertThat(tooMany.status()).isEqualTo(400);
    var everyGame = a.post("/api/backtest", Map.of("scope", scope, "patterns", List.of(Map.of("id", "x", "on", true, "n", 0,
        "trigger", "W", "venue", "any", "bet", "lose", "stake", 10)), "bankroll", 1000));
    assertThat(everyGame.status()).isEqualTo(200);
    assertThat(everyGame.body().get("summary").get("n").asInt()).isGreaterThan(0);
    String rival = SeasonFiles.CODES.get(0);
    List<Map<String, Object>> notRival = List.of(Map.of("id", "x", "on", true, "n", 0,
        "trigger", "W", "venue", "any", "bet", "lose", "stake", 10, "exclude", List.of(rival)));
    JsonNode excluded = a.post("/api/backtest", Map.of("scope", scope, "patterns", notRival, "bankroll", 1000)).body();
    int against = 0;
    for (JsonNode b : everyGame.body().get("bets")) {
      JsonNode opp = b.get("home").asBoolean() ? b.get("fixture").get("away") : b.get("fixture").get("home");
      if (opp.get("code").asString().equals(rival)) against++;
    }
    assertThat(against).isPositive();
    assertThat(excluded.get("summary").get("n").asInt()).isEqualTo(everyGame.body().get("summary").get("n").asInt() - against);
    assertThat(excluded.get("byPattern").get(0).get("label").asString()).endsWith(", not against " + catalogue.current().book().team(rival).name());
    var savedExcluded = a.post("/api/strategies", Map.of("name", "Not them", "scope", scope, "patterns", notRival, "bankroll", 1000));
    assertThat(savedExcluded.status()).isEqualTo(201);
    assertThat(a.get("/api/strategies").body().get(0).get("patterns").get(0).get("exclude").get(0).asString()).isEqualTo(rival);
    var negative = a.post("/api/backtest", Map.of("scope", scope, "patterns", List.of(Map.of("id", "x", "on", true, "n", -1,
        "trigger", "W", "venue", "any", "bet", "lose", "stake", 10)), "bankroll", 1000));
    assertThat(negative.status()).isEqualTo(400);
  }

  @Test
  void liveStrategiesRaiseSignalsAndMarksStayWithTheirOwner() {
    Browser a = signedIn(), other = signedIn();
    JsonNode season = a.get("/api/live/season").body();
    assertThat(season.get("synthetic").asBoolean()).isFalse();
    assertThat(season.get("demoClock").asBoolean()).isFalse();
    var created = a.post("/api/live/strategies", Map.of("name", "Whole league", "competitions", List.of("EPL"),
        "teams", SeasonFiles.CODES, "patterns", PATTERNS));
    assertThat(created.status()).as(created.raw()).isEqualTo(201);
    long sid = created.body().get("id").asLong();
    /* Every club is followed, so each game is a meeting: the home side raises
       the signal unless the strategy is told to follow the away side. */
    assertThat(created.body().get("meeting").asString()).isEqualTo("home");
    assertThat(a.patch("/api/live/strategies/" + sid, Map.of("meeting", "both")).status()).isEqualTo(400);
    assertThat(a.patch("/api/live/strategies/" + sid, Map.of("meeting", "away")).body().get("meeting").asString()).isEqualTo("away");
    assertThat(a.get("/api/live/strategies").body().get(0).get("meeting").asString()).isEqualTo("away");
    assertThat(a.patch("/api/live/strategies/" + sid, Map.of("meeting", "home")).body().get("meeting").asString()).isEqualTo("home");

    /* Real data runs on the server's clock, so a client clock is ignored and
       nothing unplayed can be seen early. Northfield has won its last two, and
       its next game kicks off inside the three-hour lead. */
    String at = "2099-01-01T00:00:00Z";
    JsonNode board = a.get("/api/live/board?clock=" + at + "&lead=10800000").body();
    assertThat(Instant.parse(board.get("clock").asString())).isBefore(current.nextKickoff());
    assertThat(board.get("radar").get(String.valueOf(sid))).hasSize(SeasonFiles.CODES.size());
    JsonNode due = null;
    for (JsonNode s : board.get("signals")) {
      if (s.get("state").asString().equals("due") && s.get("team").get("code").asString().equals("northfield")) due = s;
    }
    assertThat(due).as(board.get("signals").toString()).isNotNull();
    assertThat(due.get("game").get("homeGoals").isNull()).isTrue();

    /* The form behind the info icon follows the same clock: Northfield's last
       two wins are there, and nothing from after the server's time. */
    JsonNode form = a.get("/api/live/games/" + due.get("game").get("id").asString() + "/form?clock=" + at).body();
    JsonNode side = form.get(due.get("home").asBoolean() ? "home" : "away");
    assertThat(side.size()).isBetween(2, 5);
    assertThat(side.get(0).get("result").asString()).isEqualTo("W");
    assertThat(side.get(1).get("result").asString()).isEqualTo("W");
    for (JsonNode g : form.get("home")) assertThat(Instant.parse(g.get("kickoff").asString())).isBefore(current.nextKickoff());
    assertThat(a.get("/api/live/games/L999999999/form").status()).isEqualTo(404);
    assertThat(a.post("/api/live/next-alert", Map.of("clock", at, "lead", 10_800_000)).status()).isEqualTo(200);

    String sig = java.net.URLEncoder.encode(due.get("id").asString(), java.nio.charset.StandardCharsets.UTF_8);
    assertThat(other.put("/api/live/marks/" + sig, Map.of("mark", "PLACED")).status()).isEqualTo(404);
    assertThat(a.put("/api/live/marks/" + sig, Map.of("mark", "PLACED")).status()).isEqualTo(204);
    assertThat(a.get("/api/live/board?clock=" + at).body().get("marks").get(due.get("id").asString()).asString()).isEqualTo("PLACED");
    assertThat(other.patch("/api/live/strategies/" + sid, Map.of("active", false)).status()).isEqualTo(404);
    assertThat(a.patch("/api/live/strategies/" + sid, Map.of("active", false)).body().get("active").asBoolean()).isFalse();
    assertThat(a.get("/api/live/board?clock=" + at).body().get("signals")).isEmpty();
  }

  @Test
  void liveStrategyNamesAreDistinctForEachUser() {
    Browser a = signedIn(), other = signedIn();
    Map<String, Object> body = Map.of("name", "Streaks", "competitions", List.of("EPL"), "teams", SeasonFiles.CODES,
        "patterns", PATTERNS);
    long first = a.post("/api/live/strategies", body).body().get("id").asLong();

    /* Alerts are labelled by strategy name, so a second "streaks" would be
       ambiguous. Another user may use the name. */
    var again = a.post("/api/live/strategies", new java.util.HashMap<>(body) {{ put("name", "  STREAKS "); }});
    assertThat(again.status()).isEqualTo(400);
    assertThat(again.body().get("message").asString())
        .isEqualTo("You already have a live strategy called \"STREAKS\". Pick another name so you can tell their alerts apart.");
    assertThat(other.post("/api/live/strategies", body).status()).isEqualTo(201);

    var bounces = a.post("/api/live/strategies", new java.util.HashMap<>(body) {{ put("name", "Bounces"); }});
    long second = bounces.body().get("id").asLong();
    assertThat(a.patch("/api/live/strategies/" + second, Map.of("name", "streaks")).status()).isEqualTo(400);
    assertThat(a.patch("/api/live/strategies/" + second, Map.of("name", "Bounces")).status()).isEqualTo(200);
    assertThat(a.patch("/api/live/strategies/" + first, Map.of("name", "Streaks and wins")).status()).isEqualTo(200);
    assertThat(a.patch("/api/live/strategies/" + second, Map.of("name", "Streaks")).status()).isEqualTo(200);
  }
}
