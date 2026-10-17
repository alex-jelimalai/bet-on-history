package com.betonhistory.it;

import com.betonhistory.mail.Mail;
import com.betonhistory.mail.Mailer;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Keeps every mail the app sends instead of delivering it. Reset mail is sent after the response, so tests wait for it. */
@TestConfiguration(proxyBeanMethods = false)
class TestMail {

  static class Outbox implements Mailer {
    final List<Mail> sent = new CopyOnWriteArrayList<>();

    @Override
    public void send(Mail mail) { sent.add(mail); }

    List<Mail> to(String email) { return sent.stream().filter(m -> m.to().equalsIgnoreCase(email)).toList(); }

    /** The nth mail to this address, waiting up to five seconds for it to arrive. */
    Mail await(String email, int n) throws InterruptedException {
      Instant until = Instant.now().plus(Duration.ofSeconds(5));
      while (Instant.now().isBefore(until)) {
        List<Mail> mails = to(email);
        if (mails.size() >= n) return mails.get(n - 1);
        Thread.sleep(20);
      }
      throw new AssertionError("no mail " + n + " to " + email + " within 5 seconds; sent: " + sent.size());
    }

    static Optional<String> token(Mail mail) {
      int at = mail.text().indexOf("/reset?token=");
      if (at < 0) return Optional.empty();
      String rest = mail.text().substring(at + "/reset?token=".length());
      int end = rest.indexOf('\n');
      return Optional.of(end < 0 ? rest : rest.substring(0, end)).map(String::trim);
    }
  }

  @Bean
  @Primary
  Outbox outbox() { return new Outbox(); }
}
