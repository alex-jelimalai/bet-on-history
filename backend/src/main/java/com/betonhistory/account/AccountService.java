package com.betonhistory.account;

import com.betonhistory.config.BohProperties;
import com.betonhistory.data.Catalogue;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.web.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Registration and credential checks. Sign-in failures always give the same
 * message whether the email is unknown or the password wrong, take about the
 * same time either way, and lock the email for a while after repeated tries.
 */
@Service
public class AccountService {

  public static final String GENERIC = "That email and password do not match an account.";
  static final String DEMO_EMAIL = "demo@example.com";
  private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");

  public record Registration(String name, String email, String password, boolean adult, boolean terms,
                             String favCompetition, String favTeam) {}

  private final UserRepository users;
  private final LoginAttempts attempts;
  private final PasswordEncoder encoder;
  private final BohProperties props;
  private final CatalogueService catalogue;
  private final Clock clock;
  /** Compared against when the email is unknown, so both paths cost one hash. */
  private final String dummyHash;

  public AccountService(UserRepository users, LoginAttempts attempts, PasswordEncoder encoder, BohProperties props,
                        CatalogueService catalogue, Clock clock) {
    this.users = users;
    this.attempts = attempts;
    this.encoder = encoder;
    this.props = props;
    this.catalogue = catalogue;
    this.clock = clock;
    this.dummyHash = encoder.encode("not-a-real-password-" + System.nanoTime());
  }

  public static String normalise(String email) { return email == null ? "" : email.trim().toLowerCase(Locale.ROOT); }

  public UserAccount authenticate(String email, String password) {
    String key = normalise(email);
    if (!EMAIL.matcher(key).matches() || password == null || password.isEmpty()) {
      throw ApiException.badRequest("Enter your email and password.");
    }
    Instant now = clock.instant();
    Optional<Instant> locked = attempts.lockedUntil(key, now);
    if (locked.isPresent()) throw lockedOut(locked.get(), now);

    Optional<UserAccount> user = users.byEmail(key).filter(u -> u.passwordHash() != null);
    boolean ok = encoder.matches(password, user.map(UserAccount::passwordHash).orElse(dummyHash)) && user.isPresent();
    if (!ok) {
      Optional<Instant> nowLocked = attempts.fail(key, now, props.auth().maxFailures(), props.auth().lockout());
      if (nowLocked.isPresent()) throw lockedOut(nowLocked.get(), now);
      throw new ApiException(HttpStatus.UNAUTHORIZED, GENERIC);
    }
    attempts.clear(key);
    return user.get();
  }

  private static ApiException lockedOut(Instant until, Instant now) {
    long seconds = Math.max(1, Duration.between(now, until).toSeconds());
    String wait = seconds > 90 ? Math.ceilDiv(seconds, 60) + " minutes" : seconds + " seconds";
    return new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Too many attempts. Try again in " + wait + ".", null, seconds);
  }

  @Transactional
  public UserAccount register(Registration r) {
    Map<String, String> errors = new LinkedHashMap<>();
    String name = r.name() == null ? "" : r.name().trim();
    String email = normalise(r.email());
    if (name.length() < 2 || name.length() > 60) errors.put("name", "Enter your name, 2 to 60 characters.");
    if (!EMAIL.matcher(email).matches() || email.length() > 254) errors.put("email", "Enter a valid email address.");
    String pw = PasswordPolicy.problem(r.password());
    if (pw != null) errors.put("password", pw);
    if (!r.adult()) errors.put("adult", "You need to confirm you are 18 or older.");
    if (!r.terms()) errors.put("terms", "Please confirm you understand the data is synthetic.");
    String comp = blankToNull(r.favCompetition()), team = blankToNull(r.favTeam());
    if (comp != null && !isLeague(comp)) errors.put("favCompetition", "Pick a league from the list.");
    if (team != null && (comp == null || !playsIn(team, comp))) errors.put("favTeam", "Pick a club from that league.");
    if (!errors.containsKey("email") && (users.byEmail(email).isPresent() || email.equals(DEMO_EMAIL))) {
      errors.put("email", "An account with this email already exists. Try signing in.");
    }
    if (!errors.isEmpty()) throw ApiException.invalid(errors);
    try {
      long id = users.create(email, name, encoder.encode(r.password()), comp, team, false, clock.instant());
      return users.byId(id).orElseThrow();
    } catch (DuplicateKeyException e) {
      throw ApiException.invalid(Map.of("email", "An account with this email already exists. Try signing in."));
    }
  }

  /** The shared passwordless demo account, created on first use. Only when enabled. */
  @Transactional
  public UserAccount demo() {
    if (!props.demo().enabled()) throw ApiException.notFound("Not found.");
    return users.byEmail(DEMO_EMAIL).orElseGet(() -> {
      try {
        users.create(DEMO_EMAIL, "Demo Punter", null, "EPL", "arsenal", true, null);
      } catch (DuplicateKeyException ignored) {
        // created concurrently by another request; read it back below
      }
      return users.byEmail(DEMO_EMAIL).orElseThrow();
    });
  }

  public Optional<UserAccount> byId(long id) { return users.byId(id); }

  public static boolean validEmail(String email) { return EMAIL.matcher(normalise(email)).matches(); }

  private boolean isLeague(String code) {
    return catalogue.current().competition(code).map(c -> !c.europe()).orElse(false);
  }

  /* The league's own latest season: leagues need not all cover the same years. */
  private boolean playsIn(String team, String comp) {
    Catalogue c = catalogue.current();
    List<String> seasons = c.seasonsOf(comp);
    return !seasons.isEmpty() && c.book().inScope(team, List.of(comp), seasons.get(seasons.size() - 1));
  }

  private static String blankToNull(String s) { return s == null || s.isBlank() ? null : s.trim(); }
}
