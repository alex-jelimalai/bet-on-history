package com.betonhistory.data.load;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.time.temporal.ChronoField;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * One season of one league, read from a file named `<League>-<yyyy>-<yyyy>.csv`
 * in the football-data.co.uk column layout. Columns are found by name because
 * the layout grows over the years (more bookmakers, closing prices). Any bad
 * row rejects the whole file, so a load never leaves half a season behind.
 * Plain Java, no Spring, so it can be tested on its own.
 */
public record MatchFile(Name name, League league, List<Match> matches, List<String> warnings) {

  public record Name(String file, String league, int startYear) {
    public String season() { return startYear + "/" + String.format("%02d", (startYear + 1) % 100); }
  }

  public record Prices(double home, double draw, double away, Double over25, Double under25) {}

  /** @param round the matchweek, which the files do not carry; see {@link #withRounds} */
  public record Match(int line, LocalDate date, Instant kickoff, int round, String home, String away,
      Integer homeGoals, Integer awayGoals, Map<String, Prices> prices) {
    public boolean played() { return homeGoals != null; }
  }

  static final long MAX_BYTES = 20L << 20;
  static final int MAX_ROWS = 5_000;
  static final int MAX_PROBLEMS = 20;
  static final int MAX_NAME = 60;
  /* Older files have no Time column. Every game that day then shares one
     kick-off, so none of them sees another's result: the no-lookahead rule
     errs on the safe side. */
  static final LocalTime DEFAULT_KICKOFF = LocalTime.of(15, 0);

  private static final Pattern FILE_NAME = Pattern.compile("([A-Za-z][A-Za-z0-9]*)-(\\d{4})-(\\d{4})\\.csv");
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/uuuu").withResolverStyle(ResolverStyle.STRICT);
  private static final DateTimeFormatter SHORT_DATE = new DateTimeFormatterBuilder().appendPattern("dd/MM/")
      .appendValueReduced(ChronoField.YEAR, 2, 2, 1950).toFormatter().withResolverStyle(ResolverStyle.STRICT);
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm").withResolverStyle(ResolverStyle.STRICT);

  /** A price source: the fixture_odds.source it is stored as, and its columns, newest name first. */
  private record Source(String id, List<String> home, List<String> draw, List<String> away, List<String> over,
      List<String> under) {}

  /* Pre-match prices are what a punter saw before kick-off; closing prices are
     the last ones before it. Older files name the market average and maximum
     BbAv and BbMx. */
  private static final List<Source> SOURCES = List.of(
      new Source("avg", List.of("AvgH", "BbAvH"), List.of("AvgD", "BbAvD"), List.of("AvgA", "BbAvA"),
          List.of("Avg>2.5", "BbAv>2.5"), List.of("Avg<2.5", "BbAv<2.5")),
      new Source("max", List.of("MaxH", "BbMxH"), List.of("MaxD", "BbMxD"), List.of("MaxA", "BbMxA"),
          List.of("Max>2.5", "BbMx>2.5"), List.of("Max<2.5", "BbMx<2.5")),
      new Source("b365", List.of("B365H"), List.of("B365D"), List.of("B365A"), List.of("B365>2.5"), List.of("B365<2.5")),
      new Source("pinnacle", List.of("PSH"), List.of("PSD"), List.of("PSA"), List.of("P>2.5"), List.of("P<2.5")),
      new Source("avg-closing", List.of("AvgCH"), List.of("AvgCD"), List.of("AvgCA"), List.of("AvgC>2.5"), List.of("AvgC<2.5")),
      new Source("b365-closing", List.of("B365CH"), List.of("B365CD"), List.of("B365CA"), List.of("B365C>2.5"),
          List.of("B365C<2.5")),
      new Source("pinnacle-closing", List.of("PSCH"), List.of("PSCD"), List.of("PSCA"), List.of("PC>2.5"), List.of("PC<2.5")));

  public static List<String> sources() { return SOURCES.stream().map(Source::id).toList(); }

  public static Name name(Path file) {
    String base = file.getFileName().toString();
    Matcher m = FILE_NAME.matcher(base);
    if (!m.matches()) throw new LoadException(base + ": the file name must look like EnglandPL-2020-2021.csv");
    int start = Integer.parseInt(m.group(2));
    int end = Integer.parseInt(m.group(3));
    if (end != start + 1) throw new LoadException(base + ": the second year must be the one after the first");
    if (start < 1990 || start > 2100) throw new LoadException(base + ": the season year is out of range");
    return new Name(base, m.group(1), start);
  }

  public static MatchFile read(Path file, League league) {
    Name name = name(file);
    if (!name.league().equals(league.prefix())) throw new IllegalArgumentException("File is for " + name.league());
    List<Row> rows = rows(text(file, name.file()));
    if (rows.isEmpty()) throw new LoadException(name.file() + ": the file is empty");

    List<String> problems = new ArrayList<>();
    Header h = new Header(rows.get(0).cells());
    int div = h.require(problems, "Div");
    int date = h.require(problems, "Date");
    int home = h.require(problems, "HomeTeam", "HT");
    int away = h.require(problems, "AwayTeam", "AT");
    int homeGoals = h.require(problems, "FTHG", "HG");
    int awayGoals = h.require(problems, "FTAG", "AG");
    int time = h.find("Time");
    if (!problems.isEmpty()) throw new LoadException(name.file(), problems);

    LocalDate earliest = LocalDate.of(name.startYear(), 6, 1);
    LocalDate latest = LocalDate.of(name.startYear() + 1, 8, 31);
    List<Match> matches = new ArrayList<>();
    Set<String> pairs = new HashSet<>();
    Map<String, String> codes = new HashMap<>();
    int droppedPrices = 0;
    int games = 0;

    for (Row r : rows.subList(1, rows.size())) {
      if (r.blank()) continue;
      if (++games > MAX_ROWS) {
        problems.add("more than " + MAX_ROWS + " games in one file");
        break;
      }
      if (problems.size() >= MAX_PROBLEMS) break;
      int before = problems.size();
      Consumer<String> bad = msg -> problems.add("line " + r.line() + ": " + msg);

      String d = r.get(div);
      if (!league.division().equals(d)) bad.accept("division '" + d + "' is not " + league.division() + " (" + league.name() + ")");

      LocalDate day = date(r.get(date));
      if (day == null) bad.accept("unreadable date '" + r.get(date) + "', expected DD/MM/YYYY");
      else if (day.isBefore(earliest) || day.isAfter(latest)) bad.accept("date " + r.get(date) + " is outside season " + name.season());

      LocalTime kickoff = DEFAULT_KICKOFF;
      String t = r.get(time);
      if (!t.isEmpty()) {
        try {
          kickoff = LocalTime.parse(t, TIME);
        } catch (DateTimeParseException e) {
          bad.accept("unreadable time '" + t + "', expected HH:MM");
        }
      }

      String homeName = r.get(home);
      String awayName = r.get(away);
      String homeCode = club(homeName, "home", codes, bad);
      String awayCode = club(awayName, "away", codes, bad);
      if (homeCode != null && homeCode.equals(awayCode)) bad.accept("a club cannot play itself");
      else if (homeCode != null && awayCode != null && !pairs.add(homeCode + " " + awayCode)) {
        bad.accept(homeName + " v " + awayName + " appears twice");
      }

      Integer hg = goals(r.get(homeGoals), bad);
      Integer ag = goals(r.get(awayGoals), bad);
      if ((hg == null) != (ag == null) && problems.size() == before) bad.accept("only one side has a score");

      Map<String, Prices> prices = new LinkedHashMap<>();
      for (Source s : SOURCES) {
        String[] raw = {r.get(h.find(s.home())), r.get(h.find(s.draw())), r.get(h.find(s.away()))};
        if (raw[0].isEmpty() && raw[1].isEmpty() && raw[2].isEmpty()) continue;
        Double ph = price(raw[0]), pd = price(raw[1]), pa = price(raw[2]);
        if (ph == null || pd == null || pa == null) {
          droppedPrices++;
          continue;
        }
        Double over = price(r.get(h.find(s.over())));
        Double under = price(r.get(h.find(s.under())));
        if (over == null || under == null) over = under = null;
        prices.put(s.id(), new Prices(ph, pd, pa, over, under));
      }

      if (problems.size() == before) {
        matches.add(new Match(r.line(), day, ZonedDateTime.of(day, kickoff, league.zone()).toInstant(), 0,
            homeName, awayName, hg, ag, prices));
      }
    }
    if (!problems.isEmpty()) throw new LoadException(name.file(), problems);
    if (matches.isEmpty()) throw new LoadException(name.file() + ": no games found");

    List<String> warnings = droppedPrices == 0 ? List.of()
        : List.of(droppedPrices + " incomplete or unusable 1X2 price sets were left out");
    return new MatchFile(name, league, withRounds(matches), warnings);
  }

  /**
   * The club code saved strategies use: the name in lower case, accents
   * dropped, anything else a hyphen. "Nott'm Forest" becomes nott-m-forest.
   */
  public static String teamCode(String name) {
    return Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT)
        .replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
  }

  /**
   * The files carry no matchweek, so a game's round is the later of the two
   * clubs' game counts. Rearranged games land in the week they were played,
   * which is how the round is shown anyway.
   */
  static List<Match> withRounds(List<Match> matches) {
    List<Match> sorted = new ArrayList<>(matches);
    sorted.sort(Comparator.comparing(Match::kickoff).thenComparingInt(Match::line));
    Map<String, Integer> played = new HashMap<>();
    List<Match> out = new ArrayList<>(sorted.size());
    for (Match m : sorted) {
      int round = Math.max(played.merge(teamCode(m.home()), 1, Integer::sum), played.merge(teamCode(m.away()), 1, Integer::sum));
      out.add(new Match(m.line(), m.date(), m.kickoff(), round, m.home(), m.away(), m.homeGoals(), m.awayGoals(), m.prices()));
    }
    return List.copyOf(out);
  }

  private static String club(String name, String side, Map<String, String> codes, Consumer<String> bad) {
    if (name.isEmpty()) {
      bad.accept("no " + side + " club");
      return null;
    }
    if (name.length() > MAX_NAME) {
      bad.accept(side + " club name is longer than " + MAX_NAME + " characters");
      return null;
    }
    String code = teamCode(name);
    if (code.isEmpty()) {
      bad.accept(side + " club '" + name + "' has no letters or digits");
      return null;
    }
    String seen = codes.putIfAbsent(code, name);
    if (seen != null && !seen.equals(name)) {
      bad.accept("'" + seen + "' and '" + name + "' would share the club code " + code);
      return null;
    }
    return code;
  }

  private static Integer goals(String v, Consumer<String> bad) {
    if (v.isEmpty()) return null;
    try {
      int g = Integer.parseInt(v);
      if (g >= 0 && g <= 30) return g;
    } catch (NumberFormatException e) {
      // reported below
    }
    bad.accept("unreadable score '" + v + "'");
    return null;
  }

  /** A decimal price that still exceeds 1 once stored to two places, or null. */
  private static Double price(String v) {
    if (v.isEmpty()) return null;
    try {
      double p = Double.parseDouble(v);
      return Double.isFinite(p) && Math.round(p * 100) > 100 && p < 10_000 ? p : null;
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static LocalDate date(String v) {
    try {
      return LocalDate.parse(v, v.length() == 8 ? SHORT_DATE : DATE);
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  /** UTF-8 if it decodes cleanly, else Windows-1252, which older files use. */
  private static String text(Path file, String base) {
    try {
      if (!Files.isRegularFile(file)) throw new LoadException(base + ": not found or not a regular file");
      if (Files.size(file) > MAX_BYTES) throw new LoadException(base + ": larger than " + (MAX_BYTES >> 20) + " MB");
      byte[] bytes = Files.readAllBytes(file);
      String text;
      try {
        text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
      } catch (CharacterCodingException e) {
        text = new String(bytes, Charset.forName("windows-1252"));
      }
      return text.startsWith("﻿") ? text.substring(1) : text;
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private record Row(int line, List<String> cells) {
    String get(int i) { return i < 0 || i >= cells.size() ? "" : cells.get(i); }
    boolean blank() { return cells.stream().allMatch(String::isEmpty); }
  }

  private static List<Row> rows(String text) {
    String[] lines = text.split("\\R", -1);
    List<Row> rows = new ArrayList<>();
    for (int i = 0; i < lines.length; i++) {
      if (lines[i].isBlank()) continue;
      rows.add(new Row(i + 1, cells(lines[i])));
    }
    return rows;
  }

  static List<String> cells(String line) {
    List<String> out = new ArrayList<>();
    StringBuilder cur = new StringBuilder();
    boolean quoted = false;
    for (int i = 0; i < line.length(); i++) {
      char c = line.charAt(i);
      if (quoted) {
        if (c != '"') cur.append(c);
        else if (i + 1 < line.length() && line.charAt(i + 1) == '"') cur.append(line.charAt(++i));
        else quoted = false;
      } else if (c == '"') {
        quoted = true;
      } else if (c == ',') {
        out.add(cur.toString().strip());
        cur.setLength(0);
      } else {
        cur.append(c);
      }
    }
    out.add(cur.toString().strip());
    return out;
  }

  private static final class Header {
    private final Map<String, Integer> index = new HashMap<>();

    Header(List<String> cells) {
      for (int i = 0; i < cells.size(); i++) index.putIfAbsent(cells.get(i), i);
    }

    int find(String... names) { return find(List.of(names)); }

    int find(List<String> names) {
      for (String n : names) {
        Integer i = index.get(n);
        if (i != null) return i;
      }
      return -1;
    }

    int require(List<String> problems, String... names) {
      int i = find(names);
      if (i < 0) problems.add("missing column " + String.join(" or ", names));
      return i;
    }
  }
}
