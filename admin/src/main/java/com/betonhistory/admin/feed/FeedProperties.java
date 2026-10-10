package com.betonhistory.admin.feed;

import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The daily import of the current season. See {@link SeasonFeed}. Each
 * provider's own settings sit under boh.feed.<provider id>.
 *
 * @param enabled  run it at start-up and then on `cron`
 * @param cron     when to run, as a Spring cron expression in `zone`
 * @param provider the {@link FeedProvider#id} to import from
 * @param leagues  league prefixes to import; empty means every registered league
 */
@ConfigurationProperties("boh.feed")
public record FeedProperties(boolean enabled, String cron, ZoneId zone, String provider, List<String> leagues) {
  public FeedProperties {
    leagues = leagues == null ? List.of() : leagues.stream().map(String::strip).filter(s -> !s.isEmpty()).toList();
  }
}
