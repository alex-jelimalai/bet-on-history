package com.betonhistory.engine;

import java.util.List;

/**
 * What to bet on. `competitions` limits where bets go and nothing else: a
 * team's history always reads every competition it plays in. `meeting` is the
 * side followed when two chosen teams play each other, `home` unless set, and
 * is kept as its wire id so a scope round-trips through JSON unchanged.
 */
public record Scope(List<String> competitions, String season, List<String> teams, String meeting) {

  public Scope {
    meeting = meeting == null ? Meeting.HOME.id() : meeting;
  }

  public Scope(List<String> competitions, String season, List<String> teams) {
    this(competitions, season, teams, null);
  }

  public Meeting meetingSide() { return Meeting.byId(meeting); }
}
