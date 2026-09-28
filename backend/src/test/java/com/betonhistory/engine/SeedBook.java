package com.betonhistory.engine;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Builds a FixtureBook straight from the Liquibase seed CSVs, so engine tests
 * run on exactly the data the database is loaded with, without a database.
 */
public final class SeedBook {

  private static FixtureBook cached;

  private SeedBook() {}

  public static synchronized FixtureBook get() {
    if (cached == null) cached = load();
    return cached;
  }

  private static FixtureBook load() {
    Map<String, String> compCode = new HashMap<>();
    rows("competition").forEach(r -> compCode.put(r.get("id"), r.get("code")));
    Map<String, String> season = new HashMap<>();
    List<String> seasons = new ArrayList<>();
    rows("season").forEach(r -> {
      season.put(r.get("id"), r.get("label"));
      seasons.add(r.get("label"));
    });
    Map<String, Team> teams = new HashMap<>();
    rows("team").forEach(r -> teams.put(r.get("id"),
        new Team(Long.parseLong(r.get("id")), r.get("code"), r.get("name"), r.get("country_code"))));
    Map<String, List<FixtureBook.Entrant>> entrants = new LinkedHashMap<>();
    rows("competition_entry").forEach(r -> entrants
        .computeIfAbsent(FixtureBook.key(compCode.get(r.get("competition_id")), season.get(r.get("season_id"))), k -> new ArrayList<>())
        .add(new FixtureBook.Entrant(teams.get(r.get("team_id")), r.get("group_label"))));
    Map<String, Odds> odds = new HashMap<>();
    rows("fixture_odds").forEach(r -> odds.put(r.get("fixture_id"), new Odds(d(r, "home"), d(r, "draw"), d(r, "away"),
        d(r, "over25"), d(r, "under25"), d(r, "btts_yes"), d(r, "btts_no"))));
    List<Fixture> fixtures = new ArrayList<>();
    rows("fixture").forEach(r -> fixtures.add(new Fixture(
        Long.parseLong(r.get("id")), compCode.get(r.get("competition_id")), season.get(r.get("season_id")),
        Stage.valueOf(r.get("stage")), Integer.parseInt(r.get("round")), r.get("group_label"), i(r, "leg"),
        Boolean.parseBoolean(r.get("neutral")), Instant.parse(r.get("kickoff")),
        teams.get(r.get("home_team_id")), teams.get(r.get("away_team_id")), i(r, "home_goals"), i(r, "away_goals"),
        odds.get(r.get("id")), r.get("first_leg_fixture_id") == null ? null : Long.parseLong(r.get("first_leg_fixture_id")),
        r.get("tie_winner_team_id") == null ? null : teams.get(r.get("tie_winner_team_id")), r.get("decided_by"))));
    return new FixtureBook(fixtures, entrants, seasons);
  }

  private static Double d(Map<String, String> r, String k) { return r.get(k) == null ? null : Double.parseDouble(r.get(k)); }

  private static Integer i(Map<String, String> r, String k) { return r.get(k) == null ? null : Integer.parseInt(r.get(k)); }

  /** Rows as column maps; the literal NULL (Liquibase's null) becomes a Java null. */
  static List<Map<String, String>> rows(String table) {
    var in = SeedBook.class.getResourceAsStream("/db/mock/" + table + ".csv");
    try (var reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
      List<String> header = split(reader.readLine());
      List<Map<String, String>> out = new ArrayList<>();
      for (String line = reader.readLine(); line != null; line = reader.readLine()) {
        if (line.isEmpty()) continue;
        List<String> cells = split(line);
        Map<String, String> row = new HashMap<>();
        for (int k = 0; k < header.size(); k++) row.put(header.get(k), "NULL".equals(cells.get(k)) ? null : cells.get(k));
        out.add(row);
      }
      return out;
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static List<String> split(String line) {
    List<String> out = new ArrayList<>();
    StringBuilder cur = new StringBuilder();
    boolean quoted = false;
    for (int k = 0; k < line.length(); k++) {
      char c = line.charAt(k);
      if (quoted) {
        if (c == '"' && k + 1 < line.length() && line.charAt(k + 1) == '"') { cur.append('"'); k++; }
        else if (c == '"') quoted = false;
        else cur.append(c);
      } else if (c == '"') quoted = true;
      else if (c == ',') { out.add(cur.toString()); cur.setLength(0); }
      else cur.append(c);
    }
    out.add(cur.toString());
    return out;
  }
}
