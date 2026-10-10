package com.betonhistory.admin.jobs;

import com.betonhistory.admin.jobs.Job.Kind;
import com.betonhistory.admin.jobs.Job.Outcome;
import com.betonhistory.admin.jobs.Job.Result;
import com.betonhistory.admin.jobs.Job.StartedBy;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Runs the admin app's writes one at a time and records each in admin_job.
 * Scheduled and start-up jobs wait their turn; one started from the pages is
 * refused while another runs, so a click never queues behind a long import.
 * The permit only covers this process: a tools/load-data.sh run is a second
 * process, and the database's own transactions keep the two apart.
 */
@Service
public class Jobs {

  private static final Logger log = LoggerFactory.getLogger(Jobs.class);
  private static final int SUMMARY = 200;

  private final JdbcClient jdbc;
  private final Clock clock;
  private final Semaphore permit = new Semaphore(1, true);

  public Jobs(JdbcClient jdbc, Clock clock) {
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /** Runs `work` now, after any job already running. */
  public Result run(Kind kind, StartedBy by, Long userId, Supplier<Result> work) {
    permit.acquireUninterruptibly();
    try {
      return finish(open(kind, by, userId), work);
    } finally {
      permit.release();
    }
  }

  /** Runs `work` now unless a job is running. Returns the job's id, or empty if it was refused. */
  public OptionalLong runIfIdle(Kind kind, StartedBy by, Long userId, Supplier<Result> work) {
    if (!permit.tryAcquire()) return OptionalLong.empty();
    try {
      long id = open(kind, by, userId);
      finish(id, work);
      return OptionalLong.of(id);
    } finally {
      permit.release();
    }
  }

  /** Starts `work` in the background unless a job is running. Returns the job's id, or empty if it was refused. */
  public OptionalLong startIfIdle(Kind kind, StartedBy by, Long userId, Supplier<Result> work) {
    if (!permit.tryAcquire()) return OptionalLong.empty();
    try {
      long id = open(kind, by, userId);
      Thread.ofVirtual().name("admin-job-" + id).start(() -> {
        try {
          finish(id, work);
        } finally {
          permit.release();
        }
      });
      return OptionalLong.of(id);
    } catch (RuntimeException e) {
      permit.release();
      throw e;
    }
  }

  public boolean busy() { return permit.availablePermits() == 0; }

  public List<Job> recent(int limit) {
    return jdbc.sql(SELECT + " ORDER BY j.started_at DESC, j.id DESC LIMIT :n").param("n", limit).query(this::row).list();
  }

  public Optional<Job> byId(long id) {
    return jdbc.sql(SELECT + " WHERE j.id = :id").param("id", id).query(this::row).optional();
  }

  /**
   * Marks jobs left running by a stopped admin app as failed. Only the
   * long-running app calls this: a command-line run starting up must not
   * touch a job the running app is still doing.
   */
  public int closeAbandoned() {
    int n = jdbc.sql("""
            UPDATE admin_job SET outcome = 'FAILED', finished_at = :now,
              summary = 'Stopped before it finished, when the admin app shut down'
            WHERE outcome = 'RUNNING'""")
        .param("now", Timestamp.from(clock.instant())).update();
    if (n > 0) log.warn("Marked {} unfinished admin job(s) as failed", n);
    return n;
  }

  private long open(Kind kind, StartedBy by, Long userId) {
    return jdbc.sql("""
            INSERT INTO admin_job (kind, started_by, user_id, started_at, outcome)
            VALUES (:kind, :by, :user, :now, 'RUNNING') RETURNING id""")
        .param("kind", kind.name()).param("by", by.name()).param("user", userId)
        .param("now", Timestamp.from(clock.instant())).query(Long.class).single();
  }

  private Result finish(long id, Supplier<Result> work) {
    Result r;
    try {
      r = work.get();
    } catch (RuntimeException e) {
      log.error("Admin job {} failed", id, e);
      r = new Result(Outcome.FAILED, "Failed: " + e.getClass().getSimpleName(), List.of(String.valueOf(e.getMessage())));
    }
    String summary = r.summary().length() > SUMMARY ? r.summary().substring(0, SUMMARY - 3) + "..." : r.summary();
    jdbc.sql("UPDATE admin_job SET outcome = :o, finished_at = :now, summary = :s, details = :d WHERE id = :id")
        .param("o", r.outcome().name()).param("now", Timestamp.from(clock.instant())).param("s", summary)
        .param("d", String.join("\n", r.details())).param("id", id).update();
    return r;
  }

  private static final String SELECT = """
      SELECT j.id, j.kind, j.started_by, u.email, j.started_at, j.finished_at, j.outcome, j.summary, j.details
      FROM admin_job j LEFT JOIN app_user u ON u.id = j.user_id""";

  private Job row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
    Timestamp finished = rs.getTimestamp("finished_at");
    String details = rs.getString("details");
    return new Job(rs.getLong("id"), Kind.valueOf(rs.getString("kind")), StartedBy.valueOf(rs.getString("started_by")),
        rs.getString("email"), rs.getTimestamp("started_at").toInstant(), finished == null ? null : finished.toInstant(),
        Outcome.valueOf(rs.getString("outcome")), rs.getString("summary"),
        details.isEmpty() ? List.of() : Arrays.asList(details.split("\n")));
  }
}
