package com.betonhistory.admin.web;

import com.betonhistory.data.load.DataVersion;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** What the database holds, for the dashboard: each dataset, and a row per competition and season with games. */
@Repository
public class Overview {

  public record Dataset(String code, boolean synthetic) {}

  public record Row(String dataset, boolean synthetic, String competition, String competitionName, String season,
      int clubs, int games, int played, Instant firstGame, Instant lastResult, Instant nextGame, String sources) {}

  private final JdbcClient jdbc;

  public Overview(JdbcClient jdbc) { this.jdbc = jdbc; }

  /** Every dataset, games or none: an empty synthetic one is still there to clear. */
  public List<Dataset> datasets() {
    return jdbc.sql("SELECT code, synthetic FROM dataset ORDER BY synthetic, code")
        .query((rs, i) -> new Dataset(rs.getString("code"), rs.getBoolean("synthetic"))).list();
  }

  public List<Row> rows(Instant now) {
    return jdbc.sql("""
            SELECT d.code AS dataset, d.synthetic, c.code AS comp, c.name AS comp_name, s.label AS season,
                   (SELECT count(*) FROM competition_entry e WHERE e.competition_id = c.id AND e.season_id = s.id) AS clubs,
                   count(*) AS games, count(f.home_goals) AS played, min(f.kickoff) AS first_game,
                   max(f.kickoff) FILTER (WHERE f.home_goals IS NOT NULL) AS last_result,
                   min(f.kickoff) FILTER (WHERE f.home_goals IS NULL AND f.kickoff > :now) AS next_game,
                   (SELECT string_agg(DISTINCT o.source, ', ' ORDER BY o.source) FROM fixture_odds o
                      JOIN fixture g ON g.id = o.fixture_id
                    WHERE g.competition_id = c.id AND g.season_id = s.id) AS sources
            FROM fixture f
            JOIN dataset d ON d.id = f.dataset_id
            JOIN competition c ON c.id = f.competition_id
            JOIN season s ON s.id = f.season_id
            GROUP BY d.id, d.code, d.synthetic, c.id, c.code, c.name, c.sort_order, s.id, s.label, s.starts_on
            ORDER BY d.synthetic, d.code, c.sort_order, c.code, s.starts_on DESC""")
        .param("now", Timestamp.from(now))
        .query((rs, i) -> new Row(rs.getString("dataset"), rs.getBoolean("synthetic"), rs.getString("comp"),
            rs.getString("comp_name"), rs.getString("season"), rs.getInt("clubs"), rs.getInt("games"),
            rs.getInt("played"), instant(rs.getTimestamp("first_game")), instant(rs.getTimestamp("last_result")),
            instant(rs.getTimestamp("next_game")), rs.getString("sources")))
        .list();
  }

  public long dataVersion() { return DataVersion.current(jdbc); }

  private static Instant instant(Timestamp t) { return t == null ? null : t.toInstant(); }
}
