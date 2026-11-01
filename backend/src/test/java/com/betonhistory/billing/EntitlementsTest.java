package com.betonhistory.billing;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Which provider states grant a paid plan. */
class EntitlementsTest {

  static final Instant NOW = Instant.parse("2026-10-11T09:00:00Z");
  static final List<String> FREE = List.of("EPL");

  static SubscriptionState sub(String id, Plan plan, String status, Instant renews, Instant ends) {
    return new SubscriptionState("lemonsqueezy", id, "c1", "v1", plan, status, renews, ends, false, NOW.minusSeconds(60));
  }

  static Entitlement decide(SubscriptionState... rows) { return Entitlements.decide(List.of(rows), FREE, NOW); }

  @Test
  void noSubscriptionIsTheFreePlan() {
    Entitlement e = decide();
    assertThat(e.plan()).isEqualTo(Plan.FREE);
    assertThat(e.competitions()).containsExactly("EPL");
    assertThat(e.allows("EPL")).isTrue();
    assertThat(e.allows("LIGA")).isFalse();
  }

  @Test
  void aStarOpensEveryCompetitionToTheFreePlan() {
    BillingProperties props = new BillingProperties("none", List.of("*"), null, "USD", null, false);
    assertThat(props.freeCompetitions()).isNull();
    Entitlement e = Entitlements.decide(List.of(), props.freeCompetitions(), NOW);
    assertThat(e.plan()).isEqualTo(Plan.FREE);
    assertThat(e.competitions()).isNull();
    assertThat(e.allowsAll(List.of("EPL", "LIGA", "UCL"))).isTrue();
    assertThat(new BillingProperties("none", List.of("EPL", "LIGA"), null, "USD", null, false).freeCompetitions())
        .containsExactly("EPL", "LIGA");
  }

  @Test
  void activeTrialAndPastDueGrantEveryCompetition() {
    for (String status : List.of("active", "on_trial", "past_due")) {
      Entitlement e = decide(sub("1", Plan.MONTHLY, status, NOW.plus(Duration.ofDays(20)), null));
      assertThat(e.plan()).as(status).isEqualTo(Plan.MONTHLY);
      assertThat(e.competitions()).as(status).isNull();
      assertThat(e.allowsAll(List.of("EPL", "LIGA", "UCL"))).as(status).isTrue();
    }
  }

  @Test
  void aCancelledSubscriptionLastsUntilItsEnd() {
    assertThat(decide(sub("1", Plan.YEARLY, "cancelled", null, NOW.plusSeconds(1))).plan()).isEqualTo(Plan.YEARLY);
    assertThat(decide(sub("1", Plan.YEARLY, "cancelled", null, NOW)).plan()).isEqualTo(Plan.FREE);
    assertThat(decide(sub("1", Plan.YEARLY, "cancelled", null, null)).plan()).isEqualTo(Plan.FREE);
  }

  @Test
  void pausedUnpaidExpiredAndUnknownStatusesAreFree() {
    for (String status : List.of("paused", "unpaid", "expired", "something_new")) {
      assertThat(decide(sub("1", Plan.MONTHLY, status, NOW.plus(Duration.ofDays(5)), null)).plan()).as(status).isEqualTo(Plan.FREE);
    }
  }

  @Test
  void theLongestRunningGrantWins() {
    Entitlement e = decide(
        sub("1", Plan.MONTHLY, "expired", null, NOW.minus(Duration.ofDays(3))),
        sub("2", Plan.MONTHLY, "cancelled", null, NOW.plus(Duration.ofDays(4))),
        sub("3", Plan.YEARLY, "active", NOW.plus(Duration.ofDays(300)), null));
    assertThat(e.plan()).isEqualTo(Plan.YEARLY);
    assertThat(e.status()).isEqualTo("active");
  }
}
