package com.betonhistory.engine;

import java.text.Collator;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Every fixture of one dataset, indexed for the engine, with the pre-match
 * features each fixture had before kick-off.
 *
 * Features are computed from earlier fixtures in the same season only, and a
 * fixture sees only games that kicked off strictly before it: games sharing a
 * kick-off time never see each other. That is the no-lookahead rule that stops
 * a pattern reading the result it is betting on.
 *
 * Form (last results, form points, rest days, first meeting) counts every
 * competition; games played, points per game and table position belong to the
 * fixture's own competition, and a knockout tie has no table position.
 */
public final class FixtureBook {

  /** A club taking part in a competition in a season, with its European group if any. */
  public record Entrant(Team team, String groupLabel) {}

  public record SidePre(int played, double ppg, Integer position, int formPoints, int restDays) {}

  public record Pre(SidePre home, SidePre away, String homeFirstMeeting) {}

  private static final Duration DAY = Duration.ofDays(1);
  private static final Comparator<Fixture> CHRONOLOGICAL =
      Comparator.comparing(Fixture::kickoff).thenComparingLong(Fixture::id);

  private final List<Fixture> all;
  private final Map<Long, Fixture> byId = new HashMap<>();
  private final Map<String, List<Fixture>> byTeam = new HashMap<>();
  private final Map<String, List<Fixture>> byCompSeason = new HashMap<>();
  private final Map<String, List<Entrant>> entrants;
  private final Map<String, Set<String>> entrantCodes = new HashMap<>();
  private final Map<String, Team> teams = new HashMap<>();
  private final Map<Long, Pre> pre = new HashMap<>();
  private final List<String> seasons;

  /**
   * @param fixtures every fixture of the dataset, any order
   * @param entrants "competition|season" to its clubs, in display order
   * @param seasons  season labels, oldest first
   */
  public FixtureBook(List<Fixture> fixtures, Map<String, List<Entrant>> entrants, List<String> seasons) {
    List<Fixture> sorted = new ArrayList<>(fixtures);
    sorted.sort(CHRONOLOGICAL);
    this.all = Collections.unmodifiableList(sorted);
    this.entrants = entrants;
    this.seasons = List.copyOf(seasons);
    for (Fixture f : sorted) {
      byId.put(f.id(), f);
      byTeam.computeIfAbsent(f.home().code(), k -> new ArrayList<>()).add(f);
      byTeam.computeIfAbsent(f.away().code(), k -> new ArrayList<>()).add(f);
      byCompSeason.computeIfAbsent(key(f.competition(), f.season()), k -> new ArrayList<>()).add(f);
      teams.putIfAbsent(f.home().code(), f.home());
      teams.putIfAbsent(f.away().code(), f.away());
    }
    entrants.forEach((k, list) -> {
      Set<String> codes = new LinkedHashSet<>();
      list.forEach(e -> {
        codes.add(e.team().code());
        teams.putIfAbsent(e.team().code(), e.team());
      });
      entrantCodes.put(k, codes);
    });
    Map<String, List<Fixture>> bySeason = new LinkedHashMap<>();
    for (Fixture f : sorted) bySeason.computeIfAbsent(f.season(), k -> new ArrayList<>()).add(f);
    bySeason.values().forEach(this::computeFeatures);
  }

  public static String key(String competition, String season) { return competition + "|" + season; }

  public List<Fixture> all() { return all; }
  public List<String> seasons() { return seasons; }
  public Fixture fixture(long id) { return byId.get(id); }
  public Team team(String code) { return teams.get(code); }
  public Pre pre(long fixtureId) { return pre.get(fixtureId); }

  /** Every fixture the team played or will play, any competition, oldest first. */
  public List<Fixture> teamFixtures(String teamCode) { return byTeam.getOrDefault(teamCode, List.of()); }

  public List<Fixture> competitionFixtures(String competition, String season) {
    return byCompSeason.getOrDefault(key(competition, season), List.of());
  }

  public List<Entrant> entrants(String competition, String season) {
    return entrants.getOrDefault(key(competition, season), List.of());
  }

  /** Does the team play in any of these competitions that season? */
  public boolean inScope(String teamCode, List<String> competitions, String season) {
    for (String c : competitions) {
      Set<String> codes = entrantCodes.get(key(c, season));
      if (codes != null && codes.contains(teamCode)) return true;
    }
    return false;
  }

  public List<String> scopeTeams(Scope scope) {
    return scope.teams().stream().distinct()
        .filter(t -> inScope(t, scope.competitions(), scope.season())).toList();
  }

  /** Every game in the chosen competitions involving a chosen team, in date order. */
  public List<Fixture> scopeFixtures(Scope scope) {
    Set<String> picked = Set.copyOf(scope.teams());
    List<Fixture> out = new ArrayList<>();
    for (String c : new LinkedHashSet<>(scope.competitions())) {
      for (Fixture f : competitionFixtures(c, scope.season())) {
        if (picked.contains(f.home().code()) || picked.contains(f.away().code())) out.add(f);
      }
    }
    out.sort(CHRONOLOGICAL);
    return out;
  }

  /**
   * The team's last `n` played games before `before`, in any competition, most
   * recent first. Crosses season boundaries on purpose, so a club's first game
   * of a season still has a form guide.
   */
  public List<Outcome> lastN(String teamCode, Instant before, int n) {
    List<Fixture> list = teamFixtures(teamCode);
    List<Outcome> out = new ArrayList<>(n);
    for (int i = list.size() - 1; i >= 0 && out.size() < n; i--) {
      Fixture f = list.get(i);
      if (f.played() && f.kickoff().isBefore(before)) out.add(Outcome.of(f, teamCode));
    }
    return out;
  }

  /* ---------------------------------------------------------------- features */

  private static final class Form {
    final List<Integer> points = new ArrayList<>();
    Instant last;
    final Map<String, String> met = new HashMap<>();
  }

  private static final class Rec {
    int played, points, goalsFor, goalsAgainst;
  }

  private void computeFeatures(List<Fixture> season) {
    Map<String, Form> form = new HashMap<>();
    Map<String, Map<String, Rec>> rec = new HashMap<>();
    Map<String, List<Team>> tables = new HashMap<>();
    String label = season.get(0).season();
    entrants.forEach((k, list) -> {
      if (!k.endsWith("|" + label)) return;
      for (Entrant e : list) {
        tables.computeIfAbsent(k, x -> new ArrayList<>()).add(e.team());
        if (e.groupLabel() != null) tables.computeIfAbsent(k + "|" + e.groupLabel(), x -> new ArrayList<>()).add(e.team());
      }
    });

    int i = 0;
    while (i < season.size()) {
      int j = i;
      Instant kickoff = season.get(i).kickoff();
      while (j < season.size() && season.get(j).kickoff().equals(kickoff)) j++;
      List<Fixture> slot = season.subList(i, j);
      for (Fixture f : slot) {
        Form hf = form.computeIfAbsent(f.home().code(), k -> new Form());
        Form af = form.computeIfAbsent(f.away().code(), k -> new Form());
        Map<String, Rec> comp = rec.computeIfAbsent(f.competition(), k -> new HashMap<>());
        List<Team> table = f.tableKey() == null ? null : tables.get(f.tableKey());
        pre.put(f.id(), new Pre(
            side(f, f.home(), hf, comp, table),
            side(f, f.away(), af, comp, table),
            hf.met.getOrDefault(f.away().code(), "none")));
      }
      for (Fixture f : slot) {
        if (!f.played()) continue;
        Map<String, Rec> comp = rec.get(f.competition());
        apply(f, Outcome.of(f, f.home().code()), form.get(f.home().code()), comp.computeIfAbsent(f.home().code(), k -> new Rec()));
        apply(f, Outcome.of(f, f.away().code()), form.get(f.away().code()), comp.computeIfAbsent(f.away().code(), k -> new Rec()));
      }
      i = j;
    }
  }

  private static SidePre side(Fixture f, Team team, Form form, Map<String, Rec> comp, List<Team> table) {
    Rec r = comp.get(team.code());
    int played = r == null ? 0 : r.played;
    double ppg = played == 0 ? 0 : Money.round2((double) r.points / played);
    List<Integer> pts = form.points;
    int formPoints = 0;
    for (int k = Math.max(0, pts.size() - 5); k < pts.size(); k++) formPoints += pts.get(k);
    int rest = form.last == null ? 7
        : (int) Math.min(21, Math.round((double) Duration.between(form.last, f.kickoff()).toMillis() / DAY.toMillis()));
    return new SidePre(played, ppg, table == null ? null : position(team, table, comp), formPoints, rest);
  }

  private static final Collator NAMES = Collator.getInstance(Locale.ENGLISH);

  private static Integer position(Team team, List<Team> table, Map<String, Rec> comp) {
    Rec none = new Rec();
    List<Team> order = new ArrayList<>(table);
    order.sort((a, b) -> {
      Rec ra = comp.getOrDefault(a.code(), none), rb = comp.getOrDefault(b.code(), none);
      int c = Integer.compare(rb.points, ra.points);
      if (c != 0) return c;
      c = Integer.compare(rb.goalsFor - rb.goalsAgainst, ra.goalsFor - ra.goalsAgainst);
      return c != 0 ? c : NAMES.compare(a.name(), b.name());
    });
    for (int k = 0; k < order.size(); k++) if (order.get(k).code().equals(team.code())) return k + 1;
    return null;
  }

  private static void apply(Fixture f, Outcome o, Form form, Rec r) {
    r.played++;
    r.points += o.points();
    r.goalsFor += o.goalsFor();
    r.goalsAgainst += o.goalsAgainst();
    form.points.add(o.points());
    if (form.points.size() > 10) form.points.remove(0);
    form.last = f.kickoff();
    form.met.putIfAbsent(o.opponent().code(), switch (o.result()) {
      case 'W' -> "won";
      case 'D' -> "drew";
      default -> "lost";
    });
  }
}
