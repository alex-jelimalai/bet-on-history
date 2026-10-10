package com.betonhistory.admin;

import com.betonhistory.auth.LoginAttempts;
import com.betonhistory.auth.Passwords;
import com.betonhistory.data.load.SeasonLoader;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Administers the shared database: loads season files, runs the daily feed,
 * and clears synthetic data, from its pages, its schedule or its command line
 * (tools/load-data.sh, tools/admin-role.sh). It runs as a single instance, so
 * a scheduled import never runs twice however many web instances there are.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class AdminApplication {

  public static void main(String[] args) {
    SpringApplication.run(AdminApplication.class, args);
  }

  @Bean
  Clock clock() { return Clock.systemUTC(); }

  @Bean
  SeasonLoader seasonLoader(JdbcClient jdbc) { return new SeasonLoader(jdbc); }

  @Bean
  PasswordEncoder passwordEncoder() { return Passwords.encoder(); }

  @Bean
  LoginAttempts loginAttempts(JdbcClient jdbc) { return new LoginAttempts(jdbc); }
}
