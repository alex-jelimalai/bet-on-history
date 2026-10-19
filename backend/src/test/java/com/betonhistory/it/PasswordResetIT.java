package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.mail.Mail;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** Password reset against a real PostgreSQL, with the mail kept in memory. */
@SpringBootTest(properties = {"boh.demo.enabled=true", "boh.app.url=https://example.test", "boh.mail.signups-to=owner@example.test"})
@AutoConfigureMockMvc
@Import({PostgresContainer.class, TestMail.class})
class PasswordResetIT {

  private static final String OLD = "blue harbour lantern 7";
  private static final String NEW = "green meadow compass 9";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired TestMail.Outbox outbox;

  /** A fresh account on its own browser, signed in. */
  private record Account(String email, Browser browser) {}

  private Account register() {
    String email = "r-" + UUID.randomUUID() + "@example.com";
    Browser b = new Browser(mvc).csrf();
    var r = b.post("/api/auth/register", Map.of("name", "Reset Punter", "email", email, "password", OLD,
        "adult", true, "terms", true));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);
    return new Account(email, b.csrf());
  }

  private String requestLink(String email, int n) throws InterruptedException {
    var r = new Browser(mvc).csrf().post("/api/auth/reset", Map.of("email", email));
    assertThat(r.status()).isEqualTo(202);
    Mail mail = outbox.await(email, n);
    assertThat(mail.subject()).isEqualTo("Reset your PastPitch password");
    assertThat(mail.text()).contains("https://example.test/reset?token=").contains("60 minutes");
    return TestMail.Outbox.token(mail).orElseThrow();
  }

  private static int login(MockMvc mvc, String email, String password) {
    return new Browser(mvc).csrf().post("/api/auth/login", Map.of("email", email, "password", password, "remember", false)).status();
  }

  @Test
  void theLinkSetsANewPasswordAndWorksOnce() throws InterruptedException {
    Account a = register();
    String token = requestLink(a.email(), 1);
    assertThat(token).hasSize(43);
    /* Only the hash is stored. */
    assertThat(jdbc.sql("SELECT count(*) FROM password_reset WHERE token_hash = :t").param("t", token).query(Long.class).single()).isZero();

    Browser b = new Browser(mvc).csrf();
    assertThat(b.post("/api/auth/reset/confirm", Map.of("token", token, "password", NEW)).status()).isEqualTo(204);
    assertThat(login(mvc, a.email(), OLD)).isEqualTo(401);
    assertThat(login(mvc, a.email(), NEW)).isEqualTo(200);

    var again = b.post("/api/auth/reset/confirm", Map.of("token", token, "password", "another fine password 3"));
    assertThat(again.status()).isEqualTo(400);
    assertThat(again.body().get("message").asString()).isEqualTo("This reset link is no longer valid. Ask for a new one from the sign-in page.");
    assertThat(login(mvc, a.email(), NEW)).isEqualTo(200);
  }

  @Test
  void anExpiredLinkIsRefused() throws InterruptedException {
    Account a = register();
    String token = requestLink(a.email(), 1);
    jdbc.sql("UPDATE password_reset SET expires_at = :e WHERE user_id = (SELECT id FROM app_user WHERE email = :m)")
        .param("e", Timestamp.from(Instant.now().minusSeconds(1))).param("m", a.email()).update();
    var r = new Browser(mvc).csrf().post("/api/auth/reset/confirm", Map.of("token", token, "password", NEW));
    assertThat(r.status()).isEqualTo(400);
    assertThat(login(mvc, a.email(), OLD)).isEqualTo(200);
  }

  @Test
  void aNewerRequestVoidsTheOlderLinkAndTheIntervalLimitsMail() throws InterruptedException {
    Account a = register();
    String first = requestLink(a.email(), 1);
    /* Within the five-minute interval a second request sends nothing. */
    assertThat(new Browser(mvc).csrf().post("/api/auth/reset", Map.of("email", a.email())).status()).isEqualTo(202);
    Account other = register();
    requestLink(other.email(), 1);
    assertThat(outbox.to(a.email())).hasSize(1);

    /* Once the interval has passed, a new link voids the first. */
    jdbc.sql("UPDATE password_reset SET created_at = created_at - interval '10 minutes'").update();
    String second = requestLink(a.email(), 2);
    assertThat(second).isNotEqualTo(first);
    assertThat(new Browser(mvc).csrf().post("/api/auth/reset/confirm", Map.of("token", first, "password", NEW)).status()).isEqualTo(400);
    assertThat(new Browser(mvc).csrf().post("/api/auth/reset/confirm", Map.of("token", second, "password", NEW)).status()).isEqualTo(204);
  }

  @Test
  void unknownAndDemoAddressesGetTheSameAnswerAndNoMail() throws InterruptedException {
    Browser b = new Browser(mvc).csrf();
    var unknown = b.post("/api/auth/reset", Map.of("email", "nobody-" + UUID.randomUUID() + "@example.com"));
    var demo = b.post("/api/auth/reset", Map.of("email", "demo@example.com"));
    assertThat(unknown.status()).isEqualTo(202).isEqualTo(demo.status());
    assertThat(unknown.body().get("message").asString()).startsWith("If an account exists for nobody-");
    /* A real account's mail arriving after them shows theirs was never queued behind it. */
    Account a = register();
    requestLink(a.email(), 1);
    assertThat(outbox.sent).noneMatch(m -> m.to().startsWith("nobody-") || m.to().equals("demo@example.com"));
  }

  @Test
  void aWeakPasswordIsRejectedBeforeTheTokenIsLookedAt() {
    var r = new Browser(mvc).csrf().post("/api/auth/reset/confirm", Map.of("token", "whatever", "password", "short"));
    assertThat(r.status()).isEqualTo(400);
    assertThat(r.body().get("fieldErrors").get("password").asString()).isEqualTo("Use at least 12 characters.");
  }

  @Test
  void aResetEndsOtherSessionsAndClearsTheLockout() throws InterruptedException {
    Account a = register();
    assertThat(a.browser().get("/api/auth/me").body().get("user").get("email").asString()).isEqualTo(a.email());
    for (int i = 0; i < 5; i++) login(mvc, a.email(), "wrong password here");
    assertThat(login(mvc, a.email(), OLD)).as("locked out").isEqualTo(429);

    String token = requestLink(a.email(), 1);
    assertThat(new Browser(mvc).csrf().post("/api/auth/reset/confirm", Map.of("token", token, "password", NEW)).status()).isEqualTo(204);

    assertThat(a.browser().get("/api/auth/me").body().get("user").isNull()).as("old session ended").isTrue();
    assertThat(login(mvc, a.email(), NEW)).as("lockout cleared").isEqualTo(200);
  }
}
