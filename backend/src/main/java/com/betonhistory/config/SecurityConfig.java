package com.betonhistory.config;

import com.betonhistory.auth.LoginAttempts;
import com.betonhistory.auth.Passwords;
import com.betonhistory.web.BillingController;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;

/**
 * Session-cookie authentication for a same-origin single-page app.
 *
 * The session lives server-side (Spring Session, in Postgres) behind an
 * HttpOnly cookie. CSRF uses the double-submit cookie the SPA reads and echoes
 * in X-XSRF-TOKEN. API calls without a session get a bare 401 rather than a
 * redirect, and the SPA routes itself to its sign-in page.
 */
@Configuration
public class SecurityConfig {

  @Bean
  SecurityFilterChain filterChain(HttpSecurity http, SecurityContextRepository contexts) throws Exception {
    http
        .authorizeHttpRequests(a -> a
            .requestMatchers("/api/auth/**", "/api/catalogue", "/api/entrants", "/actuator/health").permitAll()
            /* The payment provider's webhook carries no session. Its HMAC
               signature, checked in BillingService, is its authentication. */
            .requestMatchers(HttpMethod.POST, BillingController.WEBHOOK).permitAll()
            .requestMatchers("/api/**", "/actuator/**").authenticated()
            .anyRequest().permitAll())
        .csrf(c -> c.spa().ignoringRequestMatchers(BillingController.WEBHOOK))
        .securityContext(c -> c.securityContextRepository(contexts))
        .exceptionHandling(e -> e.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
        .formLogin(AbstractHttpConfigurer::disable)
        .httpBasic(AbstractHttpConfigurer::disable)
        .logout(AbstractHttpConfigurer::disable)
        .headers(h -> h
            .contentSecurityPolicy(csp -> csp.policyDirectives(
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                    + "connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; "
                    + "base-uri 'self'; form-action 'self'"))
            .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN)));
    return http.build();
  }

  @Bean
  SecurityContextRepository securityContextRepository() { return new HttpSessionSecurityContextRepository(); }

  @Bean
  PasswordEncoder passwordEncoder() { return Passwords.encoder(); }

  @Bean
  LoginAttempts loginAttempts(JdbcClient jdbc) { return new LoginAttempts(jdbc); }
}
