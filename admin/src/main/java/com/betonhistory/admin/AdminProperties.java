package com.betonhistory.admin;

import java.time.Duration;
import java.time.ZoneId;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param admin the pages and the one-shot role commands
 * @param auth  sign-in throttling, the same limits as the web app's
 */
@ConfigurationProperties("boh")
public record AdminProperties(Admin admin, Auth auth) {

  /**
   * @param zone   the zone times are shown in on the pages
   * @param grant  email of an account to give the admin flag, then exit; blank for none
   * @param revoke email of an account to take it from, then exit; blank for none
   */
  public record Admin(ZoneId zone, String grant, String revoke) {
    public Admin {
      grant = grant == null ? "" : grant.strip();
      revoke = revoke == null ? "" : revoke.strip();
    }
  }

  public record Auth(int maxFailures, Duration lockout) {}
}
