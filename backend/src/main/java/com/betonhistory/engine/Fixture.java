package com.betonhistory.engine;

import java.time.Instant;

/**
 * One game. Goals are null until it has been played. `firstLegId`, `tieWinner`
 * and `decidedBy` are only set on knockout second legs and finals.
 */
public record Fixture(
    long id, String competition, String season, Stage stage, int round, String groupLabel, Integer leg,
    boolean neutral, Instant kickoff, Team home, Team away, Integer homeGoals, Integer awayGoals, Odds odds,
    Long firstLegId, Team tieWinner, String decidedBy) {

  public boolean played() { return homeGoals != null && awayGoals != null; }

  public boolean involves(String teamCode) {
    return home.code().equals(teamCode) || away.code().equals(teamCode);
  }

  /** Where a table applies: the league, the European group, or null for a knockout tie. */
  public String tableKey() {
    if (stage == Stage.LEAGUE) return competition + "|" + season;
    if (stage == Stage.GROUP) return competition + "|" + season + "|" + groupLabel;
    return null;
  }

  public String roundLabel() {
    return switch (stage) {
      case LEAGUE -> "Matchweek " + round;
      case GROUP -> "Group " + groupLabel + ", matchday " + round;
      case FINAL -> "Final";
      default -> stage.label() + (leg != null && leg == 1 ? ", first leg" : ", second leg");
    };
  }
}
