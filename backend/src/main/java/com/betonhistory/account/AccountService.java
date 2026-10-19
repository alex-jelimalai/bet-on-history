package com.betonhistory.account;

import com.betonhistory.auth.LoginAttempts;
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

  /** The one message key for every failed sign-in, whatever went wrong. */
  public static final String GENERIC = "auth.failed";
  static final String DEMO_EMAIL = "demo@example.com";
  /* The domain is labels of letters, digits and hyphens: a stray "+" or "_" after the "@" is a typo, and the payment provider rejects it. */
  private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\\.)+[A-Za-z]{2,}$");

  /** ref is the short tag a shared link carried (?ref=hn); see {@link #signupRef}. */
  public record Registration(String name, String email, String password, boolean adult, boolean terms,
                             String favCompetition, String favTeam, String ref) {}

  /* A channel tag is a short slug such as "hn" or "reddit-soccerbetting". Anything
     else is dropped rather than refused: a tracking parameter must never cost a
     sign-up, and the column is only ever read back by the admin pages. */
  private static final Pattern SIGNUP_REF = Pattern.compile("[a-z0-9][a-z0-9_.-]{0,39}");

  /** The tag lower-cased and trimmed, or null when absent or not a plain slug. */
  public static String signupRef(String ref) {
    if (ref == null) return null;
    String r = ref.trim().toLowerCase(Locale.ROOT);
    return SIGNUP_REF.matcher(r).matches() ? r : null;
  }

  private final UserRepository users;
  private final LoginAttempts attempts;
  private final PasswordEncoder encoder;
  private final BohProperties props;
  private final CatalogueService catalogue;
  private final SignupNotifier notifier;
  private final Clock clock;
  /** Compared against when the email is unknown, so both paths cost one hash. */
  private final String dummyHash;

  public AccountService(UserRepository users, LoginAttempts attempts, PasswordEncoder encoder, BohProperties props,
                        CatalogueService catalogue, SignupNotifier notifier, Clock clock) {
    this.users = users;
    this.attempts = attempts;
    this.encoder = encoder;
    this.props = props;
    this.catalogue = catalogue;
    this.notifier = notifier;
    this.clock = clock;
    this.dummyHash = encoder.encode("not-a-real-password-" + System.nanoTime());
  }

  public static String normalise(String email) { return email == null ? "" : email.trim().toLowerCase(Locale.ROOT); }

  public UserAccount authenticate(String email, String password) {
    String key = normalise(email);
    if (!EMAIL.matcher(key).matches() || password == null || password.isEmpty()) {
      throw ApiException.badRequest("auth.required");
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
    return seconds > 90 ? ApiException.tooManyRequests(seconds, "auth.locked.minutes", Math.ceilDiv(seconds, 60))
        : ApiException.tooManyRequests(seconds, "auth.locked.seconds", seconds);
  }

  @Transactional
  public UserAccount register(Registration r) {
    Map<String, String> errors = new LinkedHashMap<>();
    String name = r.name() == null ? "" : r.name().trim();
    String email = normalise(r.email());
    if (name.length() < 2 || name.length() > 60) errors.put("name", "reg.name");
    if (!EMAIL.matcher(email).matches() || email.length() > 254) errors.put("email", "reg.email");
    String pw = PasswordPolicy.problem(r.password());
    if (pw != null) errors.put("password", pw);
    if (!r.adult()) errors.put("adult", "reg.adult");
    if (!r.terms()) errors.put("terms", "reg.terms");
    String comp = blankToNull(r.favCompetition()), team = blankToNull(r.favTeam());
    if (comp != null && !isLeague(comp)) errors.put("favCompetition", "reg.favCompetition");
    if (team != null && (comp == null || !playsIn(team, comp))) errors.put("favTeam", "reg.favTeam");
    if (!errors.containsKey("email") && (users.byEmail(email).isPresent() || email.equals(DEMO_EMAIL))) {
      errors.put("email", "reg.email.taken");
    }
    if (!errors.isEmpty()) throw ApiException.invalid(errors);
    try {
      String ref = signupRef(r.ref());
      Instant now = clock.instant();
      long id = users.create(email, name, encoder.encode(r.password()), comp, team, false, now, ref);
      UserAccount created = users.byId(id).orElseThrow();
      notifier.registered(created, ref, now);
      return created;
    } catch (DuplicateKeyException e) {
      throw ApiException.invalid(Map.of("email", "reg.email.taken"));
    }
  }

  /** The shared passwordless demo account, created on first use. Only when enabled. */
  @Transactional
  public UserAccount demo() {
    if (!props.demo().enabled()) throw ApiException.notFound("error.notFound");
    return users.byEmail(DEMO_EMAIL).orElseGet(() -> {
      try {
        users.create(DEMO_EMAIL, "Demo Punter", null, "EPL", "arsenal", true, null, null);
      } catch (DuplicateKeyException ignored) {
        // created concurrently by another request; read it back below
      }
      return users.byEmail(DEMO_EMAIL).orElseThrow();
    });
  }

  public Optional<UserAccount> byId(long id) { return users.byId(id); }

  /** Every sign-in, including the one that follows registration, so the admin pages can show when an account was last used. */
  public void signedIn(long id) { users.recordSignIn(id, clock.instant()); }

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
