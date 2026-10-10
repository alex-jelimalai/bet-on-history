package com.betonhistory.admin.load;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** @param files season files to load at start-up, after which the app exits. See tools/load-data.sh. */
@ConfigurationProperties("boh.load")
public record LoadProperties(List<String> files) {
  public LoadProperties {
    files = files == null ? List.of() : List.copyOf(files);
  }
}
