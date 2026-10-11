package com.betonhistory.it;

import com.betonhistory.data.load.SeasonLoader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Made-up Premier League seasons in the season-file layout, loaded through the
 * real SeasonLoader so the suites take the same path as real data. Clubs,
 * scores and prices are invented. Six clubs play a double round robin: ten
 * rounds of three games, one round a week. Northfield wins every game it
 * plays, so a "two wins in a row" pattern always fires.
 *
 * {@link #LIGA} plays the same seasons as La Liga, with the club names
 * suffixed, for the suites that need a second competition.
 */
final class SeasonFiles {

  static final List<String> CLUBS = List.of("Northfield", "Harbour City", "Kingsbridge", "Westmoor Rovers", "Ashvale", "Brookmere");
  static final List<String> CODES = List.of("northfield", "harbour-city", "kingsbridge", "westmoor-rovers", "ashvale", "brookmere");
  static final int ROUNDS = 10;
  static final int GAMES = ROUNDS * CLUBS.size() / 2;
  static final String PAST = "2022/23";
  /* The first unplayed round of the current season. */
  static final int NEXT_ROUND = 7;

  private static final ZoneId LONDON = ZoneId.of("Europe/London");
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");
  private static final String HEADER = "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5";

  /** @param nextKickoff when the current season's first unplayed round kicks off */
  record Current(String season, Instant nextKickoff) {}

  /** A registry league to write files for. Its clubs are CLUBS with `suffix` added. */
  record League(String prefix, String division, String suffix) {
    String club(int i) { return CLUBS.get(i) + suffix; }
  }

  static final League EPL = new League("EnglandPL", "E0", "");
  static final League LIGA = new League("SpainLaLiga", "SP1", " Sur");

  private SeasonFiles() {}

  /** Loads the past season and a current one built around `now`, and returns the current one. */
  static Current load(SeasonLoader loader, Path dir, Instant now) { return load(loader, dir, now, EPL); }

  static Current load(SeasonLoader loader, Path dir, Instant now, League league) {
    Instant firstPast = LocalDateTime.of(2022, 8, 6, 15, 0).atZone(LONDON).toInstant();
    loader.load(write(dir, league, 2022, rows(league, firstPast, ROUNDS + 1)));

    /* Rounds 1 to 6 are played, a week apart; round 7 kicks off two hours
       from now, inside the default three-hour alert lead. */
    Instant next = now.plus(Duration.ofHours(2)).truncatedTo(ChronoUnit.MINUTES);
    Instant first = next.minus(Duration.ofDays(7L * (NEXT_ROUND - 1)));
    ZonedDateTime start = first.atZone(LONDON);
    int year = start.getMonthValue() >= 6 ? start.getYear() : start.getYear() - 1;
    loader.load(write(dir, league, year, rows(league, first, NEXT_ROUND)));
    return new Current(year + "/" + String.format(Locale.ROOT, "%02d", (year + 1) % 100), next);
  }

  static Path write(Path dir, int startYear, List<String> rows) { return write(dir, EPL, startYear, rows); }

  static Path write(Path dir, League league, int startYear, List<String> rows) {
    Path p = dir.resolve(league.prefix() + "-" + startYear + "-" + (startYear + 1) + ".csv");
    try {
      Files.writeString(p, HEADER + "\n" + String.join("\n", rows) + "\n");
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return p;
  }

  /** The season's rows from its first kick-off; rounds from `unplayedFrom` on have no score yet. */
  static List<String> rows(Instant firstKickoff, int unplayedFrom) { return rows(EPL, firstKickoff, unplayedFrom); }

  static List<String> rows(League league, Instant firstKickoff, int unplayedFrom) {
    List<String> out = new ArrayList<>();
    int[] order = {0, 1, 2, 3, 4, 5};
    int half = ROUNDS / 2;
    for (int r = 0; r < half; r++) {
      /* The circle method: club 0 stays put, the rest rotate a place each round. */
      for (int i = 0; i < CLUBS.size() / 2; i++) {
        int a = order[i];
        int b = order[order.length - 1 - i];
        boolean aHome = (r + i) % 2 == 0;
        out.add(row(league, firstKickoff, r + 1, aHome ? a : b, aHome ? b : a, unplayedFrom));
        out.add(row(league, firstKickoff, r + 1 + half, aHome ? b : a, aHome ? a : b, unplayedFrom));
      }
      int last = order[order.length - 1];
      System.arraycopy(order, 1, order, 2, order.length - 2);
      order[1] = last;
    }
    return out;
  }

  private static String row(League league, Instant firstKickoff, int round, int home, int away, int unplayedFrom) {
    ZonedDateTime k = firstKickoff.plus(Duration.ofDays(7L * (round - 1))).atZone(LONDON);
    String score;
    if (round >= unplayedFrom) score = ",";
    else if (home == 0) score = "2,0";
    else if (away == 0) score = "0,2";
    else score = (home + round) % 3 + "," + (away + 2 * round) % 3;
    String prices = String.format(Locale.ROOT, "%.2f,3.40,%.2f,1.90,1.95",
        1.5 + ((home + 2 * away + round) % 5) * 0.5, 1.6 + ((away + 2 * home + round) % 5) * 0.5);
    return league.division() + "," + k.format(DATE) + "," + k.format(TIME) + "," + league.club(home) + "," + league.club(away)
        + "," + score + "," + prices;
  }
}
