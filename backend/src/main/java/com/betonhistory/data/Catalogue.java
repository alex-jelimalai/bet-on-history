package com.betonhistory.data;

import com.betonhistory.engine.FixtureBook;
import com.betonhistory.engine.LiveSeason;
import java.util.List;
import java.util.Optional;

/**
 * One consistent snapshot of the active dataset: its competitions, the fixture
 * book built from it, and the live calendar. Replaced as a whole when the data
 * changes, never mutated.
 */
public record Catalogue(Dataset dataset, List<Competition> competitions, FixtureBook book, LiveSeason liveSeason) {

  public static Catalogue empty() {
    return new Catalogue(null, List.of(), new FixtureBook(List.of(), java.util.Map.of(), List.of()), null);
  }

  public boolean isEmpty() { return dataset == null || book.all().isEmpty(); }

  public Optional<Competition> competition(String code) {
    return competitions.stream().filter(c -> c.code().equals(code)).findFirst();
  }

  public String competitionName(String code) { return competition(code).map(Competition::name).orElse(code); }
}
