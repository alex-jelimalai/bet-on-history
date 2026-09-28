package com.betonhistory.data;

import com.betonhistory.config.BohProperties;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Runs the purge when started with boh.data.purge-synthetic=true (BOH_PURGE_SYNTHETIC=true). */
@Component
public class PurgeOnStartup implements ApplicationRunner {

  private final BohProperties props;
  private final DatasetPurger purger;

  public PurgeOnStartup(BohProperties props, DatasetPurger purger) {
    this.props = props;
    this.purger = purger;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (props.data().purgeSynthetic()) purger.purgeSynthetic();
  }
}
