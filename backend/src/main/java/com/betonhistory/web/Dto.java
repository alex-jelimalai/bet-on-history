package com.betonhistory.web;

import com.betonhistory.engine.Grouping;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Wire types, field for field as in docs/api.md. */
public final class Dto {
  private Dto() {}

  public record TeamRef(String code, String name, String countryCode) {}

  public record CompetitionDto(String code, String name, String kind, String countryCode, String shortName,
                               List<String> seasons) {}

  public record DatasetDto(String code, String name, boolean synthetic) {}

  public record LiveSeasonRef(String label, String sourceSeason) {}

  public record CatalogueDto(DatasetDto dataset, List<CompetitionDto> competitions, List<String> seasons,
                             LiveSeasonRef liveSeason) {}

  public record Entrants(String season, Map<String, List<TeamRef>> competitions) {}

  public record MarketDto(String id, String label, String name, String key) {}

  public record MarketGroupDto(String title, List<String> ids) {}

  public record TriggerDto(String id, String label, String one, String many) {}

  public record BetTypeDto(String id, String label, @JsonProperty("short") String shortLabel, String homeMarket,
                           String awayMarket) {}

  public record VenueDto(String id, String label) {}

  public record PresetPattern(int n, String trigger, String venue, String bet) {}

  public record PresetDto(String name, String hint, PresetPattern pattern) {}

  public record Meta(List<MarketDto> markets, List<MarketGroupDto> marketGroups, List<TriggerDto> triggers,
                     List<BetTypeDto> bets, List<VenueDto> venues, List<PresetDto> presets) {}

  public record FixtureCard(long id, String competition, String stage, int round, String roundLabel, String groupLabel,
                            Integer leg, boolean neutral, Instant kickoff, TeamRef home, TeamRef away) {}

  public record ScopeFixtures(List<String> teams, List<FixtureCard> fixtures) {}

  public record FormGame(long fixtureId, Instant kickoff, String competition, String stage, int round, String roundLabel,
                         String groupLabel, Integer leg, boolean home, boolean neutral, String opponent, int goalsFor,
                         int goalsAgainst, String result) {}

  public record SidePreview(TeamRef team, int played, double ppg, Integer position, List<FormGame> form) {}

  public record FirstLeg(String home, String away, int homeGoals, int awayGoals) {}

  public record MarketPrice(String id, double price) {}

  public record FixturePreview(FixtureCard fixture, SidePreview home, SidePreview away, FirstLeg firstLeg,
                               List<MarketPrice> markets) {}

  public record RevealRequest(String market, Double stake) {}

  public record BetResult(String market, double odds, double stake, boolean won, double pl) {}

  public record Tie(String winner, String loser, int winnerGoals, int loserGoals, String via,
                    @JsonProperty("final") boolean isFinal) {}

  public record Reveal(int homeGoals, int awayGoals, List<String> winningMarkets, BetResult bet, Tie tie) {}

  public record SummaryLine(double stake, double odds, boolean won, double pl) {}

  public record SummaryRequest(double bankroll, List<SummaryLine> bets) {}

  public record SummaryDto(int n, int won, double staked, double returned, double profit, double roi, double hit,
                           double avgOdds, double maxDrawdown, int worstRun, double t, int ruinAt, double bankroll,
                           @JsonProperty("final") double finalBalance, List<Double> equity) {}

  public record PreviewRequest(Scope scope, List<Pattern> patterns) {}

  public record BacktestRequest(Scope scope, List<Pattern> patterns, double bankroll) {}

  public record BacktestPreview(int gamesInScope, List<String> teams, int[] fires) {}

  public record BetDto(FixtureCard fixture, int homeGoals, int awayGoals, TeamRef team, boolean home, int pattern,
                       String market, double odds, double stake, boolean won, double pl, double balance) {}

  public record BacktestResult(List<String> teams, SummaryDto summary, List<BetDto> bets, List<Grouping.Group> byPattern,
                               List<Grouping.Group> byTeam, List<Grouping.Group> byCompetition) {}

  public record StrategyInput(String name, Scope scope, List<Pattern> patterns, double bankroll) {}

  public record LiveSeasonDto(String label, Instant firstKickoff, Instant lastKickoff, boolean synthetic,
                              boolean demoClock, Instant serverNow) {}

  public record LiveStrategyInput(Long savedStrategyId, String name, List<String> competitions, List<String> teams,
                                  List<Pattern> patterns, Instant clock) {}

  public record LiveStrategyPatch(String name, List<String> competitions, List<String> teams, Boolean active) {}

  public record LiveGameDto(String id, String competition, String stage, int round, String roundLabel, String groupLabel,
                            Integer leg, Instant kickoff, Instant finish, boolean neutral, TeamRef home, TeamRef away,
                            Integer homeGoals, Integer awayGoals) {}

  public record SignalDto(String id, long strategyId, int patternIndex, Pattern pattern, TeamRef team, boolean home,
                          LiveGameDto game, String market, double odds, double stake, Instant notifyAt, String state,
                          Boolean won, Double pl) {}

  public record Closest(int pattern, int need) {}

  public record RadarRowDto(TeamRef team, LiveGameDto next, LiveGameDto waits, List<Integer> fires, Closest closest) {}

  public record LiveBoard(Instant clock, int seasonWeek, List<SignalDto> signals, Map<String, List<RadarRowDto>> radar,
                          Map<String, String> marks) {}

  public record LiveForm(List<FormGame> home, List<FormGame> away) {}

  public record MarkRequest(String mark) {}

  public record NextAlertRequest(Instant clock, long lead) {}

  public record NextAlert(Instant clock) {}
}
