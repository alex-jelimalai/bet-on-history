package com.betonhistory.strategy;

import com.betonhistory.engine.Pattern;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;

/** Live strategies and the user's placed or dismissed marks, always scoped by user id. */
@Repository
public class LiveStrategyRepository {

  private static final TypeReference<List<Pattern>> PATTERNS = new TypeReference<>() {};
  private static final TypeReference<List<String>> CODES = new TypeReference<>() {};

  private final JdbcClient jdbc;
  private final Json json;

  public LiveStrategyRepository(JdbcClient jdbc, Json json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  public List<LiveStrategyRecord> list(long userId) {
    return jdbc.sql("SELECT * FROM live_strategy WHERE user_id = :u ORDER BY created_at DESC, id DESC")
        .param("u", userId).query(this::row).list();
  }

  public Optional<LiveStrategyRecord> find(long userId, long id) {
    return jdbc.sql("SELECT * FROM live_strategy WHERE user_id = :u AND id = :id")
        .param("u", userId).param("id", id).query(this::row).optional();
  }

  /** Whether the user has another live strategy with this name, ignoring case. `except` is the one being renamed. */
  public boolean nameTaken(long userId, String name, Long except) {
    return jdbc.sql("""
            SELECT EXISTS (SELECT 1 FROM live_strategy
                           WHERE user_id = :u AND lower(name) = lower(:name) AND (CAST(:except AS BIGINT) IS NULL OR id <> :except))""")
        .param("u", userId).param("name", name).param("except", except).query(Boolean.class).single();
  }

  public long create(long userId, Long savedStrategyId, String name, List<String> competitions, List<String> teams,
                     String meeting, List<Pattern> patterns, Instant since) {
    var keys = new GeneratedKeyHolder();
    jdbc.sql("""
            INSERT INTO live_strategy (user_id, saved_strategy_id, name, competitions, teams, meeting, patterns, active, since)
            SELECT :u, s.id, :name, CAST(:comps AS jsonb), CAST(:teams AS jsonb), :meeting, CAST(:patterns AS jsonb), true, :since
            FROM (SELECT 1) one LEFT JOIN strategy s ON s.id = :saved AND s.user_id = :u""")
        .param("u", userId).param("saved", savedStrategyId).param("name", name)
        .param("comps", json.write(competitions)).param("teams", json.write(teams)).param("meeting", meeting)
        .param("patterns", json.write(patterns)).param("since", Timestamp.from(since))
        .update(keys, "id");
    return keys.getKey().longValue();
  }

  public void update(long userId, LiveStrategyRecord r) {
    jdbc.sql("""
            UPDATE live_strategy SET name = :name, competitions = CAST(:comps AS jsonb), teams = CAST(:teams AS jsonb),
                                     meeting = :meeting, active = :active
            WHERE user_id = :u AND id = :id""")
        .param("u", userId).param("id", r.id()).param("name", r.name()).param("comps", json.write(r.competitions()))
        .param("teams", json.write(r.teams())).param("meeting", r.meeting()).param("active", r.active()).update();
  }

  public boolean delete(long userId, long id) {
    return jdbc.sql("DELETE FROM live_strategy WHERE user_id = :u AND id = :id").param("u", userId).param("id", id).update() > 0;
  }

  public Map<String, String> marks(long userId) {
    Map<String, String> out = new HashMap<>();
    jdbc.sql("""
            SELECT m.signal_id, m.mark FROM live_mark m JOIN live_strategy s ON s.id = m.live_strategy_id
            WHERE s.user_id = :u""")
        .param("u", userId).query((ResultSet rs) -> { out.put(rs.getString(1), rs.getString(2)); });
    return out;
  }

  /** False when the strategy is not the user's. */
  public boolean mark(long userId, long strategyId, String signalId, String mark) {
    return jdbc.sql("""
            INSERT INTO live_mark (live_strategy_id, signal_id, mark)
            SELECT s.id, :sig, :mark FROM live_strategy s WHERE s.id = :sid AND s.user_id = :u
            ON CONFLICT (live_strategy_id, signal_id) DO UPDATE SET mark = EXCLUDED.mark, updated_at = now()""")
        .param("u", userId).param("sid", strategyId).param("sig", signalId).param("mark", mark).update() > 0;
  }

  public void unmark(long userId, long strategyId, String signalId) {
    jdbc.sql("""
            DELETE FROM live_mark m USING live_strategy s
            WHERE m.live_strategy_id = s.id AND s.id = :sid AND s.user_id = :u AND m.signal_id = :sig""")
        .param("u", userId).param("sid", strategyId).param("sig", signalId).update();
  }

  private LiveStrategyRecord row(ResultSet rs, int i) throws SQLException {
    return new LiveStrategyRecord(rs.getLong("id"), rs.getObject("saved_strategy_id", Long.class), rs.getString("name"),
        json.read(rs.getString("competitions"), CODES), json.read(rs.getString("teams"), CODES), rs.getString("meeting"),
        json.read(rs.getString("patterns"), PATTERNS), rs.getBoolean("active"), rs.getTimestamp("since").toInstant());
  }
}
