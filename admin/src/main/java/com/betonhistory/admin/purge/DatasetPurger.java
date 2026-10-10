package com.betonhistory.admin.purge;

import com.betonhistory.admin.jobs.Job;
import com.betonhistory.data.load.DataVersion;
import java.util.List;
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
 * over to real data that uses the same codes. Web instances notice through
 * {@link DataVersion} and stop serving the purged data.
 */
@Service
public class DatasetPurger {

  private static final Logger log = LoggerFactory.getLogger(DatasetPurger.class);

  public record Result(int datasets, long fixtures) {}

  private final JdbcClient jdbc;

  public DatasetPurger(JdbcClient jdbc) { this.jdbc = jdbc; }

  @Transactional
  public Result purgeSynthetic() {
    long fixtures = jdbc.sql("SELECT count(*) FROM fixture f JOIN dataset d ON d.id = f.dataset_id WHERE d.synthetic")
        .query(Long.class).single();
    int datasets = jdbc.sql("DELETE FROM dataset WHERE synthetic").update();
    if (datasets > 0) DataVersion.bump(jdbc);
    log.warn("Purged {} synthetic dataset(s) holding {} fixtures", datasets, fixtures);
    return new Result(datasets, fixtures);
  }

  /** A purge's result, as an admin job reports it. */
  public static Job.Result report(Result r) {
    String summary = r.datasets() == 0 ? "No synthetic data to clear"
        : "Cleared " + r.datasets() + (r.datasets() == 1 ? " synthetic dataset" : " synthetic datasets") + " holding "
            + r.fixtures() + " fixtures";
    return new Job.Result(Job.Outcome.OK, summary, List.of());
  }
}
