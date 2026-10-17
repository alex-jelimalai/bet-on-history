package com.betonhistory.data.load;

import java.nio.file.Path;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/**
 * Writes one season file into the real dataset, in one transaction. Loading
 * the same league and season again replaces it: games are matched on club
 * pair, so a game keeps its id (live signals are keyed by it), its score and
 * prices are updated, and games no longer in the file are removed.
 *
 * {@link #refresh} is the scheduled import's gentler version; see there.
 *
 * Not a component: only the admin app declares one, so the web app, which
 * shares this library for the schema, has no way to write football data.
 * Every write bumps {@link DataVersion}, which is how web instances notice.
 */
public class SeasonLoader {

  public static final String DATASET_CODE = "history";
  static final String DATASET_NAME = "Historical results";
  static final String DATASET_DESCRIPTION = "Match results and bookmaker prices loaded from season files.";

  private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
  /* How long a refresh keeps a game that kicked off but has no result. Past
     that it was most likely postponed, and it returns when rescheduled. */
  static final Duration AWAITING_RESULT = Duration.ofDays(14);

  public record Result(String file, String competition, String competitionName, String season, int clubs, int games,
      int played, int added, int updated, int removed, int kept, Map<String, Integer> priced, LocalDate from,
      LocalDate to, List<String> warnings) {

    public String describe() {
      String prices = priced.isEmpty() ? "none"
          : priced.entrySet().stream().map(e -> e.getKey() + " " + e.getValue()).collect(Collectors.joining(", "));
      return file + " -> " + competitionName + " (" + competition + ") " + season + ": " + games + " games, " + played
          + " played, " + clubs + " clubs, " + from.format(DAY) + " to " + to.format(DAY) + ". " + added + " added, "
          + updated + " updated, " + removed + " removed" + (kept == 0 ? "" : ", " + kept + " kept awaiting results")
          + ". Prices: " + prices + "."
          + (warnings.isEmpty() ? "" : " Note: " + String.join("; ", warnings) + ".");
    }
  }

  private final JdbcClient jdbc;
  private final Map<String, League> leagues;

  public SeasonLoader(JdbcClient jdbc) {
    this.jdbc = jdbc;
    this.leagues = League.registry();
  }

  @Transactional
  public Result load(Path file) {
    MatchFile.Name name = MatchFile.name(file);
    return write(MatchFile.read(file, league(name)), null);
  }

  /** A season file that arrived as bytes, such as an upload. `fileName` is only a name, never opened as a path. */
  @Transactional
  public Result load(String fileName, byte[] bytes) {
    MatchFile.Name name = MatchFile.name(fileName);
    return write(MatchFile.read(name, league(name), bytes), null);
  }

  private League league(MatchFile.Name name) {
    League league = leagues.get(name.league());
    if (league == null) {
      throw new LoadException(name.file() + ": unknown league '" + name.league() + "'. Add it to " + League.REGISTRY
          + " (known: " + String.join(", ", leagues.keySet()) + ")");
    }
    return league;
  }

  /**
   * Writes a league season fetched from the feed. The feed's files only add
   * up to the whole season when both arrived intact, so unlike {@link #load}
   * this never removes a game that has a result: if one is missing, nothing
   * changes. A game that kicked off without a result yet stays too, for up to
   * {@link #AWAITING_RESULT}, because dropping it would let live alerts fire
   * on form that is missing that game.
   */
  @Transactional
  public Result refresh(MatchFile mf, Instant now) {
    if (mf.matches().isEmpty()) throw new LoadException(mf.name().file() + ": no games found");
    return write(mf, now);
  }

  /** @param now null to replace the season outright; otherwise the refresh rules above */
  private Result write(MatchFile mf, Instant now) {
    MatchFile.Name name = mf.name();
    League league = mf.league();
    List<MatchFile.Match> matches = mf.matches();
    LocalDate from = matches.stream().map(MatchFile.Match::date).min(LocalDate::compareTo).orElseThrow();
    LocalDate to = matches.stream().map(MatchFile.Match::date).max(LocalDate::compareTo).orElseThrow();

    long dataset = dataset();
    long competition = competition(dataset, league);
    long season = season(dataset, name.season(), from, to);
    Map<String, Long> clubs = clubs(dataset, league, matches);
    entries(dataset, competition, season, clubs);

    Map<String, Stored> existing = new HashMap<>();
    jdbc.sql("""
            SELECT id, external_ref, home_goals IS NOT NULL AS played, kickoff FROM fixture
            WHERE competition_id = :c AND season_id = :s""")
        .param("c", competition).param("s", season)
        .query((ResultSet rs) -> {
          existing.put(rs.getString("external_ref"),
              new Stored(rs.getLong("id"), rs.getBoolean("played"), rs.getTimestamp("kickoff").toInstant()));
        });
    /* A game's reference: league, season and the pairing, plus the meeting
       number from the second meeting on, so the first keeps the reference
       seasons loaded before play-offs were allowed. */
    Map<String, MatchFile.Match> incoming = new LinkedHashMap<>();
    for (MatchFile.Match m : matches) {
      incoming.put(league.code() + ":" + name.season() + ":" + MatchFile.teamCode(m.home()) + ":"
          + MatchFile.teamCode(m.away()) + (m.meeting() > 1 ? ":" + m.meeting() : ""), m);
    }

    int kept = 0;
    if (now != null) {
      long lost = existing.entrySet().stream().filter(e -> e.getValue().played())
          .filter(e -> !incoming.containsKey(e.getKey()) || !incoming.get(e.getKey()).played()).count();
      if (lost > 0) {
        throw new LoadException(name.file() + ": " + lost + (lost == 1 ? " game" : " games")
            + " would lose a stored result, so nothing was changed. If that is intended, load the season file by hand.");
      }
      Instant oldest = now.minus(AWAITING_RESULT);
      List<String> awaiting = existing.entrySet().stream()
          .filter(e -> !incoming.containsKey(e.getKey()))
          .filter(e -> !e.getValue().kickoff().isAfter(now) && e.getValue().kickoff().isAfter(oldest))
          .map(Map.Entry::getKey).toList();
      awaiting.forEach(existing::remove);
      kept = awaiting.size();
    }

    int added = 0;
    int updated = 0;
    Map<String, Integer> priced = new TreeMap<>();
    for (var in : incoming.entrySet()) {
      MatchFile.Match m = in.getValue();
      String ref = in.getKey();
      String homeCode = MatchFile.teamCode(m.home());
      String awayCode = MatchFile.teamCode(m.away());
      Stored was = existing.remove(ref);
      Long id = was == null ? null : was.id();
      if (id == null) {
        id = jdbc.sql("""
                INSERT INTO fixture (dataset_id, competition_id, season_id, stage, round, kickoff, home_team_id,
                                     away_team_id, home_goals, away_goals, external_ref)
                VALUES (:d, :c, :s, 'LEAGUE', :round, :kickoff, :home, :away, :hg, :ag, :ref)
                RETURNING id""")
            .param("d", dataset).param("c", competition).param("s", season).param("round", m.round())
            .param("kickoff", Timestamp.from(m.kickoff())).param("home", clubs.get(homeCode))
            .param("away", clubs.get(awayCode)).param("hg", m.homeGoals()).param("ag", m.awayGoals()).param("ref", ref)
            .query(Long.class).single();
        added++;
      } else {
        jdbc.sql("""
                UPDATE fixture SET round = :round, kickoff = :kickoff, home_goals = :hg, away_goals = :ag
                WHERE id = :id""")
            .param("round", m.round()).param("kickoff", Timestamp.from(m.kickoff()))
            .param("hg", m.homeGoals()).param("ag", m.awayGoals()).param("id", id)
            .update();
        jdbc.sql("DELETE FROM fixture_odds WHERE fixture_id = :id").param("id", id).update();
        updated++;
      }
      for (var e : m.prices().entrySet()) {
        MatchFile.Prices p = e.getValue();
        jdbc.sql("""
                INSERT INTO fixture_odds (fixture_id, source, home, draw, away, over25, under25)
                VALUES (:f, :src, :h, :d, :a, :o, :u)""")
            .param("f", id).param("src", e.getKey()).param("h", p.home()).param("d", p.draw()).param("a", p.away())
            .param("o", p.over25()).param("u", p.under25())
            .update();
        priced.merge(e.getKey(), 1, Integer::sum);
      }
    }

    int removed = existing.isEmpty() ? 0 : jdbc.sql("DELETE FROM fixture WHERE id IN (:ids)")
        .param("ids", existing.values().stream().map(Stored::id).toList()).update();

    DataVersion.bump(jdbc);
    Map<String, Integer> ordered = new LinkedHashMap<>();
    MatchFile.sources().forEach(s -> { if (priced.containsKey(s)) ordered.put(s, priced.get(s)); });
    priced.forEach(ordered::putIfAbsent);
    return new Result(name.file(), league.code(), league.name(), name.season(), clubs.size(), matches.size(),
        (int) matches.stream().filter(MatchFile.Match::played).count(), added, updated, removed, kept, ordered, from, to,
        mf.warnings());
  }

  private record Stored(long id, boolean played, Instant kickoff) {}

  private long dataset() {
    return jdbc.sql("""
            INSERT INTO dataset (code, name, synthetic, description) VALUES (:code, :name, false, :description)
            ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code
            RETURNING id""")
        .param("code", DATASET_CODE).param("name", DATASET_NAME).param("description", DATASET_DESCRIPTION)
        .query(Long.class).single();
  }

  private long competition(long dataset, League l) {
    return jdbc.sql("""
            INSERT INTO competition (dataset_id, code, name, kind, country, country_code, short_name, sort_order)
            VALUES (:d, :code, :name, 'LEAGUE', :country, :cc, :short, :sort)
            ON CONFLICT (dataset_id, code) DO UPDATE SET name = EXCLUDED.name, country = EXCLUDED.country,
              country_code = EXCLUDED.country_code, short_name = EXCLUDED.short_name, sort_order = EXCLUDED.sort_order
            RETURNING id""")
        .param("d", dataset).param("code", l.code()).param("name", l.name()).param("country", l.country())
        .param("cc", l.countryCode()).param("short", l.shortName()).param("sort", l.sortOrder())
        .query(Long.class).single();
  }

  /* A season spans every competition in it, so its dates only ever widen. */
  private long season(long dataset, String label, LocalDate from, LocalDate to) {
    return jdbc.sql("""
            INSERT INTO season (dataset_id, label, starts_on, ends_on) VALUES (:d, :label, :from, :to)
            ON CONFLICT (dataset_id, label) DO UPDATE SET starts_on = LEAST(season.starts_on, EXCLUDED.starts_on),
              ends_on = GREATEST(season.ends_on, EXCLUDED.ends_on)
            RETURNING id""")
        .param("d", dataset).param("label", label).param("from", from).param("to", to)
        .query(Long.class).single();
  }

  /* One row per club across all competitions and seasons, so form carries
     over. A code already held by a club from another country is a clash to
     resolve by hand, not a silent merge. */
  private Map<String, Long> clubs(long dataset, League league, List<MatchFile.Match> matches) {
    Map<String, String> names = new TreeMap<>();
    for (MatchFile.Match m : matches) {
      names.putIfAbsent(MatchFile.teamCode(m.home()), m.home());
      names.putIfAbsent(MatchFile.teamCode(m.away()), m.away());
    }
    Map<String, Long> ids = new LinkedHashMap<>();
    for (var e : names.entrySet()) {
      var row = jdbc.sql("""
              INSERT INTO team (dataset_id, code, name, country_code) VALUES (:d, :code, :name, :cc)
              ON CONFLICT (dataset_id, code) DO UPDATE SET code = EXCLUDED.code
              RETURNING id, country_code""")
          .param("d", dataset).param("code", e.getKey()).param("name", e.getValue()).param("cc", league.countryCode())
          .query((rs, i) -> Map.entry(rs.getLong("id"), rs.getString("country_code"))).single();
      if (!row.getValue().equals(league.countryCode())) {
        throw new LoadException("Club code " + e.getKey() + " already belongs to a club from " + row.getValue()
            + ". Rename one of them in the files before loading.");
      }
      ids.put(e.getKey(), row.getKey());
    }
    return ids;
  }

  /* The file is the whole league that season, so its entry list is replaced. */
  private void entries(long dataset, long competition, long season, Map<String, Long> clubs) {
    jdbc.sql("DELETE FROM competition_entry WHERE competition_id = :c AND season_id = :s")
        .param("c", competition).param("s", season).update();
    for (long team : clubs.values()) {
      jdbc.sql("INSERT INTO competition_entry (dataset_id, competition_id, season_id, team_id) VALUES (:d, :c, :s, :t)")
          .param("d", dataset).param("c", competition).param("s", season).param("t", team).update();
    }
  }
}
