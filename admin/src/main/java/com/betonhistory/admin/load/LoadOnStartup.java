package com.betonhistory.admin.load;

import com.betonhistory.admin.jobs.Job;
import com.betonhistory.admin.jobs.Jobs;
import java.nio.file.Path;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * When started with boh.load.files, loads each file in its own transaction,
 * logs one line per file, and exits: 0 if every file loaded, 1 otherwise.
 * tools/load-data.sh is the way to run it.
 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
public class LoadOnStartup implements ApplicationRunner {

  private final LoadProperties props;
  private final SeasonFileLoads loads;
  private final Jobs jobs;
  private final ConfigurableApplicationContext context;

  public LoadOnStartup(LoadProperties props, SeasonFileLoads loads, Jobs jobs, ConfigurableApplicationContext context) {
    this.props = props;
    this.loads = loads;
    this.jobs = jobs;
    this.context = context;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (props.files().isEmpty()) return;
    var items = props.files().stream().map(f -> SeasonFileLoads.Item.path(Path.of(f))).toList();
    Job.Result r = jobs.run(Job.Kind.LOAD, Job.StartedBy.COMMAND, null, () -> loads.load(items));
    int code = r.outcome() == Job.Outcome.OK ? 0 : 1;
    System.exit(SpringApplication.exit(context, () -> code));
  }
}
