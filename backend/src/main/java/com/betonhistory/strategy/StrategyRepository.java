package com.betonhistory.strategy;

import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;

/** Every query is scoped by user id, so one account can never read or change another's rows. */
@Repository
public class StrategyRepository {

  private static final TypeReference<List<Pattern>> PATTERNS = new TypeReference<>() {};

  private final JdbcClient jdbc;
  private final Json json;

  public StrategyRepository(JdbcClient jdbc, Json json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  public List<SavedStrategy> list(long userId) {
    return jdbc.sql("SELECT * FROM strategy WHERE user_id = :u ORDER BY created_at DESC, id DESC")
        .param("u", userId).query(this::row).list();
  }

  public Optional<SavedStrategy> find(long userId, long id) {
    return jdbc.sql("SELECT * FROM strategy WHERE user_id = :u AND id = :id")
        .param("u", userId).param("id", id).query(this::row).optional();
  }

  public long create(long userId, String name, Scope scope, List<Pattern> patterns, double bankroll,
                     double profit, double roi, int bets) {
    var keys = new GeneratedKeyHolder();
    jdbc.sql("""
            INSERT INTO strategy (user_id, name, scope, patterns, bankroll, profit, roi, bets)
            VALUES (:u, :name, CAST(:scope AS jsonb), CAST(:patterns AS jsonb), :bankroll, :profit, :roi, :bets)""")
        .param("u", userId).param("name", name).param("scope", json.write(scope)).param("patterns", json.write(patterns))
        .param("bankroll", bankroll).param("profit", profit).param("roi", roi).param("bets", bets)
        .update(keys, "id");
    return keys.getKey().longValue();
  }

  public boolean delete(long userId, long id) {
    return jdbc.sql("DELETE FROM strategy WHERE user_id = :u AND id = :id").param("u", userId).param("id", id).update() > 0;
  }

  private SavedStrategy row(ResultSet rs, int i) throws SQLException {
    return new SavedStrategy(rs.getLong("id"), rs.getString("name"), json.read(rs.getString("scope"), Scope.class),
        json.read(rs.getString("patterns"), PATTERNS), rs.getBigDecimal("bankroll").doubleValue(),
        rs.getBigDecimal("profit").doubleValue(), rs.getDouble("roi"), rs.getInt("bets"),
        rs.getTimestamp("created_at").toInstant());
  }
}
