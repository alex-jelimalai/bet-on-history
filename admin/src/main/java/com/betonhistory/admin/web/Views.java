package com.betonhistory.admin.web;

import com.betonhistory.admin.jobs.Job;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;

/** Page-ready text for jobs and times. Dates read DD/MM/YYYY, in the zone the pages are set to. */
final class Views {

  private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
  private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");

  record JobView(long id, String kind, String startedBy, String started, String took, String outcome,
      String outcomeClass, String summary, List<String> details) {}

  private final ZoneId zone;

  Views(ZoneId zone) { this.zone = zone; }

  String zone() { return zone.getId(); }

  String when(Instant t) { return t == null ? "" : WHEN.format(t.atZone(zone)); }

  String day(Instant t) { return t == null ? "" : DAY.format(t.atZone(zone)); }

  JobView job(Job j) {
    String by = switch (j.startedBy()) {
      case SCHEDULE -> "Schedule";
      case STARTUP -> "Start-up";
      case COMMAND -> "Command line";
      case USER -> j.userEmail() == null ? "A removed account" : j.userEmail();
    };
    String kind = switch (j.kind()) {
      case FEED -> "Daily feed";
      case LOAD -> "Season files";
      case PURGE -> "Clear synthetic data";
    };
    /* The outcome always reads as text; the class only adds colour. */
    String outcome = switch (j.outcome()) {
      case RUNNING -> "Running";
      case OK -> "Done";
      case PARTIAL -> "Partly failed";
      case FAILED -> "Failed";
    };
    return new JobView(j.id(), kind, by, when(j.startedAt()), took(j.startedAt(), j.finishedAt()), outcome,
        "outcome-" + j.outcome().name().toLowerCase(java.util.Locale.ROOT), j.summary(), j.details());
  }

  static String took(Instant from, Instant to) {
    if (to == null) return "";
    long s = Math.max(0, Duration.between(from, to).toSeconds());
    return s < 60 ? s + " s" : s / 60 + " min " + s % 60 + " s";
  }
}
