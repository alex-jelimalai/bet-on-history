package com.betonhistory.strategy;

import com.betonhistory.engine.LiveEngine;
import com.betonhistory.engine.Meeting;
import com.betonhistory.engine.Pattern;
import java.time.Instant;
import java.util.List;

/** `meeting` is the side followed when two followed clubs meet, stored as its wire id. */
public record LiveStrategyRecord(long id, Long savedStrategyId, String name, List<String> competitions,
                                 List<String> teams, String meeting, List<Pattern> patterns, boolean active, Instant since) {

  public LiveEngine.Strategy engine() {
    return new LiveEngine.Strategy(id, competitions, teams, patterns, active, since, Meeting.byId(meeting));
  }
}
