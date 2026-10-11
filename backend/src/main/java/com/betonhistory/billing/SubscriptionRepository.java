package com.betonhistory.billing;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Subscription rows and the webhook audit trail. Any instance may receive any
 * delivery, more than once and in any order, so every write is one statement
 * that only moves a row forward in the provider's own time.
 */
@Repository
public class SubscriptionRepository {

  public enum Outcome { APPLIED, STALE, IGNORED, REJECTED }

  private final JdbcClient jdbc;

  public SubscriptionRepository(JdbcClient jdbc) { this.jdbc = jdbc; }

  public List<SubscriptionState> forUser(long userId) {
    return jdbc.sql("SELECT * FROM subscription WHERE user_id = :u ORDER BY provider_updated_at DESC, id DESC")
        .param("u", userId).query(SubscriptionRepository::row).list();
  }

  /**
   * Stores the state unless a newer one is already stored. A subscription the
   * table has not seen is only inserted for `userId`, which must be a real,
   * non-demo account; once stored, a subscription never moves to another
   * account, whatever later events say.
   */
  public Outcome apply(SubscriptionState s, Long userId) {
    int changed;
    if (userId != null) {
      changed = bind(jdbc.sql("""
              INSERT INTO subscription (user_id, provider, provider_subscription_id, provider_customer_id, variant_id, plan,
                                        status, renews_at, ends_at, test_mode, provider_updated_at)
              SELECT u.id, :provider, :sid, :customer, :variant, :plan, :status, :renews, :ends, :test, :updated
              FROM app_user u WHERE u.id = :u AND NOT u.demo
              ON CONFLICT (provider, provider_subscription_id) DO UPDATE SET
                provider_customer_id = EXCLUDED.provider_customer_id, variant_id = EXCLUDED.variant_id,
                plan = EXCLUDED.plan, status = EXCLUDED.status, renews_at = EXCLUDED.renews_at,
                ends_at = EXCLUDED.ends_at, test_mode = EXCLUDED.test_mode,
                provider_updated_at = EXCLUDED.provider_updated_at, updated_at = now()
              WHERE subscription.provider_updated_at <= EXCLUDED.provider_updated_at"""), s)
          .param("u", userId).update();
    } else {
      changed = bind(jdbc.sql("""
              UPDATE subscription SET provider_customer_id = :customer, variant_id = :variant, plan = :plan,
                                      status = :status, renews_at = :renews, ends_at = :ends, test_mode = :test,
                                      provider_updated_at = :updated, updated_at = now()
              WHERE provider = :provider AND provider_subscription_id = :sid AND provider_updated_at <= :updated"""), s)
          .update();
    }
    if (changed > 0) return Outcome.APPLIED;
    return exists(s.provider(), s.subscriptionId()) ? Outcome.STALE : Outcome.IGNORED;
  }

  public void recordEvent(String provider, String eventName, String subscriptionId, Outcome outcome) {
    jdbc.sql("""
            INSERT INTO billing_event (provider, event_name, provider_subscription_id, outcome)
            VALUES (:provider, :name, :sid, :outcome)""")
        .param("provider", provider).param("name", truncate(eventName, 60)).param("sid", truncate(subscriptionId, 64))
        .param("outcome", outcome.name()).update();
  }

  private boolean exists(String provider, String subscriptionId) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM subscription WHERE provider = :provider AND provider_subscription_id = :sid)")
        .param("provider", provider).param("sid", subscriptionId).query(Boolean.class).single();
  }

  private static JdbcClient.StatementSpec bind(JdbcClient.StatementSpec sql, SubscriptionState s) {
    return sql.param("provider", s.provider()).param("sid", s.subscriptionId()).param("customer", s.customerId())
        .param("variant", s.variantId()).param("plan", s.plan().name()).param("status", s.status())
        .param("renews", ts(s.renewsAt())).param("ends", ts(s.endsAt())).param("test", s.testMode())
        .param("updated", ts(s.updatedAt()));
  }

  private static Timestamp ts(Instant i) { return i == null ? null : Timestamp.from(i); }

  private static Instant instant(ResultSet rs, String column) throws SQLException {
    Timestamp t = rs.getTimestamp(column);
    return t == null ? null : t.toInstant();
  }

  private static String truncate(String s, int max) { return s == null || s.length() <= max ? s : s.substring(0, max); }

  private static SubscriptionState row(ResultSet rs, int i) throws SQLException {
    return new SubscriptionState(rs.getString("provider"), rs.getString("provider_subscription_id"),
        rs.getString("provider_customer_id"), rs.getString("variant_id"), Plan.valueOf(rs.getString("plan")),
        rs.getString("status"), instant(rs, "renews_at"), instant(rs, "ends_at"), rs.getBoolean("test_mode"),
        instant(rs, "provider_updated_at"));
  }
}
