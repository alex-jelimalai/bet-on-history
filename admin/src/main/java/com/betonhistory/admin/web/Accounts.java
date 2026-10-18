package com.betonhistory.admin.web;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The accounts, for the admin pages: who registered when, when they last signed in, and what plan they hold. */
@Repository
public class Accounts {

  /**
   * plan and planStatus come from the account's most recently updated subscription, or are null.
   * signupRef is the channel tag the sign-up link carried, or null.
   */
  public record Row(long id, String name, String email, boolean admin, boolean demo, Instant createdAt,
      Instant lastLoginAt, String plan, String planStatus, String signupRef) {}

  /** Sign-ups from one channel: the last 7 days, the last 30 days and all time. */
  public record Source(String ref, long last7, long last30, long total) {}

  private final JdbcClient jdbc;

  public Accounts(JdbcClient jdbc) { this.jdbc = jdbc; }

  /** Most recently signed in first; accounts that never signed in last, newest first. */
  public List<Row> all() {
    return jdbc.sql("""
            SELECT u.id, u.name, u.email, u.admin, u.demo, u.created_at, u.last_login_at, s.plan, s.status, u.signup_ref
            FROM app_user u
            LEFT JOIN LATERAL (
              SELECT plan, status FROM subscription WHERE user_id = u.id ORDER BY updated_at DESC LIMIT 1
            ) s ON true
            ORDER BY u.last_login_at DESC NULLS LAST, u.created_at DESC""")
        .query((rs, i) -> new Row(rs.getLong("id"), rs.getString("name"), rs.getString("email"), rs.getBoolean("admin"),
            rs.getBoolean("demo"), instant(rs.getTimestamp("created_at")), instant(rs.getTimestamp("last_login_at")),
            rs.getString("plan"), rs.getString("status"), rs.getString("signup_ref")))
        .list();
  }

  /**
   * Sign-ups per channel tag, busiest over the last 30 days first. Accounts whose link carried no tag
   * count under null, so the table always adds up to every registration; the demo account is left out.
   */
  public List<Source> bySource(Instant now) {
    Timestamp d7 = Timestamp.from(now.minus(7, ChronoUnit.DAYS)), d30 = Timestamp.from(now.minus(30, ChronoUnit.DAYS));
    return jdbc.sql("""
            SELECT signup_ref,
                   count(*) FILTER (WHERE created_at >= :d7)  AS last7,
                   count(*) FILTER (WHERE created_at >= :d30) AS last30,
                   count(*)                                   AS total
            FROM app_user
            WHERE NOT demo
            GROUP BY signup_ref
            ORDER BY last30 DESC, total DESC, signup_ref NULLS LAST""")
        .param("d7", d7).param("d30", d30)
        .query((rs, i) -> new Source(rs.getString("signup_ref"), rs.getLong("last7"), rs.getLong("last30"), rs.getLong("total")))
        .list();
  }

  private static Instant instant(Timestamp t) { return t == null ? null : t.toInstant(); }
}
