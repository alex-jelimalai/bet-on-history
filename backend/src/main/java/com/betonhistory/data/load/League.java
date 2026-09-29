package com.betonhistory.data.load;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * A league a season file can hold, keyed by the file-name prefix. The registry
 * is `data-load/leagues.csv`; a new league is a new line there.
 */
public record League(String prefix, String division, String code, String name, String country,
    String countryCode, String shortName, int sortOrder, ZoneId zone) {

  public static final String REGISTRY = "data-load/leagues.csv";

  public static Map<String, League> registry() { return read(REGISTRY); }

  static Map<String, League> read(String resource) {
    InputStream in = League.class.getClassLoader().getResourceAsStream(resource);
    if (in == null) throw new IllegalStateException("Missing " + resource);
    Map<String, League> out = new LinkedHashMap<>();
    Set<String> codes = new HashSet<>();
    try (var r = new BufferedReader(new InputStreamReader(in, UTF_8))) {
      String line;
      while ((line = r.readLine()) != null) {
        line = line.strip();
        if (line.isEmpty() || line.startsWith("#")) continue;
        String[] c = line.split(",", -1);
        if (c.length != 9) throw new IllegalStateException(resource + ": expected 9 columns in '" + line + "'");
        for (int i = 0; i < c.length; i++) c[i] = c[i].strip();
        /* Column widths follow the competition table. */
        if (!c[0].matches("[A-Za-z][A-Za-z0-9]*") || c[2].isEmpty() || c[2].length() > 20 || c[3].isEmpty()
            || c[3].length() > 120 || !c[5].matches("[A-Z]{3}") || c[6].isEmpty() || c[6].length() > 10) {
          throw new IllegalStateException(resource + ": bad values in '" + line + "'");
        }
        League league = new League(c[0], c[1], c[2], c[3], c[4], c[5], c[6], Integer.parseInt(c[7]), ZoneId.of(c[8]));
        if (out.put(league.prefix(), league) != null || !codes.add(league.code())) {
          throw new IllegalStateException(resource + ": duplicate prefix or code in '" + line + "'");
        }
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return out;
  }
}
