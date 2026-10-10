package com.betonhistory.admin.feed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.betonhistory.data.load.League;
import com.betonhistory.data.load.MatchFile;
import java.io.IOException;
import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The provider-neutral part of the import, without a database. Writing is covered by FeedIT. */
class SeasonFeedTest {

  static final League EPL = League.registry().get("EnglandPL");
  static final Clock OCTOBER = Clock.fixed(Instant.parse("2030-10-09T08:00:00Z"), ZoneOffset.UTC);

  static FeedProperties props(String provider, List<String> leagues) {
    return new FeedProperties(true, "-", ZoneId.of("Europe/London"), provider, leagues);
  }

  static FeedProvider provider(String id, FeedProvider.Run run) {
    return new FeedProvider() {
      @Override public String id() { return id; }
      @Override public Run open(int seasonStart) throws IOException {
        if (run == null) throw new IOException("service unavailable");
        return run;
      }
    };
  }

  @Test
  void theSeasonTurnsOverInJuly() {
    assertThat(SeasonFeed.seasonStart(LocalDate.of(2026, 10, 10))).isEqualTo(2026);
    assertThat(SeasonFeed.seasonStart(LocalDate.of(2027, 6, 30))).isEqualTo(2026);
    assertThat(SeasonFeed.seasonStart(LocalDate.of(2027, 7, 1))).isEqualTo(2027);
  }

  @Test
  void theProviderIsChosenByIdAndLeaguesFromTheRegistry() {
    List<FeedProvider> providers = List.of(provider("one", null), provider("two", null));
    assertThatThrownBy(() -> new SeasonFeed(props("three", List.of()), providers, null, OCTOBER))
        .isInstanceOf(IllegalStateException.class).hasMessageContaining("unknown provider 'three'");
    assertThatThrownBy(() -> new SeasonFeed(props("one", List.of("EnglandPL", "Atlantis")), providers, null, OCTOBER))
        .isInstanceOf(IllegalStateException.class).hasMessageContaining("unknown league 'Atlantis'");
    assertThat(new SeasonFeed(props("two", List.of()), providers, null, OCTOBER).run().provider()).isEqualTo("two");
  }

  @Test
  void aProviderThatCannotStartImportsNothing() {
    var report = new SeasonFeed(props("down", List.of("EnglandPL")), List.of(provider("down", null)), null, OCTOBER).run();
    assertThat(report.season()).isEqualTo("2030/31");
    assertThat(report.loaded()).isEmpty();
    assertThat(report.failed()).containsExactly("down: service unavailable");
  }

  @Test
  void aLeagueWithNothingYetIsSkippedAndAWrongAnswerFails() {
    var empty = new SeasonFeed(props("quiet", List.of("EnglandPL")),
        List.of(provider("quiet", l -> MatchFile.of(new MatchFile.Name("quiet", l.prefix(), 2030), l, List.of()))), null, OCTOBER);
    assertThat(empty.run().skipped()).containsExactly("EnglandPL");

    /* A provider answering for last season is not trusted with this one. */
    var stale = new SeasonFeed(props("stale", List.of("EnglandPL")), List.of(provider("stale", l -> MatchFile.of(
        new MatchFile.Name("stale", l.prefix(), 2029), l, List.of(MatchFile.game(Instant.parse("2029-09-01T14:00:00Z"),
            "Northfield", "Harbour City", 1, 0, Map.of()))))), null, OCTOBER);
    assertThat(stale.run().failed()).singleElement().asString().contains("did not return EnglandPL 2030/31");
  }

  @Test
  void clubMappingsAreTwoColumns() {
    FeedMapping clubs = FeedMapping.load("test-licensed", "clubs");
    assertThat(clubs.apply("Northfield FC")).isEqualTo("Northfield");
    assertThat(clubs.apply("Anyone Else")).isEqualTo("Anyone Else");
    assertThat(FeedMapping.load("no-such-provider", "clubs").entries()).isEmpty();
  }

  @Test
  void feedsAreFetchedOverHttpsOnly() {
    assertThatThrownBy(() -> new FeedHttp(URI.create("http://example.invalid/"), Map.of()))
        .isInstanceOf(IllegalStateException.class);
  }
}
