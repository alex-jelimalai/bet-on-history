package com.betonhistory.billing;

import java.net.URI;
import java.util.Optional;

/**
 * A payment service, such as Lemon Squeezy. A provider only talks to the
 * service and translates; who may buy, what a status grants and how state is
 * stored are decided in {@link BillingService} and {@link Entitlements}, so a
 * second provider is one more implementation chosen by boh.billing.provider.
 */
public interface BillingProvider {

  /** What subscription rows record as their provider, and what boh.billing.provider names it by. */
  String id();

  /** False when no payments are taken, as with `none`. */
  default boolean available() { return true; }

  /**
   * A hosted checkout page for this account and plan. The user id must come
   * back in every webhook about the subscription it creates.
   */
  URI checkout(long userId, String email, Plan plan, URI returnUrl);

  /** The subscription's current state, or empty if the provider no longer has it. */
  Optional<SubscriptionState> subscription(String subscriptionId);

  /** A short-lived link to the provider's page where the customer manages the subscription. */
  Optional<URI> portal(String subscriptionId);

  /**
   * Checks the signature against the raw body before reading anything in it.
   *
   * @throws InvalidSignature when the signature is missing or does not match
   */
  BillingEvent event(byte[] body, String signature);

  final class InvalidSignature extends RuntimeException {
    public InvalidSignature() { super("Webhook signature does not match"); }
  }

  /** The provider could not be reached or gave an answer we cannot use. The message never holds a secret. */
  final class Unreachable extends RuntimeException {
    public Unreachable(String message) { super(message); }
  }

  /** The provider answered and refused the request itself (a 4xx), usually over something in the account, such as its email. */
  final class Rejected extends RuntimeException {
    public Rejected(String message) { super(message); }
  }
}
