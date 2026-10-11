package com.betonhistory.billing;

import java.time.Instant;

/**
 * One subscription as the provider reports it.
 *
 * @param status     the provider's own status word, kept as sent
 * @param updatedAt  when the provider last changed it, so late deliveries can be told apart from new ones
 */
public record SubscriptionState(String provider, String subscriptionId, String customerId, String variantId, Plan plan,
                                String status, Instant renewsAt, Instant endsAt, boolean testMode, Instant updatedAt) {}
