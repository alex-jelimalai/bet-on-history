package com.betonhistory.data;

import com.betonhistory.data.load.DataVersion;
import com.betonhistory.engine.Fixture;
import com.betonhistory.engine.FixtureBook;
import com.betonhistory.engine.Odds;
import com.betonhistory.engine.Stage;
import com.betonhistory.engine.Team;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads one dataset's reference data. Read-only; the admin app does all the writing. */
@Repository
public class CatalogueRepository {

  private final JdbcClient jdbc;

  public CatalogueRepository(JdbcClient jdbc) { this.jdbc = jdbc; }

  /** Moves on whenever the admin app commits a change to the football data. */
  public long dataVersion() { return DataVersion.current(jdbc); }

  /** The named dataset, or the newest real one, or failing that the newest synthetic one. */
  public Optional<Dataset> activeDataset(String code) {
    String sql = "SELECT id, code, name, synthetic FROM dataset "
        + (code == null || code.isBlank() ? "" : "WHERE code = :code ")
        + "ORDER BY synthetic, created_at DESC, id DESC LIMIT 1";
    var spec = jdbc.sql(sql);
    if (code != null && !code.isBlank()) spec = spec.param("code", code);
    return spec.query((rs, i) -> new Dataset(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
        rs.getBoolean("synthetic"))).optional();
  }

  public List<Competition> competitions(long datasetId) {
    return jdbc.sql("SELECT code, name, kind, country_code, short_name FROM competition "
            + "WHERE dataset_id = :d ORDER BY kind = 'EUROPE', sort_order, code")
        .param("d", datasetId)
        .query((rs, i) -> new Competition(rs.getString("code"), rs.getString("name"), rs.getString("kind"),
            rs.getString("country_code"), rs.getString("short_name")))
        .list();
  }

  public FixtureBook book(long datasetId, String oddsSource) {
    Map<Long, Team> teams = new HashMap<>();
    jdbc.sql("SELECT id, code, name, country_code FROM team WHERE dataset_id = :d").param("d", datasetId)
        .query((ResultSet rs) -> {
          teams.put(rs.getLong("id"), new Team(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
              rs.getString("country_code")));
        });

    List<String> seasons = jdbc.sql("SELECT label FROM season WHERE dataset_id = :d ORDER BY starts_on")
        .param("d", datasetId).query(String.class).list();

    /* Entry order is display order: a league's listed order, Europe alphabetical. */
    Map<String, List<FixtureBook.Entrant>> entrants = new LinkedHashMap<>();
    jdbc.sql("""
            SELECT c.code AS comp, s.label AS season, e.team_id, e.group_label
            FROM competition_entry e
            JOIN competition c ON c.id = e.competition_id
            JOIN season s ON s.id = e.season_id
            WHERE e.dataset_id = :d
            ORDER BY c.sort_order, s.starts_on, e.id""")
        .param("d", datasetId)
        .query((ResultSet rs) -> {
          entrants.computeIfAbsent(FixtureBook.key(rs.getString("comp"), rs.getString("season")), k -> new java.util.ArrayList<>())
              .add(new FixtureBook.Entrant(teams.get(rs.getLong("team_id")), rs.getString("group_label")));
        });

    List<Fixture> fixtures = jdbc.sql("""
            SELECT f.id, c.code AS comp, s.label AS season, f.stage, f.round, f.group_label, f.leg, f.neutral,
                   f.kickoff, f.home_team_id, f.away_team_id, f.home_goals, f.away_goals,
                   f.first_leg_fixture_id, f.tie_winner_team_id, f.decided_by,
                   o.home AS o_home, o.draw AS o_draw, o.away AS o_away, o.over25, o.under25, o.btts_yes, o.btts_no
            FROM fixture f
            JOIN competition c ON c.id = f.competition_id
            JOIN season s ON s.id = f.season_id
            LEFT JOIN fixture_odds o ON o.fixture_id = f.id AND o.source = :src
            WHERE f.dataset_id = :d
            ORDER BY f.kickoff, f.id""")
        .param("d", datasetId).param("src", oddsSource)
        .query((rs, i) -> fixture(rs, teams))
        .list();
    return new FixtureBook(fixtures, entrants, seasons);
  }

  private static Fixture fixture(ResultSet rs, Map<Long, Team> teams) throws SQLException {
    Odds odds = rs.getBigDecimal("o_home") == null ? null : new Odds(
        rs.getBigDecimal("o_home").doubleValue(), rs.getBigDecimal("o_draw").doubleValue(),
        rs.getBigDecimal("o_away").doubleValue(), dbl(rs, "over25"), dbl(rs, "under25"),
        dbl(rs, "btts_yes"), dbl(rs, "btts_no"));
    Long winner = rs.getObject("tie_winner_team_id", Long.class);
    return new Fixture(
        rs.getLong("id"), rs.getString("comp"), rs.getString("season"), Stage.valueOf(rs.getString("stage")),
        rs.getInt("round"), rs.getString("group_label"), (Integer) rs.getObject("leg", Integer.class),
        rs.getBoolean("neutral"), rs.getObject("kickoff", OffsetDateTime.class).toInstant(),
        teams.get(rs.getLong("home_team_id")), teams.get(rs.getLong("away_team_id")),
        rs.getObject("home_goals", Integer.class), rs.getObject("away_goals", Integer.class), odds,
        rs.getObject("first_leg_fixture_id", Long.class), winner == null ? null : teams.get(winner),
        rs.getString("decided_by"));
  }

  private static Double dbl(ResultSet rs, String col) throws SQLException {
    BigDecimal v = rs.getBigDecimal(col);
    return v == null ? null : v.doubleValue();
  }
}
