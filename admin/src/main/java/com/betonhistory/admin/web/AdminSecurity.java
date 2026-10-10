package com.betonhistory.admin.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;

/**
 * The admin pages: server-rendered forms behind a session cookie. Every page
 * but the sign-in form needs an account that holds the admin flag now, not
 * just when it signed in. CSRF is the session-held token Spring puts in every
 * form. No page has any script, so the CSP allows none.
 *
 * AdminSignIn reaches the form through Spring Boot's global authentication
 * manager, as the only AuthenticationProvider bean. Adding it to this chain as
 * well would run it twice per attempt and count each failure twice.
 */
@Configuration
@ConditionalOnWebApplication
class AdminSecurity {

  @Bean
  SecurityFilterChain adminFilterChain(HttpSecurity http, AdminSignIn signIn) throws Exception {
    http
        .authorizeHttpRequests(a -> a
            .requestMatchers("/login", "/admin.css", "/error").permitAll()
            .anyRequest().access((auth, ctx) -> new AuthorizationDecision(
                auth.get() != null && auth.get().getPrincipal() instanceof AdminUser u && signIn.stillAdmin(u.id()))))
        .formLogin(f -> f
            .loginPage("/login")
            .usernameParameter("email")
            /* Always the dashboard, never a page named by the request, so
               sign-in cannot be used to redirect anywhere else. */
            .defaultSuccessUrl("/", true)
            .failureHandler((req, res, e) ->
                res.sendRedirect(req.getContextPath() + (e instanceof LockedException ? "/login?locked" : "/login?error"))))
        .logout(l -> l.logoutUrl("/logout").logoutSuccessUrl("/login?out"))
        .requestCache(AbstractHttpConfigurer::disable)
        .httpBasic(AbstractHttpConfigurer::disable)
        .headers(h -> h
            .contentSecurityPolicy(csp -> csp.policyDirectives(
                "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; "
                    + "base-uri 'none'"))
            .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN)));
    return http.build();
  }
}
