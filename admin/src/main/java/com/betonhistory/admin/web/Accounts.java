package com.betonhistory.admin.web;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The accounts, for the admin pages: who registered when, when they last signed in, and what plan they hold. */
@Repository
public class Accounts {

  /** plan and planStatus come from the account's most recently updated subscription, or are null. */
  public record Row(long id, String name, String email, boolean admin, boolean demo, Instant createdAt,
      Instant lastLoginAt, String plan, String planStatus) {}

  private final JdbcClient jdbc;

  public Accounts(JdbcClient jdbc) { this.jdbc = jdbc; }

  /** Most recently signed in first; accounts that never signed in last, newest first. */
  public List<Row> all() {
    return jdbc.sql("""
            SELECT u.id, u.name, u.email, u.admin, u.demo, u.created_at, u.last_login_at, s.plan, s.status
            FROM app_user u
            LEFT JOIN LATERAL (
              SELECT plan, status FROM subscription WHERE user_id = u.id ORDER BY updated_at DESC LIMIT 1
            ) s ON true
            ORDER BY u.last_login_at DESC NULLS LAST, u.created_at DESC""")
        .query((rs, i) -> new Row(rs.getLong("id"), rs.getString("name"), rs.getString("email"), rs.getBoolean("admin"),
            rs.getBoolean("demo"), instant(rs.getTimestamp("created_at")), instant(rs.getTimestamp("last_login_at")),
            rs.getString("plan"), rs.getString("status")))
        .list();
  }

  private static Instant instant(Timestamp t) { return t == null ? null : t.toInstant(); }
}
