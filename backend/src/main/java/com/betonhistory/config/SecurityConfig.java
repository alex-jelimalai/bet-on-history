package com.betonhistory.config;

import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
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
            .requestMatchers("/api/**", "/actuator/**").authenticated()
            .anyRequest().permitAll())
        .csrf(c -> c.spa())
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

  /**
   * PBKDF2-SHA256 at 310,000 iterations for new hashes. BCrypt caps input at 72
   * bytes, which would silently cut the 128 characters the policy allows. The
   * algorithm prefix stored with each hash lets this change later without
   * breaking existing accounts.
   */
  @Bean
  PasswordEncoder passwordEncoder() {
    String id = "pbkdf2@SpringSecurity_v5_8";
    return new DelegatingPasswordEncoder(id, Map.of(
        id, Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8(),
        "bcrypt", new BCryptPasswordEncoder()));
  }
}
