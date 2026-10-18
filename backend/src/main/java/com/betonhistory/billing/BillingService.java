package com.betonhistory.billing;

import com.betonhistory.account.UserAccount;
import com.betonhistory.account.UserRepository;
import com.betonhistory.billing.SubscriptionRepository.Outcome;
import com.betonhistory.web.ApiException;
import java.net.URI;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;

/**
 * Buying, managing and recording paid plans. The provider is trusted only
 * through signed webhooks and our own authenticated calls to its API; nothing
 * the browser sends can change what an account may use.
 */
@Service
public class BillingService {

  private static final Logger log = LoggerFactory.getLogger(BillingService.class);

  private final BillingProvider provider;
  private final SubscriptionRepository subscriptions;
  private final Entitlements entitlements;
  private final UserRepository users;
  private final BillingProperties props;

  public BillingService(BillingProvider provider, SubscriptionRepository subscriptions, Entitlements entitlements,
                        UserRepository users, BillingProperties props) {
    this.provider = provider;
    this.subscriptions = subscriptions;
    this.entitlements = entitlements;
    this.users = users;
    this.props = props;
  }

  public boolean available() { return provider.available(); }

  /** A hosted checkout page. One paid plan at a time: switching between them happens in the provider's portal. */
  public URI checkout(long userId, Plan plan) {
    if (!provider.available()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "billing.unavailable");
    if (plan == null || !plan.paid()) throw ApiException.badRequest("billing.plan");
    UserAccount u = users.byId(userId).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "error.notFound"));
    if (u.demo()) throw new ApiException(HttpStatus.FORBIDDEN, "billing.demo");
    if (entitlements.of(userId).plan().paid()) throw new ApiException(HttpStatus.CONFLICT, "billing.active");
    return reach(() -> provider.checkout(u.id(), u.email(), plan, props.returnUrl()));
  }

  /** The provider's page for the account's latest subscription. */
  public URI portal(long userId) {
    return subscriptions.forUser(userId).stream().filter(s -> s.provider().equals(provider.id())).findFirst()
        .flatMap(s -> reach(() -> provider.portal(s.subscriptionId())))
        .orElseThrow(() -> ApiException.notFound("billing.none"));
  }

  /**
   * Asks the provider for the latest state of the account's subscriptions.
   * The provider retries a failed webhook only a few times, so this repairs
   * a lost one whenever the user returns to the plans page.
   */
  public Entitlement sync(long userId) {
    for (SubscriptionState stored : subscriptions.forUser(userId)) {
      if (!stored.provider().equals(provider.id())) continue;
      reach(() -> provider.subscription(stored.subscriptionId())).ifPresent(s -> {
        if (s.testMode() && !props.acceptTestMode()) return;
        subscriptions.apply(s, null);
      });
    }
    return entitlements.of(userId);
  }

  /**
   * Records a webhook. Unsigned or wrongly signed requests are refused before
   * the body is read, and are not written to the audit table, so anyone
   * posting junk cannot fill it.
   */
  public void webhook(byte[] body, String signature) {
    BillingEvent e;
    try {
      e = provider.event(body, signature);
    } catch (BillingProvider.InvalidSignature x) {
      log.warn("Refused a billing webhook with a bad signature");
      throw new ApiException(HttpStatus.UNAUTHORIZED, "billing.signature");
    } catch (JacksonException x) {
      subscriptions.recordEvent(provider.id(), "unreadable", null, Outcome.REJECTED);
      throw ApiException.badRequest("error.request");
    }
    SubscriptionState s = e.subscription();
    Outcome outcome;
    if (s == null || (s.testMode() && !props.acceptTestMode())) outcome = Outcome.IGNORED;
    else outcome = subscriptions.apply(s, e.userId());
    subscriptions.recordEvent(provider.id(), e.name(), s == null ? null : s.subscriptionId(), outcome);
    log.info("Billing webhook {} for subscription {}: {}", e.name(), s == null ? "-" : s.subscriptionId(), outcome);
  }

  private interface Call<T> { T run(); }

  private static <T> T reach(Call<T> c) {
    try {
      return c.run();
    } catch (BillingProvider.Unreachable e) {
      log.warn("Billing provider unreachable: {}", e.getMessage());
      throw new ApiException(HttpStatus.BAD_GATEWAY, "billing.unreachable");
    } catch (BillingProvider.Rejected e) {
      log.warn("Billing provider refused a request: {}", e.getMessage());
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "billing.rejected");
    }
  }
}
