package com.betonhistory.web;

import com.betonhistory.account.AccountService;
import com.betonhistory.account.PasswordResetService;
import com.betonhistory.account.SessionUser;
import com.betonhistory.account.UserAccount;
import com.betonhistory.billing.Entitlements;
import com.betonhistory.config.BohProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

  public record User(long id, String name, String email, String favCompetition, String favTeam, boolean demo,
                     Dto.PlanInfo plan) {}

  public record Me(User user, boolean demoEnabled) {}

  public record Login(String email, String password, boolean remember) {}

  public record Register(String name, String email, String password, boolean adult, boolean terms,
                         String favCompetition, String favTeam, String ref) {}

  public record Reset(String email) {}

  public record ResetConfirm(String token, String password) {}

  private final AccountService accounts;
  private final PasswordResetService resets;
  private final SecurityContextRepository contexts;
  private final BohProperties props;
  private final MessageSource messages;
  private final Entitlements entitlements;

  public AuthController(AccountService accounts, PasswordResetService resets, SecurityContextRepository contexts,
                        BohProperties props, MessageSource messages, Entitlements entitlements) {
    this.accounts = accounts;
    this.resets = resets;
    this.contexts = contexts;
    this.props = props;
    this.messages = messages;
    this.entitlements = entitlements;
  }

  private User user(UserAccount u) {
    return new User(u.id(), u.name(), u.email(), u.favCompetition(), u.favTeam(), u.demo(), Views.plan(entitlements.of(u.id())));
  }

  /** Touching the token makes the CSRF filter write the XSRF-TOKEN cookie. */
  @GetMapping("/csrf")
  ResponseEntity<Void> csrf(CsrfToken token) {
    token.getToken();
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/me")
  Me me(@AuthenticationPrincipal SessionUser me) {
    User user = me == null ? null : accounts.byId(me.id()).map(this::user).orElse(null);
    return new Me(user, props.demo().enabled());
  }

  @PostMapping("/login")
  User login(@RequestBody Login body, HttpServletRequest req, HttpServletResponse res) {
    UserAccount u = accounts.authenticate(body.email(), body.password());
    signIn(u, body.remember(), req, res);
    return user(u);
  }

  @PostMapping("/register")
  ResponseEntity<User> register(@RequestBody Register body, HttpServletRequest req, HttpServletResponse res) {
    UserAccount u = accounts.register(new AccountService.Registration(body.name(), body.email(), body.password(),
        body.adult(), body.terms(), body.favCompetition(), body.favTeam(), body.ref()));
    signIn(u, false, req, res);
    return ResponseEntity.status(HttpStatus.CREATED).body(user(u));
  }

  /** The same answer, at the same speed, whether or not the email has an account (see PasswordResetService). */
  @PostMapping("/reset")
  ResponseEntity<Map<String, String>> reset(@RequestBody Reset body) {
    Locale locale = LocaleContextHolder.getLocale();
    resets.request(body.email(), locale);
    String e = AccountService.normalise(body.email());
    return ResponseEntity.accepted().body(Map.of("message", messages.getMessage("reset.sent", new Object[] {e}, locale)));
  }

  /** Sets a new password from a link's token. One generic refusal for a wrong, used or expired token. */
  @PostMapping("/reset/confirm")
  ResponseEntity<Void> resetConfirm(@RequestBody ResetConfirm body) {
    resets.confirm(body.token(), body.password());
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/demo")
  User demo(HttpServletRequest req, HttpServletResponse res) {
    UserAccount u = accounts.demo();
    signIn(u, false, req, res);
    return user(u);
  }

  @PostMapping("/logout")
  ResponseEntity<Void> logout(HttpServletRequest req) {
    HttpSession session = req.getSession(false);
    if (session != null) session.invalidate();
    SecurityContextHolder.clearContext();
    return ResponseEntity.noContent().build();
  }

  private void signIn(UserAccount u, boolean remember, HttpServletRequest req, HttpServletResponse res) {
    /* A fresh session id on every sign-in, so a session id planted before
       sign-in is worthless after it. */
    if (req.getSession(false) != null) req.changeSessionId();
    HttpSession session = req.getSession(true);
    Duration life = remember ? props.auth().rememberedSession() : props.auth().session();
    session.setMaxInactiveInterval((int) life.toSeconds());
    var auth = new UsernamePasswordAuthenticationToken(new SessionUser(u.id(), u.email()), null,
        List.of(new SimpleGrantedAuthority("ROLE_USER")));
    SecurityContext ctx = SecurityContextHolder.createEmptyContext();
    ctx.setAuthentication(auth);
    SecurityContextHolder.setContext(ctx);
    contexts.saveContext(ctx, req, res);
    accounts.signedIn(u.id());
  }
}
