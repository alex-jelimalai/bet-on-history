package com.betonhistory.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.betonhistory.mail.Mail;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** The owner hears of each registration. Same context as PasswordResetIT, so keep the two headers identical. */
@SpringBootTest(properties = {"boh.demo.enabled=true", "boh.app.url=https://example.test", "boh.mail.signups-to=owner@example.test"})
@AutoConfigureMockMvc
@Import({PostgresContainer.class, TestMail.class})
class SignupNotificationIT {

  @Autowired MockMvc mvc;
  @Autowired TestMail.Outbox outbox;

  private Mail awaitNoticeAbout(String email) throws InterruptedException {
    Instant until = Instant.now().plus(Duration.ofSeconds(5));
    while (Instant.now().isBefore(until)) {
      var found = outbox.to("owner@example.test").stream().filter(m -> m.text().contains(email)).findFirst();
      if (found.isPresent()) return found.get();
      Thread.sleep(20);
    }
    throw new AssertionError("no sign-up notice about " + email + " within 5 seconds");
  }

  @Test
  void aRegistrationMailsTheOwnerAfterTheResponse() throws InterruptedException {
    String email = "n-" + UUID.randomUUID() + "@example.com";
    var r = new Browser(mvc).csrf().post("/api/auth/register", Map.of("name", "Notice Punter", "email", email,
        "password", "blue harbour lantern 7", "adult", true, "terms", true, "ref", "HN"));
    assertThat(r.status()).as(r.raw()).isEqualTo(201);

    Mail mail = awaitNoticeAbout(email);
    assertThat(mail.subject()).isEqualTo("New PastPitch sign-up: Notice Punter");
    assertThat(mail.text()).contains("Name: Notice Punter").contains("Email: " + email).contains("Came from: hn")
        .containsPattern("When: \\d{2}/\\d{2}/\\d{4} \\d{2}:\\d{2} UTC");
    /* Nothing goes to the person who registered. */
    assertThat(outbox.to(email)).isEmpty();
  }

  @Test
  void aRefusedRegistrationMailsNobody() throws InterruptedException {
    int before = outbox.to("owner@example.test").size();
    var r = new Browser(mvc).csrf().post("/api/auth/register", Map.of("name", "X", "email", "nope",
        "password", "short", "adult", false, "terms", false));
    assertThat(r.status()).isEqualTo(400);
    Thread.sleep(200);
    assertThat(outbox.to("owner@example.test")).hasSize(before);
  }
}
