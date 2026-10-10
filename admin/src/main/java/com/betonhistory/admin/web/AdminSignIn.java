package com.betonhistory.admin.web;

import com.betonhistory.admin.AdminProperties;
import com.betonhistory.auth.LoginAttempts;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Sign-in for the admin pages, with the web app's protections: an unknown
 * email, a wrong password and an account without the admin flag all fail the
 * same way and cost one hash each, and failures count towards the same
 * per-email lockout the web app uses, whether or not an account exists.
 */
@Component
public class AdminSignIn implements AuthenticationProvider {

  public static final String ROLE = "ROLE_ADMIN";
  private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");
  private static final int MAX_PASSWORD = 128;

  private record Account(long id, String email, String name, String hash, boolean admin) {}

  private final JdbcClient jdbc;
  private final LoginAttempts attempts;
  private final PasswordEncoder encoder;
  private final AdminProperties props;
  private final Clock clock;
  /** Compared against when the email is unknown, so every path costs one hash. */
  private final String dummyHash;

  public AdminSignIn(JdbcClient jdbc, LoginAttempts attempts, PasswordEncoder encoder, AdminProperties props,
      Clock clock) {
    this.jdbc = jdbc;
    this.attempts = attempts;
    this.encoder = encoder;
    this.props = props;
    this.clock = clock;
    this.dummyHash = encoder.encode("not-a-real-password-" + System.nanoTime());
  }

  @Override
  public Authentication authenticate(Authentication request) {
    String key = request.getName() == null ? "" : request.getName().trim().toLowerCase(Locale.ROOT);
    String password = request.getCredentials() == null ? "" : request.getCredentials().toString();
    if (!EMAIL.matcher(key).matches() || key.length() > 254 || password.isEmpty() || password.length() > MAX_PASSWORD) {
      throw new BadCredentialsException("failed");
    }
    Instant now = clock.instant();
    if (attempts.lockedUntil(key, now).isPresent()) throw new LockedException("locked");

    Optional<Account> account = jdbc.sql("""
            SELECT id, email, name, password_hash, admin FROM app_user
            WHERE lower(email) = :e AND password_hash IS NOT NULL""")
        .param("e", key)
        .query((rs, i) -> new Account(rs.getLong("id"), rs.getString("email"), rs.getString("name"),
            rs.getString("password_hash"), rs.getBoolean("admin")))
        .optional();
    boolean ok = encoder.matches(password, account.map(Account::hash).orElse(dummyHash))
        && account.map(Account::admin).orElse(false);
    if (!ok) {
      if (attempts.fail(key, now, props.auth().maxFailures(), props.auth().lockout()).isPresent()) {
        throw new LockedException("locked");
      }
      throw new BadCredentialsException("failed");
    }
    attempts.clear(key);
    Account a = account.get();
    return UsernamePasswordAuthenticationToken.authenticated(new AdminUser(a.id(), a.email(), a.name()), null,
        List.of(new SimpleGrantedAuthority(ROLE)));
  }

  /** Whether the signed-in account still holds the flag, checked on every request so a revoke takes effect at once. */
  public boolean stillAdmin(long id) {
    return jdbc.sql("SELECT admin FROM app_user WHERE id = :id").param("id", id).query(Boolean.class).optional()
        .orElse(false);
  }

  @Override
  public boolean supports(Class<?> type) { return UsernamePasswordAuthenticationToken.class.isAssignableFrom(type); }
}
