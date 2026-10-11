package com.betonhistory.billing;

import java.net.URI;
import java.util.Optional;

/** boh.billing.provider=none: no payments are taken, so every account stays on the free plan. */
final class NoBilling implements BillingProvider {

  static final String ID = "none";

  @Override
  public String id() { return ID; }

  @Override
  public boolean available() { return false; }

  @Override
  public URI checkout(long userId, String email, Plan plan, URI returnUrl) { throw new IllegalStateException("No billing provider"); }

  @Override
  public Optional<SubscriptionState> subscription(String subscriptionId) { return Optional.empty(); }

  @Override
  public Optional<URI> portal(String subscriptionId) { return Optional.empty(); }

  @Override
  public BillingEvent event(byte[] body, String signature) { throw new InvalidSignature(); }
}
