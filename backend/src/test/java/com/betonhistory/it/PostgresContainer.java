package com.betonhistory.it;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** One PostgreSQL per Spring test context; contexts are cached, so read-mostly suites share it. */
@TestConfiguration(proxyBeanMethods = false)
class PostgresContainer {
  @Bean
  @ServiceConnection
  PostgreSQLContainer postgres() { return new PostgreSQLContainer("postgres:18-alpine"); }
}
