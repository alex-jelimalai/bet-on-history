package com.betonhistory.admin.role;

import com.betonhistory.admin.AdminProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Gives or takes the admin flag when started with boh.admin.grant or
 * boh.admin.revoke, then exits before anything else runs. This is the only way
 * to make an admin: no page can, so signing in to the pages never lets anyone
 * widen their own access. tools/admin-role.sh is the way to run it.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RoleCommand implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(RoleCommand.class);

  private final AdminProperties props;
  private final JdbcClient jdbc;
  private final ConfigurableApplicationContext context;

  public RoleCommand(AdminProperties props, JdbcClient jdbc, ConfigurableApplicationContext context) {
    this.props = props;
    this.jdbc = jdbc;
    this.context = context;
  }

  @Override
  public void run(ApplicationArguments args) {
    String grant = props.admin().grant();
    String revoke = props.admin().revoke();
    if (grant.isEmpty() && revoke.isEmpty()) return;
    boolean ok = grant.isEmpty() || set(grant, true);
    ok &= revoke.isEmpty() || set(revoke, false);
    int code = ok ? 0 : 1;
    System.exit(SpringApplication.exit(context, () -> code));
  }

  /** False when there is no such account. The demo account has no password and can never be an admin. */
  public boolean set(String email, boolean admin) {
    int n = jdbc.sql("UPDATE app_user SET admin = :a WHERE lower(email) = lower(:e) AND NOT demo")
        .param("a", admin).param("e", email).update();
    if (n == 0) {
      log.error("FAILED no account with the email {} (register it in the web app first)", email);
      return false;
    }
    log.info("{} {}", admin ? "GRANTED admin to" : "REVOKED admin from", email);
    return true;
  }
}
