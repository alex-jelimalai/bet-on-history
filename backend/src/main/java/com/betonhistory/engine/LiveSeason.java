package com.betonhistory.engine;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The calendar the live alerts watch.
 *
 * With real data it is the latest season as stored, and a game has a result
 * only once one is loaded. With synthetic data there is no real upcoming
 * fixture list, so the latest synthetic season is slid forward in whole weeks
 * until today sits a few weeks in. Whole weeks keep every weekday intact, and
 * results of games after the clock exist but are never shown before full time.
 */
public final class LiveSeason {

  public static final Duration MATCH_LENGTH = Duration.ofHours(2);
  private static final Duration WEEK = Duration.ofDays(7);
  private static final Duration LEAD_IN = Duration.ofDays(45);

  private final String label;
  private final String sourceSeason;
  private final boolean synthetic;
  private final Duration shift;
  private final List<LiveGame> games;
  private final Map<String, LiveGame> byId = new HashMap<>();
  private final Map<String, List<LiveGame>> byTeam = new HashMap<>();

  private LiveSeason(String label, String sourceSeason, boolean synthetic, Duration shift, List<LiveGame> games) {
    this.label = label;
    this.sourceSeason = sourceSeason;
    this.synthetic = synthetic;
    this.shift = shift;
    this.games = games;
    for (LiveGame g : games) {
      byId.put(g.id(), g);
      byTeam.computeIfAbsent(g.home().code(), k -> new ArrayList<>()).add(g);
      byTeam.computeIfAbsent(g.away().code(), k -> new ArrayList<>()).add(g);
    }
  }

  public static LiveSeason replay(FixtureBook book, Instant now) {
    String source = book.seasons().get(book.seasons().size() - 1);
    List<Fixture> src = book.all().stream().filter(f -> f.season().equals(source)).toList();
    Instant start = src.get(0).kickoff();
    Instant target = now.truncatedTo(ChronoUnit.DAYS).minus(LEAD_IN);
    long weeks = Math.round((double) Duration.between(start, target).toMillis() / WEEK.toMillis());
    Duration shift = WEEK.multipliedBy(weeks);
    List<LiveGame> games = src.stream().map(f -> {
      Instant ko = f.kickoff().plus(shift);
      return new LiveGame("L" + f.id(), f, ko, ko.plus(MATCH_LENGTH));
    }).sorted(Comparator.comparing(LiveGame::kickoff)).toList();
    int y = games.get(0).kickoff().atZone(ZoneOffset.UTC).getYear();
    return new LiveSeason(y + "/" + String.format("%02d", (y + 1) % 100), source, true, shift, games);
  }

  public static LiveSeason real(FixtureBook book) {
    String source = book.seasons().get(book.seasons().size() - 1);
    List<LiveGame> games = book.all().stream().filter(f -> f.season().equals(source))
        .map(f -> new LiveGame("L" + f.id(), f, f.kickoff(), f.kickoff().plus(MATCH_LENGTH))).toList();
    return new LiveSeason(source, source, false, Duration.ZERO, games);
  }

  public String label() { return label; }
  /** The stored season whose entrants and fixtures this calendar uses. */
  public String sourceSeason() { return sourceSeason; }
  public boolean synthetic() { return synthetic; }
  /** How far the calendar is moved from the stored dates: whole weeks for a replay, zero for real data. */
  public Duration shift() { return shift; }
  public List<LiveGame> games() { return games; }
  public LiveGame game(String id) { return byId.get(id); }
  public List<LiveGame> teamGames(String code) { return byTeam.getOrDefault(code, List.of()); }
  public Instant first() { return games.get(0).kickoff(); }
  public Instant last() { return games.get(games.size() - 1).kickoff(); }

  public int week(Instant clock) {
    return (int) Math.max(0, Math.floorDiv(Duration.between(first(), clock).toMillis(), WEEK.toMillis()) + 1);
  }
}
