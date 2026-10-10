package com.betonhistory.admin.feed;

import com.betonhistory.data.load.League;
import com.betonhistory.data.load.LoadException;
import com.betonhistory.data.load.MatchFile;
import com.betonhistory.data.load.SeasonLoader;
import java.io.IOException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Imports the current season from the configured {@link FeedProvider}. The
 * provider fetches each league's games; this maps the provider's club names
 * through its clubs.csv and writes each league through
 * {@link SeasonLoader#refresh}, in its own transaction. Prices move from day
 * to day, so an upcoming game is rewritten on every run until it is played.
 */
@Service
public class SeasonFeed {

  private static final Logger log = LoggerFactory.getLogger(SeasonFeed.class);
  /* Seasons are named in UK terms, as the league registry's are. */
  private static final ZoneId UK = ZoneId.of("Europe/London");

  public record Report(String provider, String season, List<SeasonLoader.Result> loaded, List<String> skipped,
      List<String> failed) {}

  private final FeedProvider provider;
  private final FeedMapping clubs;
  private final SeasonLoader loader;
  private final Clock clock;
  private final List<League> leagues;

  public SeasonFeed(FeedProperties props, List<FeedProvider> providers, SeasonLoader loader, Clock clock) {
    Map<String, FeedProvider> byId = providers.stream().collect(Collectors.toMap(FeedProvider::id, p -> p));
    this.provider = byId.get(props.provider());
    if (provider == null) {
      throw new IllegalStateException("boh.feed.provider: unknown provider '" + props.provider() + "' (known: "
          + String.join(", ", byId.keySet()) + ")");
    }
    this.clubs = FeedMapping.load(provider.id(), "clubs");
    this.loader = loader;
    this.clock = clock;
    Map<String, League> registry = League.registry();
    for (String prefix : props.leagues()) {
      if (!registry.containsKey(prefix)) {
        throw new IllegalStateException("boh.feed.leagues: unknown league '" + prefix + "' (known: "
            + String.join(", ", registry.keySet()) + ")");
      }
    }
    this.leagues = props.leagues().isEmpty() ? List.copyOf(registry.values())
        : props.leagues().stream().distinct().map(registry::get).toList();
  }

  public String provider() { return provider.id(); }

  public List<League> leagues() { return leagues; }

  /** A European season runs from about August to May, so July starts the next one. */
  public static int seasonStart(LocalDate day) { return day.getMonthValue() >= 7 ? day.getYear() : day.getYear() - 1; }

  public synchronized Report run() {
    int start = seasonStart(LocalDate.now(clock.withZone(UK)));
    String season = start + "/" + String.format(Locale.ROOT, "%02d", (start + 1) % 100);
    FeedProvider.Run run;
    try {
      run = provider.open(start);
    } catch (IOException | RuntimeException e) {
      log.warn("FEED {} could not start, so nothing was imported: {}", provider.id(), e.getMessage());
      return new Report(provider.id(), season, List.of(), List.of(), List.of(provider.id() + ": " + e.getMessage()));
    }

    List<SeasonLoader.Result> loaded = new ArrayList<>();
    List<String> skipped = new ArrayList<>();
    List<String> failed = new ArrayList<>();
    for (League league : leagues) {
      try {
        MatchFile games = run.league(league);
        if (games == null || !games.league().equals(league) || games.name().startYear() != start) {
          throw new IllegalStateException(provider.id() + " did not return " + league.prefix() + " " + season);
        }
        if (games.matches().isEmpty()) {
          skipped.add(league.prefix());
          log.info("FEED {} {}: no games published yet", league.prefix(), season);
          continue;
        }
        SeasonLoader.Result r = loader.refresh(clubs.entries().isEmpty() ? games : games.renamed(clubs::apply), clock.instant());
        loaded.add(r);
        log.info("FEED {}", r.describe());
      } catch (LoadException e) {
        failed.add(e.getMessage());
        log.warn("FEED failed {}", e.getMessage());
        e.problems().forEach(p -> log.warn("FEED   {}", p));
      } catch (IOException | RuntimeException e) {
        failed.add(league.prefix() + ": " + e.getMessage());
        log.warn("FEED failed {} from {}: {}", league.prefix(), provider.id(), e.toString());
      }
    }
    log.info("FEED done for {} from {}: {} loaded, {} with nothing yet, {} failed", season, provider.id(), loaded.size(),
        skipped.size(), failed.size());
    return new Report(provider.id(), season, List.copyOf(loaded), List.copyOf(skipped), List.copyOf(failed));
  }
}
