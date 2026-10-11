package com.betonhistory.billing;

/**
 * A verified webhook, translated.
 *
 * @param userId        whose it is, from the custom data our own checkout attached; null if absent
 * @param subscription  the subscription it carries, or null for an event that carries none we sell
 */
public record BillingEvent(String name, Long userId, SubscriptionState subscription) {}
