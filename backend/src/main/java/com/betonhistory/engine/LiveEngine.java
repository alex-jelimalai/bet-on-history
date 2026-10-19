package com.betonhistory.engine;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Signals, the team radar and the next-alert search for live strategies.
 *
 * A signal for a game is only knowable once all of that team's earlier games
 * are over, in every competition. That is the live form of the no-lookahead
 * rule, and it is why a team's games outside the strategy's competitions still
 * gate its alerts.
 */
public final class LiveEngine {

  public enum State { UPCOMING, DUE, INPLAY, SETTLED }

  /** `meeting` is the side followed when two followed clubs meet, as for a backtest scope. */
  public record Strategy(long id, List<String> competitions, List<String> teams, List<Pattern> patterns,
                         boolean active, Instant since, Meeting meeting) {
    public Strategy(long id, List<String> competitions, List<String> teams, List<Pattern> patterns, boolean active, Instant since) {
      this(id, competitions, teams, patterns, active, since, Meeting.HOME);
    }
  }

  public record Signal(String id, long strategyId, int patternIndex, Pattern pattern, Team team, boolean home,
                       LiveGame game, Market market, double odds, double stake, Instant notifyAt, State state,
                       Boolean won, Double pl) {}

  public record Closest(int pattern, int need) {}

  /** `otherSide` when the next game is against another followed club and the strategy follows that club's side. */
  public record RadarRow(Team team, LiveGame next, LiveGame waits, List<Integer> fires, Closest closest, boolean otherSide) {}

  /** A past result, dated as the live calendar shows it. */
  public record FormLine(Outcome outcome, Instant kickoff) {}

  private static final Duration HORIZON = Duration.ofDays(28);

  private LiveEngine() {}

  /** Followed clubs that play in the strategy's competitions this live season. */
  public static List<String> liveTeams(FixtureBook book, LiveSeason season, Strategy st) {
    return st.teams().stream().distinct()
        .filter(t -> book.inScope(t, st.competitions(), season.sourceSeason())).toList();
  }

  public static List<Signal> signals(FixtureBook book, LiveSeason season, Strategy st, Instant clock, Duration lead) {
    List<Signal> out = new ArrayList<>();
    if (!st.active()) return out;
    Set<String> followed = Set.copyOf(st.competitions());
    List<String> teams = liveTeams(book, season, st);
    Set<String> chosen = Set.copyOf(teams);
    for (String code : teams) {
      List<Outcome> hist = new ArrayList<>();
      for (LiveGame g : season.teamGames(code)) {
        boolean home = g.home().code().equals(code);
        String opponent = home ? g.away().code() : g.home().code();
        if (g.kickoff().isAfter(st.since()) && followed.contains(g.competition())
            && st.meeting().follows(home, chosen.contains(opponent))) {
          for (int pi = 0; pi < st.patterns().size(); pi++) {
            Pattern p = st.patterns().get(pi);
            if (!p.on() || !p.fires(hist, home, g.neutral(), opponent)) continue;
            Market m = p.betType().market(home);
            Double odds = m.price(g.source());
            if (odds == null) continue;
            Instant notifyAt = g.kickoff().minus(lead);
            State state = g.settledAt(clock) ? State.SETTLED
                : !clock.isBefore(g.kickoff()) ? State.INPLAY
                : !clock.isBefore(notifyAt) ? State.DUE : State.UPCOMING;
            Boolean won = null;
            Double pl = null;
            if (state == State.SETTLED) {
              Settlement s = Settlement.of(g.source(), m, p.stake());
              won = s.won();
              pl = s.pl();
            }
            out.add(new Signal(st.id() + "|" + g.id() + "|" + code + "|" + p.id(), st.id(), pi, p,
                home ? g.home() : g.away(), home, g, m, odds, p.stake(), notifyAt, state, won, pl));
          }
        }
        if (!g.settledAt(clock)) break;
        hist.add(Outcome.of(g.source(), code));
      }
    }
    out.sort(Comparator.comparing(s -> s.game().kickoff()));
    return out;
  }

  /**
   * Per followed team: its next game in the strategy's competitions and how
   * close each pattern is to firing. When a game elsewhere comes first, the
   * trigger cannot be read until it finishes, so the row names it in `waits`.
   */
  public static List<RadarRow> radar(FixtureBook book, LiveSeason season, Strategy st, Instant clock) {
    Set<String> followed = Set.copyOf(st.competitions());
    List<String> teams = liveTeams(book, season, st);
    Set<String> chosen = Set.copyOf(teams);
    List<RadarRow> rows = new ArrayList<>();
    for (String code : teams) {
      List<Outcome> hist = new ArrayList<>();
      LiveGame next = null, waits = null;
      for (LiveGame g : season.teamGames(code)) {
        if (!g.settledAt(clock)) {
          if (followed.contains(g.competition())) {
            next = g;
            break;
          }
          if (waits == null) waits = g;
        } else if (waits == null) {
          hist.add(Outcome.of(g.source(), code));
        }
      }
      Team team = book.team(code);
      if (next == null || waits != null) {
        rows.add(new RadarRow(team, next, next == null ? null : waits, List.of(), null, false));
        continue;
      }
      boolean home = next.home().code().equals(code);
      String opponent = home ? next.away().code() : next.home().code();
      if (!st.meeting().follows(home, chosen.contains(opponent))) {
        rows.add(new RadarRow(team, next, null, List.of(), null, true));
        continue;
      }
      List<Integer> fires = new ArrayList<>();
      Closest closest = null;
      for (int pi = 0; pi < st.patterns().size(); pi++) {
        Pattern p = st.patterns().get(pi);
        if (!p.on()) continue;
        if (p.fires(hist, home, next.neutral(), opponent)) {
          fires.add(pi);
          continue;
        }
        if (!p.allows(home, next.neutral(), opponent)) continue;
        int need = p.n() - Math.min(p.n(), p.streak(hist));
        if (closest == null || need < closest.need()) closest = new Closest(pi, need);
      }
      rows.add(new RadarRow(team, next, null, fires, closest, false));
    }
    return rows;
  }

  /**
   * The team's last `n` results from before `game` that are known at `clock`,
   * in any competition, most recent first. A game counts only once it has
   * finished at the clock, so an upcoming game's form never shows a result
   * the clock has not reached. Like the manual form guide it reaches back into
   * earlier seasons, moved by the calendar's shift so the dates line up, which
   * gives a club's first games of the live season a form guide too.
   */
  public static List<FormLine> form(FixtureBook book, LiveSeason season, LiveGame game, String code, Instant clock, int n) {
    List<FormLine> out = new ArrayList<>(n);
    List<LiveGame> games = season.teamGames(code);
    for (int i = games.size() - 1; i >= 0 && out.size() < n; i--) {
      LiveGame g = games.get(i);
      if (g.kickoff().isBefore(game.kickoff()) && g.settledAt(clock)) out.add(new FormLine(Outcome.of(g.source(), code), g.kickoff()));
    }
    Instant start = season.first().minus(season.shift());
    List<Fixture> earlier = book.teamFixtures(code);
    for (int i = earlier.size() - 1; i >= 0 && out.size() < n; i--) {
      Fixture f = earlier.get(i);
      Instant kickoff = f.kickoff().plus(season.shift());
      if (f.played() && f.kickoff().isBefore(start) && !clock.isBefore(kickoff.plus(LiveSeason.MATCH_LENGTH))) {
        out.add(new FormLine(Outcome.of(f, code), kickoff));
      }
    }
    return out;
  }

  /**
   * Steps the clock from event to event (an alert window opening, or a
   * followed team's game finishing and unlocking its next trigger) until a
   * fresh alert window opens, within four weeks.
   */
  public static Optional<Instant> nextAlert(FixtureBook book, LiveSeason season, List<Strategy> strategies,
                                            Instant clock, Duration lead) {
    Instant limit = clock.plus(HORIZON), cur = clock;
    Set<String> teams = new LinkedHashSet<>();
    for (Strategy st : strategies) if (st.active()) teams.addAll(liveTeams(book, season, st));
    for (int guard = 0; guard < 500; guard++) {
      Instant t = null;
      for (Strategy st : strategies) {
        for (Signal s : signals(book, season, st, cur, lead)) {
          if (s.state() == State.UPCOMING && s.notifyAt().isAfter(cur) && (t == null || s.notifyAt().isBefore(t))) t = s.notifyAt();
        }
      }
      for (String code : teams) {
        for (LiveGame g : season.teamGames(code)) {
          if (g.finish().isAfter(cur)) {
            if (t == null || g.finish().isBefore(t)) t = g.finish();
            break;
          }
        }
      }
      if (t == null || t.isAfter(limit)) return Optional.empty();
      cur = t;
      for (Strategy st : strategies) {
        for (Signal s : signals(book, season, st, cur, lead)) {
          if (s.state() == State.DUE && s.notifyAt().isAfter(clock)) return Optional.of(cur);
        }
      }
    }
    return Optional.empty();
  }
}
