package com.betonhistory.billing;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

/**
 * What one account may use right now.
 *
 * @param status        the provider's status for the subscription that grants it; null on the free plan
 * @param competitions  the competition codes allowed, or null for every one
 */
public record Entitlement(Plan plan, String status, Instant renewsAt, Instant endsAt, List<String> competitions) {

  /** The free plan: limited to `competitions`, or every competition when that is null. */
  public static Entitlement free(List<String> competitions) {
    return new Entitlement(Plan.FREE, null, null, null, competitions == null ? null : List.copyOf(competitions));
  }

  public boolean allows(String competition) { return competitions == null || competitions.contains(competition); }

  public boolean allowsAll(Collection<String> codes) { return codes.stream().allMatch(this::allows); }
}
