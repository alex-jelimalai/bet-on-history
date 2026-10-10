package com.betonhistory.data.feed;

import com.betonhistory.data.load.LoadProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Runs the season feed every day on boh.feed.cron, and once in the background
 * at start-up so a freshly started app is current. Only with boh.feed.enabled,
 * and never in a tools/load-data.sh run.
 */
@Component
@EnableScheduling
@ConditionalOnBooleanProperty("boh.feed.enabled")
class FeedSchedule {

  private final SeasonFeed feed;
  private final LoadProperties load;

  FeedSchedule(SeasonFeed feed, LoadProperties load) {
    this.feed = feed;
    this.load = load;
  }

  @EventListener(ApplicationReadyEvent.class)
  void atStartup() { Thread.ofVirtual().name("season-feed").start(this::daily); }

  @Scheduled(cron = "${boh.feed.cron}", zone = "${boh.feed.zone}")
  void daily() {
    if (load.files().isEmpty()) feed.run();
  }
}
