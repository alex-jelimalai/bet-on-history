package com.betonhistory.data.load;

import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The football data's change counter (the data_version table). Writers bump
 * it inside their own transaction, so it moves exactly when their change
 * commits; readers compare it with the number their copy was built from.
 */
public final class DataVersion {

  private DataVersion() {}

  public static void bump(JdbcClient jdbc) {
    jdbc.sql("""
            INSERT INTO data_version (id, version) VALUES (1, 1)
            ON CONFLICT (id) DO UPDATE SET version = data_version.version + 1""")
        .update();
  }

  /** 0 until the first write. */
  public static long current(JdbcClient jdbc) {
    return jdbc.sql("SELECT coalesce(max(version), 0) FROM data_version").query(Long.class).single();
  }
}
