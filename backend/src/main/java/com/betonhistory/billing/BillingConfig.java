package com.betonhistory.billing;

import com.betonhistory.billing.lemonsqueezy.LemonSqueezyBilling;
import com.betonhistory.billing.lemonsqueezy.LemonSqueezyProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

/** Picks the provider named in boh.billing.provider. A paid provider refuses to start half-configured. */
@Configuration
class BillingConfig {

  @Bean
  BillingProvider billingProvider(BillingProperties props, LemonSqueezyProperties lemonSqueezy, JsonMapper json) {
    String id = props.provider() == null || props.provider().isBlank() ? NoBilling.ID : props.provider().trim();
    BillingProvider provider = switch (id) {
      case NoBilling.ID -> new NoBilling();
      case LemonSqueezyBilling.ID -> new LemonSqueezyBilling(lemonSqueezy, json);
      default -> throw new IllegalStateException("Unknown boh.billing.provider: " + id);
    };
    if (provider.available()) {
      var url = props.returnUrl();
      boolean local = url != null && "http".equals(url.getScheme()) && "localhost".equals(url.getHost());
      if (url == null || url.getHost() == null || !("https".equals(url.getScheme()) || local)) {
        throw new IllegalStateException("boh.billing.return-url must be an https URL (or http://localhost)");
      }
    }
    return provider;
  }
}
