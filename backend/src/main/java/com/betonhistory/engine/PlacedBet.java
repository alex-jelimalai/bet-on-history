package com.betonhistory.engine;

/** A bet a pattern placed, settled. `pattern` indexes the request's pattern list. */
public record PlacedBet(Fixture fixture, Team team, boolean home, int pattern, String patternId, Settlement settlement) {
  public double stake() { return settlement.stake(); }
  public double odds() { return settlement.odds(); }
  public boolean won() { return settlement.won(); }
  public double pl() { return settlement.pl(); }
}
