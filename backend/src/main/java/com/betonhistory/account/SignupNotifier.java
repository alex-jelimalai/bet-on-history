package com.betonhistory.account;

import com.betonhistory.config.BohProperties;
import com.betonhistory.mail.Mail;
import com.betonhistory.mail.Mailer;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.Executor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Tells the address in boh.mail.signups-to about each new account. The mail goes
 * only once the registration has committed, and from another thread, so a
 * slow or failing mailer never costs anyone their sign-up. The text is
 * English only: it is for whoever runs the site, like the admin pages.
 */
@Component
public class SignupNotifier {

  private static final Logger log = LoggerFactory.getLogger(SignupNotifier.class);
  private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm 'UTC'").withZone(ZoneOffset.UTC);

  private final Mailer mailer;
  private final String notify;
  private final Executor executor;

  public SignupNotifier(Mailer mailer, BohProperties props, @Qualifier("applicationTaskExecutor") Executor executor) {
    this.mailer = mailer;
    String to = props.mail().signupsTo();
    this.notify = to == null || to.isBlank() ? null : to.trim();
    this.executor = executor;
  }

  /** @param ref the sign-up channel tag the registration carried, or null */
  public void registered(UserAccount u, String ref, Instant at) {
    if (notify == null) return;
    Mail mail = new Mail(notify, "New PastPitch sign-up: " + u.name(), text(u, ref, at));
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
        @Override
        public void afterCommit() { later(mail); }
      });
    } else {
      later(mail);
    }
  }

  private void later(Mail mail) {
    executor.execute(() -> {
      try {
        mailer.send(mail);
      } catch (RuntimeException e) {
        log.error("Sign-up notification failed", e);
      }
    });
  }

  static String text(UserAccount u, String ref, Instant at) {
    StringBuilder s = new StringBuilder()
        .append("A new account was registered on PastPitch.\n\n")
        .append("Name: ").append(u.name()).append('\n')
        .append("Email: ").append(u.email()).append('\n')
        .append("When: ").append(WHEN.format(at)).append('\n');
    if (u.favCompetition() != null) {
      s.append("Favourite: ").append(u.favCompetition());
      if (u.favTeam() != null) s.append(", ").append(u.favTeam());
      s.append('\n');
    }
    if (ref != null) s.append("Came from: ").append(ref).append('\n');
    return s.toString();
  }
}
