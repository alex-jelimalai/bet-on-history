package com.betonhistory.admin.purge;

import com.betonhistory.admin.jobs.Job;
import com.betonhistory.admin.jobs.Jobs;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Component;

/** Runs the purge when started with boh.data.purge-synthetic=true (BOH_PURGE_SYNTHETIC=true). */
@Component
@ConditionalOnBooleanProperty("boh.data.purge-synthetic")
public class PurgeOnStartup implements ApplicationRunner {

  private final DatasetPurger purger;
  private final Jobs jobs;

  public PurgeOnStartup(DatasetPurger purger, Jobs jobs) {
    this.purger = purger;
    this.jobs = jobs;
  }

  @Override
  public void run(ApplicationArguments args) {
    jobs.run(Job.Kind.PURGE, Job.StartedBy.STARTUP, null, () -> DatasetPurger.report(purger.purgeSynthetic()));
  }
}
