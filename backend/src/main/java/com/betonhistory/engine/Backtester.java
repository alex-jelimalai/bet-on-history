package com.betonhistory.engine;

import java.text.Collator;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Runs patterns over a season. A trigger reads every game the team played that
 * season in any competition; a bet is only placed when the next game is in one
 * of the scope's competitions. A game with no result or no price for the
 * market is never bet on. When two chosen teams meet, only the side the scope's
 * `meeting` names is bet on; the other side's run still counts the game.
 */
public final class Backtester {

  private static final Collator NAMES = Collator.getInstance(Locale.ENGLISH);

  private Backtester() {}

  public static List<PlacedBet> run(FixtureBook book, Scope scope, List<Pattern> patterns) {
    Set<String> betOn = Set.copyOf(scope.competitions());
    List<String> teams = book.scopeTeams(scope);
    Set<String> chosen = Set.copyOf(teams);
    Meeting meeting = scope.meetingSide();
    List<PlacedBet> bets = new ArrayList<>();
    for (String code : teams) {
      List<Outcome> hist = new ArrayList<>();
      for (Fixture f : book.teamFixtures(code)) {
        if (!f.season().equals(scope.season()) || !f.played()) continue;
        boolean home = f.home().code().equals(code);
        String opponent = home ? f.away().code() : f.home().code();
        if (betOn.contains(f.competition()) && meeting.follows(home, chosen.contains(opponent))) {
          for (int pi = 0; pi < patterns.size(); pi++) {
            Pattern p = patterns.get(pi);
            if (!p.on() || !p.fires(hist, home, f.neutral(), opponent)) continue;
            Market m = p.betType().market(home);
            if (m.price(f) == null) continue;
            bets.add(new PlacedBet(f, home ? f.home() : f.away(), home, pi, p.id(), Settlement.of(f, m, p.stake())));
          }
        }
        hist.add(Outcome.of(f, code));
      }
    }
    bets.sort(Comparator.comparing((PlacedBet b) -> b.fixture().kickoff())
        .thenComparing((a, b) -> NAMES.compare(a.team().name(), b.team().name()))
        .thenComparingInt(PlacedBet::pattern));
    return bets;
  }

  /** How many bets each pattern would place on its own, switched on. */
  public static int[] fires(FixtureBook book, Scope scope, List<Pattern> patterns) {
    int[] out = new int[patterns.size()];
    for (int i = 0; i < patterns.size(); i++) out[i] = run(book, scope, List.of(patterns.get(i).switchedOn())).size();
    return out;
  }
}
