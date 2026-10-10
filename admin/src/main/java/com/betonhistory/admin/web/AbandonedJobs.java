package com.betonhistory.admin.web;

import com.betonhistory.admin.jobs.Jobs;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Closes jobs a stopped admin app left running. Only in the long-running app
 * with its pages: a command-line run (which has no web server) starting up
 * while it works must not mark its jobs as failed.
 */
@Component
@ConditionalOnWebApplication
class AbandonedJobs {

  private final Jobs jobs;

  AbandonedJobs(Jobs jobs) { this.jobs = jobs; }

  /* Before the runners and the start-up feed, so only truly abandoned jobs are closed. */
  @EventListener(ApplicationStartedEvent.class)
  void close() { jobs.closeAbandoned(); }
}
