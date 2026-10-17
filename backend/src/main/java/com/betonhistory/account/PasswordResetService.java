package com.betonhistory.account;

import com.betonhistory.auth.LoginAttempts;
import com.betonhistory.config.BohProperties;
import com.betonhistory.mail.Mail;
import com.betonhistory.mail.Mailer;
import com.betonhistory.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Executor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.MessageSource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Password reset by email.
 *
 * A request answers at once, the same way for any address, and the work (is
 * there an account, make a token, send the mail) runs afterwards on another
 * thread, so the response time says nothing about whether the address has an
 * account. The link carries a random token; the database keeps only its
 * SHA-256, so the table on its own opens nothing. A token works once, for
 * boh.reset.lifetime, and a newer request voids older links. One mail per
 * address per boh.reset.interval, silently, so the form cannot flood a mailbox.
 *
 * A successful reset also clears the address's sign-in lockout and ends the
 * account's other sessions: whoever had the old password is out.
 */
@Service
public class PasswordResetService {

  private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);
  private static final int TOKEN_BYTES = 32;
  /** Base64url of TOKEN_BYTES is 43 characters; anything far longer is not ours. */
  private static final int MAX_TOKEN_LENGTH = 64;

  private final UserRepository users;
  private final PasswordResetRepository resets;
  private final LoginAttempts attempts;
  private final PasswordEncoder encoder;
  private final Mailer mailer;
  private final MessageSource messages;
  private final FindByIndexNameSessionRepository<? extends Session> sessions;
  private final BohProperties props;
  private final Clock clock;
  private final Executor executor;
  private final SecureRandom random = new SecureRandom();

  public PasswordResetService(UserRepository users, PasswordResetRepository resets, LoginAttempts attempts,
                              PasswordEncoder encoder, Mailer mailer, MessageSource messages,
                              FindByIndexNameSessionRepository<? extends Session> sessions, BohProperties props,
                              Clock clock, @Qualifier("applicationTaskExecutor") Executor executor) {
    this.users = users;
    this.resets = resets;
    this.attempts = attempts;
    this.encoder = encoder;
    this.mailer = mailer;
    this.messages = messages;
    this.sessions = sessions;
    this.props = props;
    this.clock = clock;
    this.executor = executor;
  }

  /** Validates the address and returns; the rest happens after the response, in the request's language. */
  public void request(String email, Locale locale) {
    if (!AccountService.validEmail(email)) throw ApiException.invalid(Map.of("email", "reg.email"));
    String key = AccountService.normalise(email);
    executor.execute(() -> {
      try {
        issue(key, locale);
      } catch (RuntimeException e) {
        log.error("Password reset email failed", e);
      }
    });
  }

  void issue(String email, Locale locale) {
    /* Only an account that signs in with a password can have it reset: never the demo account. */
    Optional<UserAccount> user = users.byEmail(email).filter(u -> u.passwordHash() != null && !u.demo());
    if (user.isEmpty()) return;
    UserAccount u = user.get();
    Instant now = clock.instant();
    Optional<Instant> last = resets.latestCreated(u.id());
    if (last.isPresent() && last.get().plus(props.reset().interval()).isAfter(now)) return;

    byte[] bytes = new byte[TOKEN_BYTES];
    random.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    resets.deleteUnused(u.id());
    resets.purgeExpiredBefore(now.minus(Duration.ofDays(1)));
    resets.create(u.id(), hash(token), now, now.plus(props.reset().lifetime()));

    String link = props.app().url() + "/reset?token=" + token;
    long minutes = props.reset().lifetime().toMinutes();
    mailer.send(new Mail(u.email(),
        messages.getMessage("reset.email.subject", null, locale),
        messages.getMessage("reset.email.body", new Object[] {link, minutes}, locale)));
  }

  @Transactional
  public void confirm(String token, String password) {
    String problem = PasswordPolicy.problem(password);
    if (problem != null) throw ApiException.invalid(Map.of("password", problem));
    if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) throw ApiException.badRequest("reset.invalid");
    Instant now = clock.instant();
    PasswordResetRepository.Row row = resets.byHash(hash(token.trim()))
        .filter(r -> r.usedAt() == null && r.expiresAt().isAfter(now))
        .orElseThrow(() -> ApiException.badRequest("reset.invalid"));
    UserAccount u = users.byId(row.userId()).filter(a -> !a.demo()).orElseThrow(() -> ApiException.badRequest("reset.invalid"));

    users.updatePassword(u.id(), encoder.encode(password));
    resets.markUsed(row.id(), now);
    resets.deleteUnused(u.id());
    attempts.clear(AccountService.normalise(u.email()));
    sessions.findByPrincipalName(new SessionUser(u.id(), u.email()).getName()).keySet().forEach(sessions::deleteById);
  }

  static String hash(String token) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
