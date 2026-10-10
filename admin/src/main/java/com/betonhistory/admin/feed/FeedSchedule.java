package com.betonhistory.admin.feed;

import com.betonhistory.admin.jobs.Job;
import com.betonhistory.admin.jobs.Jobs;
import com.betonhistory.admin.load.LoadProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Runs the season feed every day on boh.feed.cron, and once in the background
 * at start-up so a freshly started app is current. Only with boh.feed.enabled,
 * and never in a tools/load-data.sh run. A run from the admin pages does not
 * need this: it works with the schedule off too.
 */
@Component
@EnableScheduling
@ConditionalOnBooleanProperty("boh.feed.enabled")
class FeedSchedule {

  private final FeedRuns feed;
  private final Jobs jobs;
  private final LoadProperties load;

  FeedSchedule(FeedRuns feed, Jobs jobs, LoadProperties load) {
    this.feed = feed;
    this.jobs = jobs;
    this.load = load;
  }

  @EventListener(ApplicationReadyEvent.class)
  void atStartup() { Thread.ofVirtual().name("season-feed").start(() -> run(Job.StartedBy.STARTUP)); }

  @Scheduled(cron = "${boh.feed.cron}", zone = "${boh.feed.zone}")
  void daily() { run(Job.StartedBy.SCHEDULE); }

  private void run(Job.StartedBy by) {
    if (load.files().isEmpty()) jobs.run(Job.Kind.FEED, by, null, feed::run);
  }
}
