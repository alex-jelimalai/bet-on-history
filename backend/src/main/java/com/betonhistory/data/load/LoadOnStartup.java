package com.betonhistory.data.load;

import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

  private static final Logger log = LoggerFactory.getLogger(LoadOnStartup.class);

  private final LoadProperties props;
  private final SeasonLoader loader;
  private final ConfigurableApplicationContext context;

  public LoadOnStartup(LoadProperties props, SeasonLoader loader, ConfigurableApplicationContext context) {
    this.props = props;
    this.loader = loader;
    this.context = context;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (props.files().isEmpty()) return;
    int failed = 0;
    for (String f : props.files()) {
      try {
        log.info("LOADED {}", loader.load(Path.of(f)).describe());
      } catch (LoadException e) {
        failed++;
        log.error("FAILED {}", e.getMessage());
        e.problems().forEach(p -> log.error("FAILED   {}", p));
      } catch (RuntimeException e) {
        failed++;
        log.error("FAILED {}: {}", Path.of(f).getFileName(), e.toString());
      }
    }
    int code = failed == 0 ? 0 : 1;
    System.exit(SpringApplication.exit(context, () -> code));
  }
}
