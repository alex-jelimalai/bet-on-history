package com.betonhistory.engine;

import java.time.Instant;

/** A fixture on the live calendar. `kickoff` may be shifted from the source fixture's. */
public record LiveGame(String id, Fixture source, Instant kickoff, Instant finish) {
  public Team home() { return source.home(); }
  public Team away() { return source.away(); }
  public String competition() { return source.competition(); }
  public boolean neutral() { return source.neutral(); }

  /** Finished at `clock`, with a result to read. */
  public boolean settledAt(Instant clock) { return !clock.isBefore(finish) && source.played(); }
}
