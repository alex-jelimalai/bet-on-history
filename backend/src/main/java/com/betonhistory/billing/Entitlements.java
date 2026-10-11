package com.betonhistory.billing;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Service;

/**
 * The one place that decides what an account may use. It reads the stored
 * subscriptions on every call rather than caching, so every instance agrees
 * as soon as a webhook lands on any of them.
 */
@Service
public class Entitlements {

  private final SubscriptionRepository subscriptions;
  private final BillingProperties props;
  private final Clock clock;

  public Entitlements(SubscriptionRepository subscriptions, BillingProperties props, Clock clock) {
    this.subscriptions = subscriptions;
    this.props = props;
    this.clock = clock;
  }

  public Entitlement of(long userId) { return decide(subscriptions.forUser(userId), props.freeCompetitions(), clock.instant()); }

  /** The paid subscription that runs longest, or the free plan if none grants access. */
  static Entitlement decide(List<SubscriptionState> rows, List<String> free, Instant now) {
    return rows.stream().filter(s -> grants(s, now))
        .max(Comparator.comparing((SubscriptionState s) -> Objects.requireNonNullElse(s.endsAt(),
            Objects.requireNonNullElse(s.renewsAt(), Instant.MAX))))
        .map(s -> new Entitlement(s.plan(), s.status(), s.renewsAt(), s.endsAt(), null))
        .orElseGet(() -> Entitlement.free(free));
  }

  /*
   * A cancelled subscription has been paid up to ends_at. past_due keeps
   * access while the provider retries the card (about two weeks with Lemon
   * Squeezy); if every retry fails it moves to unpaid or expired, which do
   * not. paused stops payment, so it stops access too.
   */
  static boolean grants(SubscriptionState s, Instant now) {
    return switch (s.status()) {
      case "active", "on_trial", "past_due" -> true;
      case "cancelled" -> s.endsAt() != null && s.endsAt().isAfter(now);
      default -> false;
    };
  }
}
