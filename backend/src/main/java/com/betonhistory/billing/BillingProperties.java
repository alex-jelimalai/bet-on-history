package com.betonhistory.billing;

import java.math.BigDecimal;
import java.net.URI;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param provider          which BillingProvider takes payments: `lemonsqueezy`, or `none` to offer no checkout
 * @param freeCompetitions  competition codes the free plan covers, or null for every competition (set `*`)
 * @param returnUrl         where checkout sends the buyer back to. Configured, never taken from the request's
 *                          Host header, so a forged header cannot send a buyer elsewhere
 * @param currency          shown next to the prices
 * @param prices            what the plans page shows. Checkout charges what the provider's variants say, so keep
 *                          these equal to them
 * @param acceptTestMode    whether test-mode purchases grant access. Only for development and staging: in
 *                          production a test card must never unlock a paid plan
 */
@ConfigurationProperties("boh.billing")
public record BillingProperties(String provider, List<String> freeCompetitions, URI returnUrl, String currency,
                                Prices prices, boolean acceptTestMode) {

  public record Prices(BigDecimal monthly, BigDecimal yearly) {}

  /** The free-competitions value that opens every competition. */
  public static final String ALL = "*";

  public BillingProperties {
    freeCompetitions = freeCompetitions == null ? List.of()
        : freeCompetitions.stream().anyMatch(c -> ALL.equals(c.trim())) ? null
        : List.copyOf(freeCompetitions);
  }
}
