package com.betonhistory.account;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class PasswordResetRepository {

  /** A stored reset: the token's hash, never the token. */
  public record Row(long id, long userId, Instant expiresAt, Instant usedAt) {}

  private final JdbcClient jdbc;

  public PasswordResetRepository(JdbcClient jdbc) { this.jdbc = jdbc; }

  public void create(long userId, String tokenHash, Instant now, Instant expiresAt) {
    jdbc.sql("INSERT INTO password_reset (user_id, token_hash, created_at, expires_at) VALUES (:u, :h, :c, :e)")
        .param("u", userId).param("h", tokenHash).param("c", Timestamp.from(now)).param("e", Timestamp.from(expiresAt))
        .update();
  }

  public Optional<Row> byHash(String tokenHash) {
    return jdbc.sql("SELECT id, user_id, expires_at, used_at FROM password_reset WHERE token_hash = :h")
        .param("h", tokenHash)
        .query((rs, i) -> new Row(rs.getLong("id"), rs.getLong("user_id"), rs.getTimestamp("expires_at").toInstant(),
            rs.getTimestamp("used_at") == null ? null : rs.getTimestamp("used_at").toInstant()))
        .optional();
  }

  /** When this account last asked for a link, if it still has one on record. */
  public Optional<Instant> latestCreated(long userId) {
    return jdbc.sql("SELECT max(created_at) FROM password_reset WHERE user_id = :u").param("u", userId)
        .query(Timestamp.class).optional().map(Timestamp::toInstant);
  }

  public void markUsed(long id, Instant now) {
    jdbc.sql("UPDATE password_reset SET used_at = :n WHERE id = :id").param("n", Timestamp.from(now)).param("id", id).update();
  }

  /** Every link this account has not used: a new link, or a successful reset, voids the older ones. */
  public void deleteUnused(long userId) {
    jdbc.sql("DELETE FROM password_reset WHERE user_id = :u AND used_at IS NULL").param("u", userId).update();
  }

  /** Housekeeping: rows past their expiry by a day serve no purpose, used or not. */
  public void purgeExpiredBefore(Instant cutoff) {
    jdbc.sql("DELETE FROM password_reset WHERE expires_at < :c").param("c", Timestamp.from(cutoff)).update();
  }
}
