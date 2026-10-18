package com.betonhistory.account;

import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepository {

  private static final RowMapper<UserAccount> ROW = (rs, i) -> new UserAccount(rs.getLong("id"), rs.getString("email"),
      rs.getString("name"), rs.getString("password_hash"), rs.getString("fav_competition"), rs.getString("fav_team"),
      rs.getBoolean("demo"));

  private final JdbcClient jdbc;

  public UserRepository(JdbcClient jdbc) { this.jdbc = jdbc; }

  public Optional<UserAccount> byEmail(String email) {
    return jdbc.sql("SELECT * FROM app_user WHERE lower(email) = lower(:e)").param("e", email).query(ROW).optional();
  }

  public Optional<UserAccount> byId(long id) {
    return jdbc.sql("SELECT * FROM app_user WHERE id = :id").param("id", id).query(ROW).optional();
  }

  public void recordSignIn(long id, Instant at) {
    jdbc.sql("UPDATE app_user SET last_login_at = :t WHERE id = :id").param("t", java.sql.Timestamp.from(at)).param("id", id).update();
  }

  public void updatePassword(long id, String passwordHash) {
    jdbc.sql("UPDATE app_user SET password_hash = :h WHERE id = :id AND NOT demo")
        .param("h", passwordHash).param("id", id).update();
  }

  public long create(String email, String name, String passwordHash, String favCompetition, String favTeam,
                     boolean demo, Instant consentedAt, String signupRef) {
    var keys = new GeneratedKeyHolder();
    jdbc.sql("""
            INSERT INTO app_user (email, name, password_hash, fav_competition, fav_team, demo,
                                  adult_confirmed_at, terms_accepted_at, signup_ref)
            VALUES (:email, :name, :hash, :comp, :team, :demo, :at, :at, :ref)""")
        .param("email", email).param("name", name).param("hash", passwordHash).param("comp", favCompetition)
        .param("team", favTeam).param("demo", demo).param("at", consentedAt == null ? null : java.sql.Timestamp.from(consentedAt))
        .param("ref", signupRef)
        .update(keys, "id");
    return keys.getKey().longValue();
  }
}
