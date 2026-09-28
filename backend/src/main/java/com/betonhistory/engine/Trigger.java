package com.betonhistory.engine;

import java.util.function.Predicate;

/** What a run of games has to look like, from the team's side. */
public enum Trigger {
  W("won", "win", "wins", o -> o.result() == 'W'),
  D("drew", "draw", "draws", o -> o.result() == 'D'),
  L("lost", "loss", "losses", o -> o.result() == 'L'),
  U("did not lose", "unbeaten game", "unbeaten games", o -> o.result() != 'L'),
  N("did not win", "winless game", "winless games", o -> o.result() != 'W'),
  O("saw 3+ goals", "game with 3+ goals", "games with 3+ goals", o -> o.goals() > 2),
  S("saw 0 to 2 goals", "game with 0 to 2 goals", "games with 0 to 2 goals", o -> o.goals() < 3);

  private final String label;
  private final String one;
  private final String many;
  private final Predicate<Outcome> test;

  Trigger(String label, String one, String many, Predicate<Outcome> test) {
    this.label = label;
    this.one = one;
    this.many = many;
    this.test = test;
  }

  public String label() { return label; }
  public String one() { return one; }
  public String many() { return many; }
  public boolean test(Outcome o) { return test.test(o); }

  public static Trigger byId(String id) {
    for (Trigger t : values()) if (t.name().equals(id)) return t;
    throw new IllegalArgumentException("Unknown trigger " + id);
  }
}
