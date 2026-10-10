package com.betonhistory.admin.feed;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.betonhistory.data.load.MatchFile;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * A two-column lookup a provider ships as data-load/feeds/<provider>/<name>.csv.
 * `clubs.csv` is read for every provider: the provider's name for a club, then
 * the name the club is stored under, so a new feed keeps each club's code,
 * history and saved strategies. A provider can keep others, such as its own
 * league ids, the same way. A missing file is an empty mapping.
 */
public record FeedMapping(String resource, Map<String, String> entries) {

  public static FeedMapping load(String provider, String name) {
    String resource = "data-load/feeds/" + provider + "/" + name + ".csv";
    InputStream in = FeedMapping.class.getClassLoader().getResourceAsStream(resource);
    Map<String, String> out = new LinkedHashMap<>();
    if (in == null) return new FeedMapping(resource, Map.of());
    try (var r = new BufferedReader(new InputStreamReader(in, UTF_8))) {
      String line;
      while ((line = r.readLine()) != null) {
        if (line.isBlank() || line.strip().startsWith("#")) continue;
        List<String> c = MatchFile.cells(line);
        if (c.size() != 2 || c.get(0).isEmpty() || c.get(1).isEmpty()) {
          throw new IllegalStateException(resource + ": expected two columns in '" + line + "'");
        }
        if (out.put(c.get(0), c.get(1)) != null) throw new IllegalStateException(resource + ": '" + c.get(0) + "' is listed twice");
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return new FeedMapping(resource, Map.copyOf(out));
  }

  public Optional<String> get(String key) { return Optional.ofNullable(entries.get(key)); }

  /** The mapped value, or `key` itself when it is not listed. */
  public String apply(String key) { return entries.getOrDefault(key, key); }
}
