package com.betonhistory.data;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Removes synthetic data. Every reference table cascades from `dataset`, so
 * deleting the dataset rows removes their competitions, seasons, clubs,
 * entries, fixtures and prices in one transaction. Accounts and strategies are
 * untouched: strategies name competitions and clubs by code, so they carry
 * over to real data that uses the same codes.
 */
@Service
public class DatasetPurger {

  private static final Logger log = LoggerFactory.getLogger(DatasetPurger.class);

  public record Result(int datasets, long fixtures) {}

  private final JdbcClient jdbc;
  private final CatalogueService catalogue;

  public DatasetPurger(JdbcClient jdbc, CatalogueService catalogue) {
    this.jdbc = jdbc;
    this.catalogue = catalogue;
  }

  @Transactional
  public Result purgeSynthetic() {
    long fixtures = jdbc.sql("SELECT count(*) FROM fixture f JOIN dataset d ON d.id = f.dataset_id WHERE d.synthetic")
        .query(Long.class).single();
    int datasets = jdbc.sql("DELETE FROM dataset WHERE synthetic").update();
    log.warn("Purged {} synthetic dataset(s) holding {} fixtures", datasets, fixtures);
    catalogue.refresh();
    return new Result(datasets, fixtures);
  }
}
