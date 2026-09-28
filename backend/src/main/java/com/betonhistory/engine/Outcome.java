package com.betonhistory.engine;

/** A played fixture seen from one team's side. */
public record Outcome(Fixture fixture, boolean home, Team opponent, int goalsFor, int goalsAgainst) {

  public static Outcome of(Fixture f, String teamCode) {
    boolean home = f.home().code().equals(teamCode);
    return new Outcome(f, home, home ? f.away() : f.home(),
        home ? f.homeGoals() : f.awayGoals(), home ? f.awayGoals() : f.homeGoals());
  }

  public char result() { return goalsFor > goalsAgainst ? 'W' : goalsFor == goalsAgainst ? 'D' : 'L'; }

  public int points() { return goalsFor > goalsAgainst ? 3 : goalsFor == goalsAgainst ? 1 : 0; }

  public int goals() { return goalsFor + goalsAgainst; }
}
