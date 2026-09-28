package com.betonhistory.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("boh")
public record BohProperties(Data data, Demo demo, Auth auth) {

  /**
   * @param activeDataset  dataset code to serve; blank picks the newest real one, else the synthetic one
   * @param oddsSource     which fixture_odds.source to price from
   * @param purgeSynthetic delete every synthetic dataset at start-up
   */
  public record Data(String activeDataset, String oddsSource, boolean purgeSynthetic) {}

  /** The passwordless shared demo account. Keep it off anywhere real people sign in. */
  public record Demo(boolean enabled) {}

  public record Auth(int maxFailures, Duration lockout, Duration session, Duration rememberedSession) {}
}
