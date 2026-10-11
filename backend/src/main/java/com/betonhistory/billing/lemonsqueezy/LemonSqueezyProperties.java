package com.betonhistory.billing.lemonsqueezy;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Lemon Squeezy settings. The key and the signing secret come from the
 * environment and are never committed or logged.
 *
 * @param apiUrl         the API's base, https only
 * @param webhookSecret  the signing secret set on the store's webhook
 * @param variantMonthly the variant sold as the monthly plan
 * @param variantYearly  the variant sold as the yearly plan
 */
@ConfigurationProperties("boh.billing.lemonsqueezy")
public record LemonSqueezyProperties(URI apiUrl, String apiKey, String webhookSecret, String storeId,
                                     String variantMonthly, String variantYearly) {}
