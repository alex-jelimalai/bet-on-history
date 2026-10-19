package com.betonhistory.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("boh")
public record BohProperties(Data data, Demo demo, Auth auth, App app, Mail mail, Reset reset) {

  /**
   * @param activeDataset dataset code to serve; blank picks the newest real one, else the synthetic one
   * @param oddsSource    which fixture_odds.source to price from
   */
  public record Data(String activeDataset, String oddsSource) {}

  /** The passwordless shared demo account. Keep it off anywhere real people sign in. */
  public record Demo(boolean enabled) {}

  public record Auth(int maxFailures, Duration lockout, Duration session, Duration rememberedSession) {}

  /** @param url where the site is reached, with no trailing slash; links in email start with it */
  public record App(String url) {}

  /**
   * @param provider none (send nothing), log (write the mail to the log, for development) or ses
   * @param from     the sender, as "Name <address>"; SES must have verified its domain
   * @param signupsTo an address told of every registration (see SignupNotifier); blank tells nobody
   */
  public record Mail(String provider, String from, String signupsTo) {}

  /**
   * @param lifetime how long a reset link works
   * @param interval the least time between two reset emails to one address
   */
  public record Reset(Duration lifetime, Duration interval) {}
}
