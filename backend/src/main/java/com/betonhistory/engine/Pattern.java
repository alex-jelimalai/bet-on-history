package com.betonhistory.engine;

import java.util.List;
import java.util.Objects;
import java.util.function.Function;

/**
 * After `n` consecutive games where the team matched `trigger`, if the next game
 * is at `venue` and not against a club in `exclude`, stake `stake` on `bet`. An
 * `n` of 0 is an empty run, which every game satisfies, so the pattern bets every
 * game and `trigger` plays no part. Fields are the wire ids so a pattern
 * round-trips through JSON and the database unchanged.
 */
public record Pattern(String id, boolean on, int n, String trigger, String venue, String bet, double stake,
                      List<String> exclude) {

  public static final int MAX_RUN = 8;

  /* Strategies saved before exclusions existed have no `exclude` in their JSON. */
  public Pattern {
    exclude = exclude == null ? List.of() : exclude.stream().filter(Objects::nonNull).distinct().toList();
  }

  public Pattern(String id, boolean on, int n, String trigger, String venue, String bet, double stake) {
    this(id, on, n, trigger, venue, bet, stake, List.of());
  }

  public record Preset(String name, String hint, int n, String trigger, String venue, String bet) {}

  public static final List<Preset> PRESETS = List.of(
      new Preset("Ride the streak", "Back a team after 2 straight wins", 2, "W", "any", "win"),
      new Preset("Fade the winner", "Bet against a team after a win", 1, "W", "any", "lose"),
      new Preset("Bounce back", "Back a team after 2 straight losses", 2, "L", "any", "win"),
      new Preset("Home fortress", "Win or draw at home after 3 unbeaten", 3, "U", "home", "windraw"),
      new Preset("Draw magnet", "Back the draw after 2 draws", 2, "D", "any", "draw"),
      new Preset("Tight games", "Under 2.5 after 3 low-scoring games", 3, "S", "any", "under"),
      new Preset("Every game", "Back the team in every game, as a baseline", 0, "W", "any", "win"));

  public Trigger triggerType() { return Trigger.byId(trigger); }
  public Venue venueType() { return Venue.byId(venue); }
  public BetType betType() { return BetType.byId(bet); }

  public boolean everyGame() { return n == 0; }

  public Pattern switchedOn() { return new Pattern(id, true, n, trigger, venue, bet, stake, exclude); }

  /**
   * Whether the pattern may bet this game at all, before any run is read. A final
   * is at a neutral ground, so only a pattern for either venue can pick it. An
   * excluded opponent only rules out the bet: the game still counts towards the
   * team's runs, which callers build separately.
   */
  public boolean allows(boolean home, boolean neutral, String opponent) {
    Venue v = venueType();
    if (neutral && v != Venue.ANY) return false;
    if (v == Venue.HOME && !home) return false;
    if (v == Venue.AWAY && home) return false;
    return !exclude.contains(opponent);
  }

  /** `hist` is oldest first and holds only games already finished. */
  public boolean fires(List<Outcome> hist, boolean home, boolean neutral, String opponent) {
    if (!allows(home, neutral, opponent)) return false;
    if (hist.size() < n) return false;
    Trigger t = triggerType();
    for (int i = hist.size() - n; i < hist.size(); i++) if (!t.test(hist.get(i))) return false;
    return true;
  }

  /** How many trailing games already satisfy the trigger, for "needs 1 more win" hints. */
  public int streak(List<Outcome> hist) {
    Trigger t = triggerType();
    int k = 0;
    for (int i = hist.size() - 1; i >= 0 && t.test(hist.get(i)); i--) k++;
    return k;
  }

  /** `teamName` turns an excluded club's code into the name to show. */
  public String describe(Function<String, String> teamName) {
    Trigger t = triggerType();
    String after = everyGame() ? "Every game" : n == 1 ? "After a " + t.one() : "After " + n + " " + t.many() + " in a row";
    Venue v = venueType();
    String venueText = v == Venue.HOME ? ", home games only" : v == Venue.AWAY ? ", away games only" : "";
    String notAgainst = exclude.isEmpty() ? "" : ", not against " + and(exclude.stream().map(teamName).toList());
    return after + ", bet on " + betType().label() + venueText + notAgainst;
  }

  private static String and(List<String> names) {
    if (names.size() == 1) return names.get(0);
    return String.join(", ", names.subList(0, names.size() - 1)) + " and " + names.get(names.size() - 1);
  }
}
