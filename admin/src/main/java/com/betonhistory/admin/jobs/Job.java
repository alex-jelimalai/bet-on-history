package com.betonhistory.admin.jobs;

import java.time.Instant;
import java.util.List;

/** One row of admin_job: a write the admin app made to the football data. */
public record Job(long id, Kind kind, StartedBy startedBy, String userEmail, Instant startedAt, Instant finishedAt,
    Outcome outcome, String summary, List<String> details) {

  public enum Kind { FEED, LOAD, PURGE }

  public enum StartedBy { SCHEDULE, STARTUP, COMMAND, USER }

  public enum Outcome { RUNNING, OK, PARTIAL, FAILED }

  /** What a finished job reports. */
  public record Result(Outcome outcome, String summary, List<String> details) {
    public Result {
      details = List.copyOf(details);
    }

    /** OK when nothing failed, FAILED when nothing succeeded, PARTIAL otherwise. */
    public static Outcome of(int succeeded, int failed) {
      return failed == 0 ? Outcome.OK : succeeded == 0 ? Outcome.FAILED : Outcome.PARTIAL;
    }
  }
}
