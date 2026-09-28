package com.betonhistory.strategy;

import com.betonhistory.engine.LiveEngine;
import com.betonhistory.engine.Pattern;
import java.time.Instant;
import java.util.List;

public record LiveStrategyRecord(long id, Long savedStrategyId, String name, List<String> competitions,
                                 List<String> teams, List<Pattern> patterns, boolean active, Instant since) {

  public LiveEngine.Strategy engine() {
    return new LiveEngine.Strategy(id, competitions, teams, patterns, active, since);
  }
}
