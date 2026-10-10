package com.betonhistory.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Failed sign-ins per email, held in the database so a lockout survives a
 * restart and applies across instances. Keyed by email whether or not an
 * account exists. One lockout covers both sign-ins, the web app's and the
 * admin app's, since both check the same accounts.
 *
 * Not a component: each app declares it as a bean.
 */
public class LoginAttempts {

  private final JdbcClient jdbc;

  public LoginAttempts(JdbcClient jdbc) { this.jdbc = jdbc; }

  public Optional<Instant> lockedUntil(String key, Instant now) {
    return jdbc.sql("SELECT locked_until FROM login_attempt WHERE email_key = :k AND locked_until > :now")
        .param("k", key).param("now", java.sql.Timestamp.from(now))
        .query((rs, i) -> rs.getTimestamp("locked_until").toInstant()).optional();
  }

  /** Records a failure. Returns the lock expiry if this failure tipped the email into a lockout. */
  public Optional<Instant> fail(String key, Instant now, int maxFailures, Duration lockout) {
    int failures = jdbc.sql("""
            INSERT INTO login_attempt (email_key, failures, updated_at) VALUES (:k, 1, :now)
            ON CONFLICT (email_key) DO UPDATE SET failures = login_attempt.failures + 1, updated_at = :now
            RETURNING failures""")
        .param("k", key).param("now", java.sql.Timestamp.from(now)).query(Integer.class).single();
    if (failures < maxFailures) return Optional.empty();
    Instant until = now.plus(lockout);
    jdbc.sql("UPDATE login_attempt SET failures = 0, locked_until = :until WHERE email_key = :k")
        .param("k", key).param("until", java.sql.Timestamp.from(until)).update();
    return Optional.of(until);
  }

  public void clear(String key) {
    jdbc.sql("DELETE FROM login_attempt WHERE email_key = :k").param("k", key).update();
  }
}
