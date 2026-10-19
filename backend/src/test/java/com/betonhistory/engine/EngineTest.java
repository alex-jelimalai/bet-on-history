package com.betonhistory.engine;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/** The engine's behaviour, ported from the mockup's tests/simulator.js and extended. */
class EngineTest {

  private final FixtureBook book = SeedBook.get();
  private static final Duration HOUR = Duration.ofHours(1), DAY = Duration.ofDays(1);

  private static List<Pattern> presets() {
    return IntStream.range(0, Pattern.PRESETS.size()).mapToObj(i -> {
      Pattern.Preset p = Pattern.PRESETS.get(i);
      return new Pattern("p" + i, true, p.n(), p.trigger(), p.venue(), p.bet(), 10);
    }).toList();
  }

  private static String opponent(PlacedBet b) {
    return b.home() ? b.fixture().away().code() : b.fixture().home().code();
  }

  private List<String> entrants(String comp, String season) {
    return book.entrants(comp, season).stream().map(e -> e.team().code()).toList();
  }

  @Nested
  class Markets {
    @Test
    void settleLikeTheBook() {
      for (int i = 0; i < book.all().size(); i += 7) {
        Fixture f = book.all().get(i);
        long winners = Set.of(Market.HOME, Market.DRAW, Market.AWAY).stream().filter(m -> m.won(f)).count();
        assertThat(winners).isEqualTo(1);
        assertThat(Market.HOME_OR_DRAW.won(f)).isEqualTo(Market.HOME.won(f) || Market.DRAW.won(f));
        assertThat(Market.HOME_OR_AWAY.won(f)).isEqualTo(Market.HOME.won(f) || Market.AWAY.won(f));
        assertThat(Market.DRAW_OR_AWAY.won(f)).isEqualTo(Market.DRAW.won(f) || Market.AWAY.won(f));
        assertThat(Market.OVER.won(f)).isNotEqualTo(Market.UNDER.won(f));
        double dc = Market.HOME_OR_DRAW.price(f);
        assertThat(dc).isLessThanOrEqualTo(Market.HOME.price(f)).isLessThanOrEqualTo(Market.DRAW.price(f)).isGreaterThanOrEqualTo(1.01);
      }
    }

    @Test
    void settlementPaysStakeTimesOddsLessStake() {
      Fixture f = book.all().get(100);
      Settlement s = Settlement.of(f, Market.HOME, 10);
      assertThat(s.pl()).isEqualTo(s.won() ? Money.round2(10 * (s.odds() - 1)) : -10);
    }
  }

  @Nested
  class TeamViews {
    @Test
    void lastNReadsOnlyEarlierGamesMostRecentFirst() {
      Fixture f = book.all().get(5000);
      List<Outcome> form = book.lastN(f.home().code(), f.kickoff(), 5);
      assertThat(form).hasSize(5);
      assertThat(form).allMatch(o -> o.fixture().kickoff().isBefore(f.kickoff()));
      for (int i = 1; i < form.size(); i++) assertThat(form.get(i).fixture().kickoff()).isBeforeOrEqualTo(form.get(i - 1).fixture().kickoff());
    }

    @Test
    void aSingleTeamPlaysADoubleRoundRobin() {
      assertThat(book.scopeFixtures(new Scope(List.of("EPL"), "2023/24", List.of("arsenal")))).hasSize(38);
      assertThat(book.scopeFixtures(new Scope(List.of("LIGA"), "2023/24", List.of("arsenal")))).isEmpty();
    }

    @Test
    void formMixesCompetitions() {
      String club = entrants("UCL", "2023/24").stream().filter(t -> entrants("EPL", "2023/24").contains(t)).findFirst().orElseThrow();
      boolean mixed = book.teamFixtures(club).stream()
          .filter(f -> f.season().equals("2023/24") && f.competition().equals("EPL"))
          .anyMatch(f -> book.lastN(club, f.kickoff(), 5).stream().anyMatch(o -> o.fixture().competition().equals("UCL")));
      assertThat(mixed).isTrue();
      int ucl = (int) book.competitionFixtures("UCL", "2023/24").stream().filter(f -> f.involves(club)).count();
      assertThat(book.scopeFixtures(new Scope(List.of("EPL", "UCL"), "2023/24", List.of(club)))).hasSize(38 + ucl);
    }
  }

  @Nested
  class Features {
    @Test
    void matchweekOneHasNoHistoryAndKnockoutsNoTable() {
      for (Fixture f : book.all()) {
        FixtureBook.Pre p = book.pre(f.id());
        if (f.stage() == Stage.LEAGUE && f.round() == 1) {
          assertThat(p.home().played()).isZero();
          assertThat(p.home().formPoints()).isZero();
        }
        if (f.stage().knockout()) assertThat(p.home().position()).isNull();
        else assertThat(p.home().position()).isNotEqualTo(p.away().position());
      }
    }

    @Test
    void featuresOnlyCountGamesThatKickedOffStrictlyEarlier() {
      int sameInstant = 0;
      for (Fixture f : book.all()) {
        for (Team t : List.of(f.home(), f.away())) {
          long earlier = book.teamFixtures(t.code()).stream().filter(g -> g.season().equals(f.season())
              && g.competition().equals(f.competition()) && g.kickoff().isBefore(f.kickoff())).count();
          FixtureBook.SidePre side = t == f.home() ? book.pre(f.id()).home() : book.pre(f.id()).away();
          assertThat(side.played()).as("fixture %d %s", f.id(), t.name()).isEqualTo((int) earlier);
        }
      }
      /* And the case that makes it matter exists: games of one table at one instant. */
      for (int i = 1; i < book.all().size(); i++) {
        Fixture a = book.all().get(i - 1), b = book.all().get(i);
        if (a.kickoff().equals(b.kickoff()) && a.tableKey() != null && a.tableKey().equals(b.tableKey())) sameInstant++;
      }
      assertThat(sameInstant).isPositive();
    }
  }

  @Nested
  class Patterns {
    private final Scope scope = new Scope(List.of("EPL", "LIGA"), "2022/23", List.of("arsenal", "chelsea", "real-madrid", "getafe"));

    @Test
    void everyBetIsJustifiedByGamesStrictlyBeforeIt() {
      List<Pattern> patterns = presets();
      List<PlacedBet> bets = Backtester.run(book, scope, patterns);
      assertThat(bets.size()).isGreaterThan(20);
      for (PlacedBet b : bets) {
        List<Outcome> hist = book.teamFixtures(b.team().code()).stream()
            .filter(f -> f.season().equals(scope.season()) && f.kickoff().isBefore(b.fixture().kickoff()))
            .map(f -> Outcome.of(f, b.team().code())).toList();
        Pattern p = patterns.get(b.pattern());
        assertThat(p.fires(hist, b.home(), b.fixture().neutral(), opponent(b))).isTrue();
        assertThat(p.betType().market(b.home())).isEqualTo(b.settlement().market());
      }
    }

    @Test
    void betsAreTeamRelative() {
      assertThat(BetType.WIN.market(true)).isEqualTo(Market.HOME);
      assertThat(BetType.WIN.market(false)).isEqualTo(Market.AWAY);
      assertThat(BetType.LOSE_OR_DRAW.market(true)).isEqualTo(Market.DRAW_OR_AWAY);
      assertThat(BetType.LOSE_OR_DRAW.market(false)).isEqualTo(Market.HOME_OR_DRAW);
    }

    @Test
    void venueAndSwitchesAreRespected() {
      List<Pattern> homeOnly = presets().stream().map(p -> new Pattern(p.id(), true, p.n(), p.trigger(), "home", p.bet(), p.stake())).toList();
      assertThat(Backtester.run(book, scope, homeOnly)).allMatch(PlacedBet::home);
      List<Pattern> off = presets().stream().map(p -> new Pattern(p.id(), false, p.n(), p.trigger(), p.venue(), p.bet(), p.stake())).toList();
      assertThat(Backtester.run(book, scope, off)).isEmpty();
    }

    @Test
    void aHomeOnlyPatternNeverBetsANeutralFinal() {
      List<String> finalists = book.all().stream().filter(f -> f.stage() == Stage.FINAL)
          .flatMap(f -> java.util.stream.Stream.of(f.home().code(), f.away().code())).distinct().toList();
      List<Pattern> homeOnly = presets().stream().map(p -> new Pattern(p.id(), true, p.n(), p.trigger(), "home", p.bet(), p.stake())).toList();
      for (String season : book.seasons()) {
        assertThat(Backtester.run(book, new Scope(List.of("UCL", "UEL"), season, finalists), homeOnly))
            .noneMatch(b -> b.fixture().neutral());
      }
    }

    @Test
    void aLeagueBetCanBeTriggeredByAEuropeanResultButOnlyLandsInTheLeague() {
      List<String> clubs = entrants("UCL", "2023/24").stream().filter(t -> entrants("EPL", "2023/24").contains(t)).toList();
      List<PlacedBet> bets = Backtester.run(book, new Scope(List.of("EPL"), "2023/24", clubs), presets());
      assertThat(bets).isNotEmpty().allMatch(b -> b.fixture().competition().equals("EPL"));
      assertThat(bets).anyMatch(b -> {
        List<Fixture> prev = book.teamFixtures(b.team().code()).stream()
            .filter(f -> f.season().equals("2023/24") && f.kickoff().isBefore(b.fixture().kickoff())).toList();
        return !prev.isEmpty() && prev.get(prev.size() - 1).competition().equals("UCL");
      });
    }

    @Test
    void anEmptyRunBetsEveryGameFromTheFirstWhateverTheTrigger() {
      /* A meeting of two chosen clubs is one game, bet on from the home side. */
      Set<String> comps = Set.copyOf(scope.competitions());
      long games = scope.teams().stream().flatMap(t -> book.teamFixtures(t).stream()
          .filter(f -> f.season().equals(scope.season()) && f.played() && comps.contains(f.competition())
              && (f.home().code().equals(t) || !scope.teams().contains(f.home().code()))
              && BetType.LOSE_OR_DRAW.market(f.home().code().equals(t)).price(f) != null)).count();
      for (String trigger : List.of("W", "L", "O")) {
        List<PlacedBet> bets = Backtester.run(book, scope, List.of(new Pattern("x", true, 0, trigger, "any", "losedraw", 10)));
        assertThat(bets).hasSize((int) games);
      }
      assertThat(new Pattern("x", true, 0, "W", "away", "losedraw", 10).fires(List.of(), false, false, "getafe")).isTrue();
      assertThat(new Pattern("x", true, 0, "W", "away", "losedraw", 10).fires(List.of(), true, false, "getafe")).isFalse();
    }

    @Test
    void anExcludedOpponentIsNeverBetOnButItsGamesStillCountTowardsTheRun() {
      List<PlacedBet> all = Backtester.run(book, scope, List.of(new Pattern("x", true, 0, "W", "any", "win", 10)));
      String rival = opponent(all.get(0));
      List<PlacedBet> against = all.stream().filter(b -> opponent(b).equals(rival)).toList();
      assertThat(against).isNotEmpty();
      List<PlacedBet> kept = Backtester.run(book, scope, List.of(new Pattern("x", true, 0, "W", "any", "win", 10, List.of(rival))));
      assertThat(kept).hasSize(all.size() - against.size()).noneMatch(b -> opponent(b).equals(rival));

      /* A run pattern with the exclusion bets a subset of the same pattern
         without it, and never a different game: the rival's games still feed
         the run, so no bet moves to a later fixture. */
      for (Pattern.Preset pr : Pattern.PRESETS) {
        Pattern open = new Pattern("x", true, pr.n(), pr.trigger(), pr.venue(), pr.bet(), 10);
        Pattern shut = new Pattern("x", true, pr.n(), pr.trigger(), pr.venue(), pr.bet(), 10, List.of(rival));
        List<Long> expected = Backtester.run(book, scope, List.of(open)).stream()
            .filter(b -> !opponent(b).equals(rival)).map(b -> b.fixture().id()).toList();
        assertThat(Backtester.run(book, scope, List.of(shut)).stream().map(b -> b.fixture().id()).toList())
            .as(pr.name()).isEqualTo(expected);
      }
    }

    @Test
    void whenTwoChosenClubsMeetOnlyTheFollowedSideIsBetOn() {
      Pattern every = new Pattern("x", true, 0, "W", "any", "win", 10);
      List<String> pair = List.of("arsenal", "liverpool");
      Scope home = new Scope(List.of("EPL"), "2023/24", pair);
      assertThat(home.meeting()).isEqualTo("home");
      List<PlacedBet> bets = Backtester.run(book, home, List.of(every));
      List<PlacedBet> meetings = bets.stream().filter(b -> pair.contains(opponent(b))).toList();
      assertThat(meetings).isNotEmpty().allMatch(PlacedBet::home);
      assertThat(meetings.stream().map(b -> b.fixture().id()).distinct()).hasSize(meetings.size());

      Scope away = new Scope(List.of("EPL"), "2023/24", pair, "away");
      List<PlacedBet> awayBets = Backtester.run(book, away, List.of(every));
      assertThat(awayBets).hasSameSizeAs(bets);
      assertThat(awayBets.stream().filter(b -> pair.contains(opponent(b)))).isNotEmpty().noneMatch(PlacedBet::home);

      /* Each club's bets are its solo bets minus the meetings seen from the
         other side: the skipped game is not moved anywhere else. */
      for (String club : pair) {
        List<Long> alone = Backtester.run(book, new Scope(List.of("EPL"), "2023/24", List.of(club)), List.of(every)).stream()
            .filter(b -> b.home() || !pair.contains(opponent(b))).map(b -> b.fixture().id()).toList();
        assertThat(bets.stream().filter(b -> b.team().code().equals(club)).map(b -> b.fixture().id()).toList()).isEqualTo(alone);
      }
    }

    @Test
    void aMeetingSkippedForTheBetStillCountsTowardsTheRun() {
      List<String> pair = List.of("arsenal", "liverpool");
      for (Pattern.Preset pr : Pattern.PRESETS) {
        Pattern p = new Pattern("x", true, pr.n(), pr.trigger(), pr.venue(), pr.bet(), 10);
        List<PlacedBet> together = Backtester.run(book, new Scope(List.of("EPL"), "2023/24", pair), List.of(p));
        for (String club : pair) {
          List<Long> alone = Backtester.run(book, new Scope(List.of("EPL"), "2023/24", List.of(club)), List.of(p)).stream()
              .filter(b -> b.home() || !pair.contains(opponent(b))).map(b -> b.fixture().id()).toList();
          assertThat(together.stream().filter(b -> b.team().code().equals(club)).map(b -> b.fixture().id()).toList())
              .as(pr.name() + " " + club).isEqualTo(alone);
        }
      }
      assertThat(Meeting.HOME.follows(true, true)).isTrue();
      assertThat(Meeting.HOME.follows(false, true)).isFalse();
      assertThat(Meeting.AWAY.follows(false, true)).isTrue();
      assertThat(Meeting.AWAY.follows(true, false)).isTrue();
    }

    @Test
    void describeReadsAsASentence() {
      assertThat(new Pattern("x", true, 2, "W", "home", "win", 10).describe(c -> c))
          .isEqualTo("After 2 wins in a row, bet on the team to win, home games only");
      assertThat(new Pattern("x", true, 0, "W", "any", "lose", 10).describe(c -> c))
          .isEqualTo("Every game, bet on the team to lose");
      assertThat(new Pattern("x", true, 1, "L", "away", "win", 10, List.of("barcelona", "getafe", "girona"))
          .describe(c -> c.substring(0, 1).toUpperCase() + c.substring(1)))
          .isEqualTo("After a loss, bet on the team to win, away games only, not against Barcelona, Getafe and Girona");
    }

    @Test
    void summaryAddsUp() {
      List<PlacedBet> bets = Backtester.run(book, scope, presets());
      Summary s = Summary.ofBets(bets, 1000);
      double sum = Money.round2(bets.stream().mapToDouble(PlacedBet::pl).sum());
      assertThat(Math.abs(s.profit() - sum)).isLessThan(0.02);
      assertThat(s.equity()).hasSize(bets.size() + 1).first().isEqualTo(1000.0);
      assertThat(s.maxDrawdown()).isGreaterThanOrEqualTo(0);
      List<Grouping.Group> groups = Grouping.by(bets, b -> String.valueOf(b.pattern()), k -> k);
      assertThat(groups.stream().mapToInt(Grouping.Group::n).sum()).isEqualTo(bets.size());
    }
  }

  @Nested
  class Live {
    private final Instant now = Instant.parse("2026-09-24T09:00:00Z");
    private final LiveSeason season = LiveSeason.replay(book, now);
    private final LiveEngine.Strategy strat = new LiveEngine.Strategy(1, List.of("EPL"),
        List.of("man-city", "arsenal", "liverpool", "chelsea", "everton", "burnley"), presets(), true, now.minusSeconds(1));

    @Test
    void theReplayPutsTodayAFewWeeksIn() {
      assertThat(season.first()).isBefore(now);
      assertThat(season.last()).isAfter(now);
      assertThat(Duration.between(season.first(), now)).isBetween(Duration.ofDays(21), Duration.ofDays(70));
      assertThat(season.label()).isEqualTo("2026/27");
      for (LiveGame g : season.games()) {
        DayOfWeek shifted = g.kickoff().atZone(ZoneOffset.UTC).getDayOfWeek();
        assertThat(shifted).isEqualTo(g.source().kickoff().atZone(ZoneOffset.UTC).getDayOfWeek());
      }
    }

    @Test
    void aSignalNeverDependsOnAnUnfinishedGameAndItsStateFollowsTheClock() {
      Duration lead = HOUR.multipliedBy(3);
      int seen = 0;
      for (Instant clock = now; clock.isBefore(now.plus(DAY.multipliedBy(60))); clock = clock.plus(HOUR.multipliedBy(13))) {
        for (LiveEngine.Signal s : LiveEngine.signals(book, season, strat, clock, lead)) {
          seen++;
          Instant at = clock;
          assertThat(season.teamGames(s.team().code()).stream().filter(g -> g.kickoff().isBefore(s.game().kickoff())))
              .allMatch(g -> !g.finish().isAfter(at));
          LiveEngine.State want = !clock.isBefore(s.game().finish()) ? LiveEngine.State.SETTLED
              : !clock.isBefore(s.game().kickoff()) ? LiveEngine.State.INPLAY
              : !clock.isBefore(s.game().kickoff().minus(lead)) ? LiveEngine.State.DUE : LiveEngine.State.UPCOMING;
          assertThat(s.state()).isEqualTo(want);
          assertThat(s.game().kickoff()).isAfter(strat.since());
        }
      }
      assertThat(seen).isPositive();
      var paused = new LiveEngine.Strategy(1, strat.competitions(), strat.teams(), strat.patterns(), false, strat.since());
      assertThat(LiveEngine.signals(book, season, paused, now.plus(DAY.multipliedBy(30)), lead)).isEmpty();
    }

    @Test
    void aMeetingOfTwoFollowedClubsRaisesOneSignalFromTheFollowedSide() {
      Instant later = now.plus(DAY.multipliedBy(90));
      List<Pattern> every = List.of(new Pattern("x", true, 0, "W", "any", "win", 10));
      Set<String> followed = Set.copyOf(strat.teams());
      for (Meeting side : Meeting.values()) {
        var st = new LiveEngine.Strategy(4, strat.competitions(), strat.teams(), every, true, strat.since(), side);
        List<LiveEngine.Signal> meetings = LiveEngine.signals(book, season, st, later, HOUR).stream()
            .filter(s -> followed.contains((s.home() ? s.game().away() : s.game().home()).code())).toList();
        assertThat(meetings).as(side.name()).isNotEmpty().allMatch(s -> s.home() == (side == Meeting.HOME));
        assertThat(meetings.stream().map(s -> s.game().id()).distinct()).as(side.name()).hasSize(meetings.size());
        boolean otherSide = false;
        for (Instant clock = now; clock.isBefore(later); clock = clock.plus(HOUR.multipliedBy(13))) {
          for (LiveEngine.RadarRow r : LiveEngine.radar(book, season, st, clock)) {
            if (!r.otherSide()) continue;
            otherSide = true;
            boolean home = r.next().home().code().equals(r.team().code());
            assertThat(home).isNotEqualTo(side == Meeting.HOME);
            assertThat(followed).contains((home ? r.next().away() : r.next().home()).code());
            assertThat(r.fires()).isEmpty();
          }
        }
        assertThat(otherSide).as(side.name()).isTrue();
      }
    }

    @Test
    void anExcludedOpponentRaisesNoSignalAndNeverFiresOnTheRadar() {
      Instant later = now.plus(DAY.multipliedBy(60));
      List<Pattern> every = List.of(new Pattern("x", true, 0, "W", "any", "win", 10));
      var open = new LiveEngine.Strategy(3, strat.competitions(), strat.teams(), every, true, strat.since());
      List<LiveEngine.Signal> all = LiveEngine.signals(book, season, open, later, HOUR);
      LiveEngine.Signal first = all.get(0);
      String rival = first.home() ? first.game().away().code() : first.game().home().code();
      var shut = new LiveEngine.Strategy(3, strat.competitions(), strat.teams(),
          List.of(new Pattern("x", true, 0, "W", "any", "win", 10, List.of(rival))), true, strat.since());
      List<LiveEngine.Signal> kept = LiveEngine.signals(book, season, shut, later, HOUR);
      assertThat(kept).isNotEmpty().hasSizeLessThan(all.size())
          .noneMatch(s -> (s.home() ? s.game().away() : s.game().home()).code().equals(rival));
      for (Instant clock = now; clock.isBefore(later); clock = clock.plus(HOUR.multipliedBy(13))) {
        for (LiveEngine.RadarRow r : LiveEngine.radar(book, season, shut, clock)) {
          if (r.next() == null) continue;
          boolean against = (r.next().home().code().equals(r.team().code()) ? r.next().away() : r.next().home()).code().equals(rival);
          if (against) assertThat(r.fires()).isEmpty();
          if (against) assertThat(r.closest()).isNull();
        }
      }
    }

    @Test
    void theRadarWaitsOnAGameInAnotherCompetition() {
      List<String> clubs = new ArrayList<>(entrants("UCL", season.sourceSeason()));
      clubs.addAll(entrants("UEL", season.sourceSeason()));
      clubs.retainAll(entrants("EPL", season.sourceSeason()));
      var leagueOnly = new LiveEngine.Strategy(2, List.of("EPL"), clubs, presets(), true, now.minusSeconds(1));
      boolean waited = false;
      for (Instant clock = now; clock.isBefore(now.plus(DAY.multipliedBy(60))); clock = clock.plus(HOUR.multipliedBy(13))) {
        assertThat(LiveEngine.signals(book, season, leagueOnly, clock, HOUR)).allMatch(s -> s.game().competition().equals("EPL"));
        for (LiveEngine.RadarRow r : LiveEngine.radar(book, season, leagueOnly, clock)) {
          if (r.waits() == null) continue;
          waited = true;
          assertThat(r.waits().competition()).isNotEqualTo("EPL");
          assertThat(r.waits().kickoff()).isBefore(r.next().kickoff());
          assertThat(r.fires()).isEmpty();
        }
      }
      assertThat(waited).isTrue();
    }

    @Test
    void liveFormShowsOnlyResultsFinishedAtTheClockFromBeforeTheGame() {
      List<LiveGame> games = season.teamGames("arsenal");
      LiveGame done = games.get(10), next = games.get(11);
      Instant justBefore = done.finish().minusSeconds(1);
      assertThat(LiveEngine.form(book, season, next, "arsenal", justBefore, 5))
          .hasSize(5).noneMatch(x -> x.outcome().fixture().id() == done.source().id())
          .allMatch(x -> !x.kickoff().plus(LiveSeason.MATCH_LENGTH).isAfter(justBefore));
      assertThat(LiveEngine.form(book, season, next, "arsenal", done.finish(), 5).get(0).outcome().fixture().id())
          .isEqualTo(done.source().id());

      List<LiveEngine.FormLine> late = LiveEngine.form(book, season, done, "arsenal", season.last().plus(DAY), 5);
      assertThat(late).hasSize(5).allMatch(x -> x.kickoff().isBefore(done.kickoff()));
      assertThat(late).extracting(LiveEngine.FormLine::kickoff).isSortedAccordingTo(java.util.Comparator.reverseOrder());
    }

    @Test
    void liveFormBeforeTheSeasonStartsComesFromTheEarlierSeasonOnTheShiftedCalendar() {
      LiveGame opener = season.teamGames("arsenal").get(0);
      List<LiveEngine.FormLine> form = LiveEngine.form(book, season, opener, "arsenal", season.first(), 5);
      assertThat(form).hasSize(5).allMatch(x -> x.kickoff().isBefore(season.first())
          && x.kickoff().equals(x.outcome().fixture().kickoff().plus(season.shift()))
          && !x.outcome().fixture().season().equals(season.sourceSeason()));
    }

    @Test
    void nextAlertLandsOnAnOpenAlertWindow() {
      Duration lead = HOUR.multipliedBy(3);
      Instant at = LiveEngine.nextAlert(book, season, List.of(strat), now, lead).orElseThrow();
      assertThat(at).isAfter(now);
      assertThat(LiveEngine.signals(book, season, strat, at, lead))
          .anyMatch(s -> s.state() == LiveEngine.State.DUE && s.notifyAt().isAfter(now));
    }
  }
}
