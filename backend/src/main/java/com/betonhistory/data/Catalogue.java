package com.betonhistory.data;

import com.betonhistory.engine.Fixture;
import com.betonhistory.engine.FixtureBook;
import com.betonhistory.engine.LiveSeason;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * One consistent snapshot of the active dataset: its competitions, the fixture
 * book built from it, and the live calendar. Replaced as a whole when the data
 * changes, never mutated.
 *
 * Only competitions with at least one game are listed, and each carries the
 * seasons it has games in, so people are never offered a league or season
 * the data does not cover.
 */
public record Catalogue(Dataset dataset, List<Competition> competitions, FixtureBook book, LiveSeason liveSeason,
    Map<String, List<String>> seasonsByCompetition) {

  public Catalogue(Dataset dataset, List<Competition> competitions, FixtureBook book, LiveSeason liveSeason) {
    this(dataset, competitions, book, liveSeason, coverage(book));
  }

  public Catalogue {
    Map<String, List<String>> covered = seasonsByCompetition;
    competitions = competitions.stream().filter(c -> covered.containsKey(c.code())).toList();
    seasonsByCompetition = Map.copyOf(seasonsByCompetition);
  }

  public static Catalogue empty() {
    return new Catalogue(null, List.of(), new FixtureBook(List.of(), Map.of(), List.of()), null);
  }

  public boolean isEmpty() { return dataset == null || book.all().isEmpty(); }

  public Optional<Competition> competition(String code) {
    return competitions.stream().filter(c -> c.code().equals(code)).findFirst();
  }

  public String competitionName(String code) { return competition(code).map(Competition::name).orElse(code); }

  /** Seasons in which any listed competition has games, oldest first. */
  public List<String> seasons() {
    Set<String> any = new HashSet<>();
    seasonsByCompetition.values().forEach(any::addAll);
    return book.seasons().stream().filter(any::contains).toList();
  }

  public List<String> seasonsOf(String competition) { return seasonsByCompetition.getOrDefault(competition, List.of()); }

  private static Map<String, List<String>> coverage(FixtureBook book) {
    Map<String, Set<String>> seen = new HashMap<>();
    for (Fixture f : book.all()) seen.computeIfAbsent(f.competition(), k -> new HashSet<>()).add(f.season());
    Map<String, List<String>> out = new LinkedHashMap<>();
    seen.forEach((comp, s) -> out.put(comp, book.seasons().stream().filter(s::contains).toList()));
    return out;
  }
}
