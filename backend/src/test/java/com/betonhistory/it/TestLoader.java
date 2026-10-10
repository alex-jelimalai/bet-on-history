package com.betonhistory.it;

import com.betonhistory.data.load.SeasonLoader;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The admin app's season loader, inside the web app's test context, so the
 * suites write data the way a deployment does. The web app itself has no
 * loader; it sees the writes through the data version, as it would see the
 * admin app's.
 */
@TestConfiguration(proxyBeanMethods = false)
class TestLoader {
  @Bean
  SeasonLoader seasonLoader(JdbcClient jdbc) { return new SeasonLoader(jdbc); }
}
