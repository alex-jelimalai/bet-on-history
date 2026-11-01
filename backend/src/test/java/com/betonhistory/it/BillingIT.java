package com.betonhistory.it;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.betonhistory.billing.BillingProvider;
import com.betonhistory.billing.lemonsqueezy.LemonSqueezyBilling;
import com.betonhistory.billing.lemonsqueezy.LemonSqueezyProperties;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.data.load.MatchFile;
import com.betonhistory.data.load.SeasonLoader;
import java.nio.file.Files;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.util.HexFormat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Plans end to end: the free plan's limits on every mode, and Lemon Squeezy
 * webhooks moving an account between plans. The provider's API is answered
 * in memory and webhooks are signed here with a made-up secret; nothing
 * reaches the network. Runs on its own database because it loads a second
 * league, which the other suites do not expect.
 */
@SpringBootTest(properties = {
    "boh.demo.enabled=true",
    "boh.billing.provider=lemonsqueezy",
    "boh.billing.free-competitions=EPL",
    "boh.billing.return-url=https://app.example.test/plans?checkout=done",
    "boh.billing.lemonsqueezy.api-url=https://api.example.test/v1/",
    "boh.billing.lemonsqueezy.api-key=test-key",
    "boh.billing.lemonsqueezy.webhook-secret=" + BillingIT.SECRET,
    "boh.billing.lemonsqueezy.store-id=11",
    "boh.billing.lemonsqueezy.variant-monthly=101",
    "boh.billing.lemonsqueezy.variant-yearly=102"})
@AutoConfigureMockMvc
@Testcontainers
@Import({TestLoader.class, BillingIT.FakeLemonSqueezy.class})
class BillingIT {

  static final String SECRET = "test-signing-secret";

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  /** The real provider class, with its API calls answered from `ANSWERS` and recorded in `POSTED`. */
  @TestConfiguration(proxyBeanMethods = false)
  static class FakeLemonSqueezy {
    static final Map<String, String> ANSWERS = new ConcurrentHashMap<>();
    static final Map<String, String> POSTED = new ConcurrentHashMap<>();

    @Bean
    @Primary
    BillingProvider fakeLemonSqueezy(LemonSqueezyProperties props, JsonMapper json) {
      return new LemonSqueezyBilling(props, new LemonSqueezyBilling.Api() {
        @Override
        public JsonNode get(String path) { return ANSWERS.containsKey(path) ? json.readTree(ANSWERS.get(path)) : null; }

        @Override
        public JsonNode post(String path, String body) {
          POSTED.put(path, body);
          return ANSWERS.containsKey(path) ? json.readTree(ANSWERS.get(path)) : null;
        }
      }, json);
    }
  }

  private static final String PASSWORD = "blue harbour lantern 7";
  private static final List<Map<String, Object>> PATTERNS = List.of(
      Map.of("id", "p1", "on", true, "n", 2, "trigger", "W", "venue", "any", "bet", "win", "stake", 10));
  private static final String LIGA_CLUB = MatchFile.teamCode("Northfield" + SeasonFiles.LIGA.suffix());
  private static final AtomicInteger IDS = new AtomicInteger(5000);

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CatalogueService catalogue;
  @Autowired SeasonLoader loader;

  private static boolean loaded;

  @BeforeEach
  void loadSeasons() throws Exception {
    if (!loaded) {
      var dir = Files.createTempDirectory("seasons");
      SeasonFiles.load(loader, dir, Instant.now());
      SeasonFiles.load(loader, dir, Instant.now(), SeasonFiles.LIGA);
      catalogue.checkForChanges();
      loaded = true;
    }
  }

  private record Account(Browser browser, long id) {}

  private Account signedIn() {
    Browser b = new Browser(mvc).csrf();
    var r = b.post("/api/auth/register", Map.of("name", "Test Punter", "email", "t-" + UUID.randomUUID() + "@example.com",
        "password", PASSWORD, "adult", true, "terms", true, "favCompetition", "EPL", "favTeam", "northfield"));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    return new Account(b.csrf(), r.body().get("id").asLong());
  }

  private static Map<String, Object> scope(String competition, String team) {
    return Map.of("competitions", List.of(competition), "season", SeasonFiles.PAST, "teams", List.of(team));
  }

  private static String subscription(String event, Long userId, String id, String status, Instant updated, Instant ends,
                                     boolean testMode) {
    String custom = userId == null ? "" : ",\"custom_data\":{\"user_id\":\"" + userId + "\"}";
    return """
        {"meta":{"event_name":"%s"%s},"data":{"type":"subscriptions","id":"%s","attributes":{
          "store_id":11,"customer_id":7001,"variant_id":101,"status":"%s","user_email":"buyer@example.com",
          "renews_at":"%s","ends_at":%s,"test_mode":%s,"updated_at":"%s",
          "urls":{"customer_portal":"https://shop.example.test/billing/%s"}}}}"""
        .formatted(event, custom, id, status, updated.plus(Duration.ofDays(30)), ends == null ? "null" : "\"" + ends + "\"",
            testMode, updated, id);
  }

  private static String sign(String body) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(SECRET.getBytes(UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(body.getBytes(UTF_8)));
  }

  /** Posts as Lemon Squeezy does: no session, no CSRF token, the signature in X-Signature. */
  private int webhook(String body, String signature) throws Exception {
    var req = post("/api/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(body);
    if (signature != null) req.header("X-Signature", signature);
    return mvc.perform(req).andReturn().getResponse().getStatus();
  }

  private int webhook(String body) throws Exception { return webhook(body, sign(body)); }

  private static String newId() { return String.valueOf(IDS.incrementAndGet()); }

  private static JsonNode plan(Account a) { return a.browser().get("/api/auth/me").body().get("user").get("plan"); }

  private static void assertPlanRequired(Browser.Response r) {
    assertThat(r.status()).as(r.raw()).isEqualTo(403);
    assertThat(r.body().get("planRequired").asBoolean()).isTrue();
    assertThat(r.body().get("message").asString()).contains("La Liga");
  }

  @Test
  void theFreePlanCoversOnlyThePremierLeagueInEveryMode() {
    Account a = signedIn();
    Browser b = a.browser();
    JsonNode plan = plan(a);
    assertThat(plan.get("id").asString()).isEqualTo("FREE");
    assertThat(plan.get("competitions")).extracting(JsonNode::asString).containsExactly("EPL");

    assertThat(b.post("/api/scope/fixtures", scope("EPL", "northfield")).status()).isEqualTo(200);
    assertPlanRequired(b.post("/api/scope/fixtures", scope("LIGA", LIGA_CLUB)));
    assertPlanRequired(b.post("/api/backtest/preview", Map.of("scope", scope("LIGA", LIGA_CLUB), "patterns", PATTERNS)));
    assertPlanRequired(b.post("/api/backtest", Map.of("scope", scope("LIGA", LIGA_CLUB), "patterns", PATTERNS, "bankroll", 1000)));
    assertPlanRequired(b.post("/api/strategies", Map.of("name", "Spain", "scope", scope("LIGA", LIGA_CLUB),
        "patterns", PATTERNS, "bankroll", 1000)));
    assertPlanRequired(b.post("/api/live/strategies", Map.of("name", "Spain", "competitions", List.of("LIGA"),
        "teams", List.of(LIGA_CLUB), "patterns", PATTERNS)));
    /* Mixing in a covered competition does not help. */
    assertPlanRequired(b.post("/api/scope/fixtures", Map.of("competitions", List.of("EPL", "LIGA"),
        "season", SeasonFiles.PAST, "teams", List.of("northfield", LIGA_CLUB))));

    long ligaFixture = jdbc.sql("""
        SELECT f.id FROM fixture f JOIN competition c ON c.id = f.competition_id
        WHERE c.code = 'LIGA' AND f.home_goals IS NOT NULL ORDER BY f.id LIMIT 1""").query(Long.class).single();
    assertPlanRequired(b.get("/api/fixtures/" + ligaFixture + "/preview"));
    assertPlanRequired(b.post("/api/fixtures/" + ligaFixture + "/reveal", Map.of()));
  }

  @Test
  void aSignedWebhookUpgradesAndALaterOneLocksWithoutDeleting() throws Exception {
    Account a = signedIn();
    Browser b = a.browser();
    String sub = newId();
    Instant t0 = Instant.now().minusSeconds(600);

    assertThat(webhook(subscription("subscription_created", a.id(), sub, "active", t0, null, false))).isEqualTo(200);
    assertThat(plan(a).get("id").asString()).isEqualTo("MONTHLY");
    assertThat(plan(a).get("competitions").isNull()).isTrue();

    assertThat(b.post("/api/scope/fixtures", scope("LIGA", LIGA_CLUB)).status()).isEqualTo(200);
    var saved = b.post("/api/strategies", Map.of("name", "Spain", "scope", scope("LIGA", LIGA_CLUB), "patterns", PATTERNS,
        "bankroll", 1000));
    assertThat(saved.status()).as(saved.raw()).isEqualTo(201);
    assertThat(saved.body().get("locked").asBoolean()).isFalse();
    var live = b.post("/api/live/strategies", Map.of("name", "Spain live", "competitions", List.of("LIGA"),
        "teams", List.of(LIGA_CLUB), "patterns", PATTERNS));
    assertThat(live.status()).as(live.raw()).isEqualTo(201);
    String liveId = live.body().get("id").asString();
    assertThat(b.get("/api/live/board").body().get("radar").has(liveId)).isTrue();

    /* Delivered out of order: the older update arrives after the newer one and changes nothing. */
    assertThat(webhook(subscription("subscription_expired", a.id(), sub, "expired", t0.plusSeconds(120), t0.plusSeconds(120), false)))
        .isEqualTo(200);
    assertThat(webhook(subscription("subscription_updated", a.id(), sub, "active", t0.plusSeconds(60), null, false))).isEqualTo(200);
    assertThat(plan(a).get("id").asString()).isEqualTo("FREE");
    assertThat(jdbc.sql("SELECT outcome FROM billing_event WHERE provider_subscription_id = :s ORDER BY id")
        .param("s", sub).query(String.class).list()).containsExactly("APPLIED", "APPLIED", "STALE");

    JsonNode strategies = b.get("/api/strategies").body();
    assertThat(strategies).hasSize(1);
    assertThat(strategies.get(0).get("locked").asBoolean()).isTrue();
    JsonNode lives = b.get("/api/live/strategies").body();
    assertThat(lives.get(0).get("locked").asBoolean()).isTrue();
    assertThat(b.get("/api/live/board").body().get("radar").has(liveId)).isFalse();
    assertPlanRequired(b.post("/api/scope/fixtures", scope("LIGA", LIGA_CLUB)));

    /* A locked live strategy can still be renamed or paused, but not pointed at another uncovered competition. */
    assertThat(b.patch("/api/live/strategies/" + liveId, Map.of("active", false)).status()).isEqualTo(200);
    assertPlanRequired(b.patch("/api/live/strategies/" + liveId, Map.of("competitions", List.of("LIGA"))));
  }

  @Test
  void unsignedTestModeAndForeignEventsChangeNothing() throws Exception {
    Account a = signedIn();
    Account other = signedIn();
    long events = jdbc.sql("SELECT count(*) FROM billing_event").query(Long.class).single();
    String body = subscription("subscription_created", a.id(), newId(), "active", Instant.now(), null, false);

    assertThat(webhook(body, null)).isEqualTo(401);
    assertThat(webhook(body, "0".repeat(64))).isEqualTo(401);
    assertThat(webhook(body.replace("\"active\"", "\"on_trial\""), sign(body))).isEqualTo(401);
    /* Refusals are not written to the audit table, so junk cannot fill it. */
    assertThat(jdbc.sql("SELECT count(*) FROM billing_event").query(Long.class).single()).isEqualTo(events);

    /* A test-mode purchase never unlocks a plan unless boh.billing.accept-test-mode is on. */
    assertThat(webhook(subscription("subscription_created", a.id(), newId(), "active", Instant.now(), null, true))).isEqualTo(200);
    assertThat(plan(a).get("id").asString()).isEqualTo("FREE");

    /* Once stored, a subscription stays with its account whatever a later event names. */
    String sub = newId();
    Instant t0 = Instant.now().minusSeconds(60);
    assertThat(webhook(subscription("subscription_created", a.id(), sub, "active", t0, null, false))).isEqualTo(200);
    assertThat(webhook(subscription("subscription_updated", other.id(), sub, "active", t0.plusSeconds(1), null, false))).isEqualTo(200);
    assertThat(plan(a).get("id").asString()).isEqualTo("MONTHLY");
    assertThat(plan(other).get("id").asString()).isEqualTo("FREE");

    /* No custom data and no stored row: nobody to give it to. */
    String orphan = newId();
    assertThat(webhook(subscription("subscription_created", null, orphan, "active", t0, null, false))).isEqualTo(200);
    assertThat(jdbc.sql("SELECT count(*) FROM subscription WHERE provider_subscription_id = :s").param("s", orphan)
        .query(Long.class).single()).isZero();
  }

  @Test
  void checkoutPortalAndSync() throws Exception {
    Account a = signedIn();
    Browser b = a.browser();
    FakeLemonSqueezy.ANSWERS.put("checkouts",
        "{\"data\":{\"type\":\"checkouts\",\"id\":\"c1\",\"attributes\":{\"url\":\"https://shop.example.test/checkout/c1\"}}}");

    assertThat(b.post("/api/billing/checkout", Map.of("plan", "FREE")).status()).isEqualTo(400);
    assertThat(b.post("/api/billing/checkout", Map.of("plan", "LIFETIME")).status()).isEqualTo(400);
    var checkout = b.post("/api/billing/checkout", Map.of("plan", "YEARLY"));
    assertThat(checkout.status()).as(checkout.raw()).isEqualTo(200);
    assertThat(checkout.body().get("url").asString()).isEqualTo("https://shop.example.test/checkout/c1");
    JsonNode sent = JsonMapper.builder().build().readTree(FakeLemonSqueezy.POSTED.get("checkouts")).path("data");
    assertThat(sent.path("attributes").path("checkout_data").path("custom").path("user_id").asString()).isEqualTo(String.valueOf(a.id()));
    assertThat(sent.path("relationships").path("variant").path("data").path("id").asString()).isEqualTo("102");
    assertThat(sent.path("attributes").path("product_options").path("redirect_url").asString())
        .isEqualTo("https://app.example.test/plans?checkout=done");

    assertThat(b.post("/api/billing/portal", null).status()).isEqualTo(404);

    String sub = newId();
    Instant t0 = Instant.now().minusSeconds(600);
    webhook(subscription("subscription_created", a.id(), sub, "active", t0, null, false));
    /* One paid plan at a time. */
    assertThat(b.post("/api/billing/checkout", Map.of("plan", "MONTHLY")).status()).isEqualTo(409);

    /* The webhook announcing the cancellation was lost; returning to the plans page catches up. */
    Instant ends = Instant.now().plus(Duration.ofDays(10));
    FakeLemonSqueezy.ANSWERS.put("subscriptions/" + sub, subscription("x", null, sub, "cancelled", t0.plusSeconds(60), ends, false));
    JsonNode synced = b.post("/api/billing/sync", null).body();
    assertThat(synced.get("id").asString()).isEqualTo("MONTHLY");
    assertThat(synced.get("status").asString()).isEqualTo("cancelled");
    assertThat(synced.get("endsAt").asString()).isNotBlank();

    var portal = b.post("/api/billing/portal", null);
    assertThat(portal.status()).as(portal.raw()).isEqualTo(200);
    assertThat(portal.body().get("url").asString()).isEqualTo("https://shop.example.test/billing/" + sub);
  }

  @Test
  void theDemoAccountCannotBuy() {
    Browser demo = new Browser(mvc).csrf();
    assertThat(demo.post("/api/auth/demo", null).status()).isEqualTo(200);
    demo.csrf();
    assertThat(demo.post("/api/billing/checkout", Map.of("plan", "MONTHLY")).status()).isEqualTo(403);
  }

  @Test
  void plansArePriced() {
    JsonNode plans = signedIn().browser().get("/api/billing/plans").body();
    assertThat(plans.get("available").asBoolean()).isTrue();
    assertThat(plans.get("currency").asString()).isEqualTo("USD");
    assertThat(plans.get("freeCompetitions")).extracting(JsonNode::asString).containsExactly("EPL");
    assertThat(plans.get("plans")).extracting(p -> p.get("id").asString() + " " + p.get("price").asInt())
        .containsExactly("MONTHLY 10", "YEARLY 70");
  }
}
