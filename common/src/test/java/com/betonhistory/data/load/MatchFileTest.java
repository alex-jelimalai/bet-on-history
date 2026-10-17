package com.betonhistory.data.load;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Season files, read without a database. Clubs and prices here are made up. */
class MatchFileTest {

  static final League EPL = League.registry().get("EnglandPL");
  static final String HEADER = "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5,B365H,B365D,B365A";

  @TempDir Path dir;

  Path file(String name, String... lines) throws IOException {
    /* A byte-order mark and Windows line endings, as the published files have. */
    Path p = dir.resolve(name);
    Files.writeString(p, "﻿" + String.join("\r\n", lines) + "\r\n", StandardCharsets.UTF_8);
    return p;
  }

  @Test
  void theFileNameGivesTheLeagueAndSeason() {
    MatchFile.Name n = MatchFile.name(Path.of("/any/EnglandPL-2020-2021.csv"));
    assertThat(n.league()).isEqualTo("EnglandPL");
    assertThat(n.season()).isEqualTo("2020/21");
    assertThat(MatchFile.name(Path.of("EnglandPL-1999-2000.csv")).season()).isEqualTo("1999/00");
    for (String bad : List.of("EnglandPL-2020-2022.csv", "EnglandPL_2020_2021.csv", "EnglandPL-2020-2021.xlsx", "-2020-2021.csv")) {
      assertThatThrownBy(() -> MatchFile.name(Path.of(bad))).as(bad).isInstanceOf(LoadException.class);
    }
  }

  @Test
  void theRegistryKnowsThePremierLeague() {
    assertThat(EPL.division()).isEqualTo("E0");
    assertThat(EPL.code()).isEqualTo("EPL");
    assertThat(EPL.zone().getId()).isEqualTo("Europe/London");
  }

  @Test
  void readsColumnsByNameWithKickoffsInUtc() throws IOException {
    MatchFile mf = MatchFile.read(file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,12:30,Northfield,Harbour City,0,3,A,5.94,4.34,1.55,1.76,2.10,6.00,4.33,1.53",
        "E0,19/12/2020,15:00,Harbour City,Kingsbridge,2,2,D,2.10,3.40,3.60,1.90,1.95,,,",
        "E0,20/12/2020,16:30,Kingsbridge,Northfield,,,,2.50,3.20,2.90,,,2.45,3.25,2.95"), EPL);

    assertThat(mf.matches()).hasSize(3);
    MatchFile.Match first = mf.matches().get(0);
    assertThat(first.kickoff()).isEqualTo(Instant.parse("2020-09-12T11:30:00Z"));
    assertThat(first.home()).isEqualTo("Northfield");
    assertThat(first.homeGoals()).isZero();
    assertThat(first.awayGoals()).isEqualTo(3);
    assertThat(first.prices().get("avg")).isEqualTo(new MatchFile.Prices(5.94, 4.34, 1.55, 1.76, 2.10));
    /* B365 over/under columns are not in this file. */
    assertThat(first.prices().get("b365")).isEqualTo(new MatchFile.Prices(6.00, 4.33, 1.53, null, null));

    assertThat(mf.matches().get(1).kickoff()).isEqualTo(Instant.parse("2020-12-19T15:00:00Z"));
    assertThat(mf.matches().get(1).prices()).containsOnlyKeys("avg");
    assertThat(mf.matches().get(2).played()).isFalse();
    assertThat(mf.matches().get(2).prices().get("avg").over25()).isNull();
    assertThat(mf.warnings()).isEmpty();
  }

  @Test
  void olderLayoutsHaveNoTimeTwoDigitYearsAndOtherPriceNames() throws IOException {
    MatchFile mf = MatchFile.read(file("EnglandPL-2012-2013.csv",
        "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,BbAvH,BbAvD,BbAvA,BbAv>2.5,BbAv<2.5",
        "E0,18/08/12,Northfield,Westmoor Rovers,2,1,1.80,3.50,4.60,1.70,2.20"), EPL);
    MatchFile.Match m = mf.matches().get(0);
    /* 15:00 in London during summer time. */
    assertThat(m.kickoff()).isEqualTo(Instant.parse("2012-08-18T14:00:00Z"));
    assertThat(m.prices().get("avg")).isEqualTo(new MatchFile.Prices(1.80, 3.50, 4.60, 1.70, 2.20));
  }

  @Test
  void aRoundIsTheLaterOfTheTwoClubsGameCounts() throws IOException {
    /* Kingsbridge v Westmoor is put back a week, so Westmoor's next game is its first. */
    MatchFile mf = MatchFile.read(file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,H,,,,,,,,",
        "E0,19/09/2020,15:00,Harbour City,Kingsbridge,1,0,H,,,,,,,,",
        "E0,19/09/2020,15:00,Westmoor Rovers,Northfield,1,0,H,,,,,,,,",
        "E0,26/09/2020,15:00,Kingsbridge,Westmoor Rovers,1,0,H,,,,,,,,"), EPL);
    assertThat(mf.matches()).extracting(MatchFile.Match::round).containsExactly(1, 2, 2, 2);
  }

  @Test
  void anyBadRowRejectsTheWholeFileWithLineNumbers() throws IOException {
    Path p = file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,H,,,,,,,,",
        "E1,13/09/2020,15:00,Kingsbridge,Westmoor Rovers,1,0,H,,,,,,,,",
        "E0,13/09/2021,15:00,Harbour City,Kingsbridge,1,0,H,,,,,,,,",
        "E0,20/09/2020,15:00,Northfield,Harbour City,2,0,H,,,,,,,,",
        "E0,21/09/2020,15:00,Westmoor Rovers,Northfield,2,,H,,,,,,,,",
        "E0,22/09/2020,15:00,Northfield,Northfield,1,1,D,,,,,,,,",
        "E0,31/02/2021,15:00,Kingsbridge,Northfield,1,1,D,,,,,,,,");
    assertThatThrownBy(() -> MatchFile.read(p, EPL))
        .isInstanceOfSatisfying(LoadException.class, e -> assertThat(e.problems()).containsExactly(
            "line 3: division 'E1' is not E0 (Premier League)",
            "line 4: date 13/09/2021 is outside season 2020/21",
            "line 6: only one side has a score",
            "line 7: a club cannot play itself",
            "line 8: unreadable date '31/02/2021', expected DD/MM/YYYY"));
  }

  @Test
  void twoClubsMayMeetAgainLaterButNotTwiceInOneDay() throws IOException {
    Path p = file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,H,,,,,,,,",
        "E0,19/09/2020,15:00,Harbour City,Northfield,0,0,D,,,,,,,,",
        "E0,15/05/2021,15:00,Northfield,Harbour City,2,1,H,,,,,,,,");
    MatchFile mf = MatchFile.read(p, EPL);
    assertThat(mf.matches()).extracting(MatchFile.Match::meeting).containsExactly(1, 1, 2);
    assertThat(mf.matches()).extracting(MatchFile.Match::round).containsExactly(1, 2, 3);

    Path twice = file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,H,,,,,,,,",
        "E0,12/09/2020,17:30,Northfield,Harbour City,1,0,H,,,,,,,,");
    assertThatThrownBy(() -> MatchFile.read(twice, EPL))
        .isInstanceOfSatisfying(LoadException.class, e -> assertThat(e.problems())
            .containsExactly("line 3: Northfield v Harbour City appears twice on 12/09/2020"));
  }

  @Test
  void aRowWithNoGameInItIsIgnored() throws IOException {
    Path p = file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,H,,,,,,,,",
        ",,,,,,,,,,,#REF!,,,,",
        "E0,19/09/2020,15:00,Harbour City,Kingsbridge,0,1,A,,,,,,,,");
    assertThat(MatchFile.read(p, EPL).matches()).hasSize(2);
  }

  @Test
  void missingColumnsAreNamed() throws IOException {
    Path p = file("EnglandPL-2020-2021.csv", "Div,Date,HomeTeam,FTHG", "E0,12/09/2020,Northfield,1");
    assertThatThrownBy(() -> MatchFile.read(p, EPL))
        .isInstanceOfSatisfying(LoadException.class, e -> assertThat(e.problems())
            .containsExactly("missing column AwayTeam or AT", "missing column FTAG or AG"));
  }

  @Test
  void unusablePricesAreLeftOutAndCounted() throws IOException {
    MatchFile mf = MatchFile.read(file("EnglandPL-2020-2021.csv", HEADER,
        "E0,12/09/2020,15:00,Northfield,Harbour City,1,0,H,1.00,3.40,3.60,1.90,1.95,2.10,n/a,3.50"), EPL);
    assertThat(mf.matches().get(0).prices()).isEmpty();
    assertThat(mf.warnings()).containsExactly("2 incomplete or unusable 1X2 price sets were left out");
  }

  @Test
  void upcomingGamesAreReadForTheLeagueOnly() {
    /* The fixtures file lists every division and has no score columns. A
       broken row in another division does not matter to this league. */
    byte[] fixtures = String.join("\r\n", "\ufeffDiv,Date,Time,HomeTeam,AwayTeam,AvgH,AvgD,AvgA",
        "SP1,10/10/2020,20:00,Costa Azul,Sierra Alta,2.10,3.30,3.40",
        "E0,10/10/2020,15:00,Northfield,Harbour City,1.90,3.50,4.10",
        "E1,99/99/2020,xx,Kingsbridge,Kingsbridge,,,",
        "E0,11/10/2020,16:30,Kingsbridge,Westmoor Rovers,2.60,3.20,2.80").getBytes(StandardCharsets.UTF_8);
    MatchFile.Name name = new MatchFile.Name("fixtures.csv", "EnglandPL", 2020);

    MatchFile mf = MatchFile.upcoming(name, EPL, fixtures);
    assertThat(mf.matches()).extracting(MatchFile.Match::home).containsExactly("Northfield", "Kingsbridge");
    assertThat(mf.matches()).noneMatch(MatchFile.Match::played);
    assertThat(mf.matches().get(0).prices().get("avg")).isEqualTo(new MatchFile.Prices(1.90, 3.50, 4.10, null, null));

    /* A week without games is not an error. */
    byte[] none = "Div,Date,Time,HomeTeam,AwayTeam\nSP1,10/10/2020,20:00,Costa Azul,Sierra Alta\n".getBytes(StandardCharsets.UTF_8);
    assertThat(MatchFile.upcoming(name, EPL, none).matches()).isEmpty();
  }

  @Test
  void upcomingGamesJoinTheSeasonUnlessAlreadyPlayed() {
    byte[] season = String.join("\n", HEADER,
        "E0,03/10/2020,15:00,Northfield,Harbour City,2,1,H,1.90,3.50,4.10,,,,,",
        "E0,04/10/2020,15:00,Kingsbridge,Westmoor Rovers,0,0,D,2.60,3.20,2.80,,,,,").getBytes(StandardCharsets.UTF_8);
    /* The fixtures file still lists a game that the season file already has,
       and a play-off between two clubs that have already met. */
    byte[] fixtures = String.join("\n", "Div,Date,Time,HomeTeam,AwayTeam,AvgH,AvgD,AvgA",
        "E0,04/10/2020,15:00,Kingsbridge,Westmoor Rovers,2.55,3.20,2.85",
        "E0,10/10/2020,15:00,Harbour City,Kingsbridge,2.20,3.30,3.30",
        "E0,15/05/2021,15:00,Northfield,Harbour City,2.00,3.40,3.80").getBytes(StandardCharsets.UTF_8);

    MatchFile mf = MatchFile.read(new MatchFile.Name("mmz4281/2021/E0.csv", "EnglandPL", 2020), EPL, season)
        .plus(MatchFile.upcoming(new MatchFile.Name("fixtures.csv", "EnglandPL", 2020), EPL, fixtures));

    assertThat(mf.name().file()).isEqualTo("mmz4281/2021/E0.csv + fixtures.csv");
    assertThat(mf.name().season()).isEqualTo("2020/21");
    assertThat(mf.matches()).extracting(MatchFile.Match::home).containsExactly("Northfield", "Kingsbridge", "Harbour City", "Northfield");
    assertThat(mf.matches().get(1).played()).isTrue();
    assertThat(mf.matches().get(1).prices().get("avg").home()).isEqualTo(2.60);
    assertThat(mf.matches()).extracting(MatchFile.Match::round).containsExactly(1, 1, 2, 3);
    assertThat(mf.matches()).extracting(MatchFile.Match::meeting).containsExactly(1, 1, 1, 2);
  }

  @Test
  void gamesFromAFeedGetTheSameChecksAsAFile() {
    MatchFile.Name name = new MatchFile.Name("licensed feed", "EnglandPL", 2020);
    var ok = MatchFile.of(name, EPL, List.of(
        MatchFile.game(Instant.parse("2020-10-10T14:00:00Z"), "Harbour City", "Kingsbridge", null, null,
            Map.of("acme", new MatchFile.Prices(2.10, 3.40, 3.60, 1.90, 1.00))),
        MatchFile.game(Instant.parse("2020-10-03T14:00:00Z"), "Northfield", "Harbour City", 2, 0,
            Map.of("acme", new MatchFile.Prices(1.00, 3.40, 3.60, null, null)))));
    /* Sorted by kick-off, dated in the league's zone, rounds worked out. An
       unusable over/under pair goes, and so does a set with a bad 1X2 price. */
    assertThat(ok.matches()).extracting(MatchFile.Match::home).containsExactly("Northfield", "Harbour City");
    assertThat(ok.matches()).extracting(MatchFile.Match::round).containsExactly(1, 2);
    assertThat(ok.matches().get(1).prices().get("acme")).isEqualTo(new MatchFile.Prices(2.10, 3.40, 3.60, null, null));
    assertThat(ok.matches().get(0).prices()).isEmpty();
    assertThat(ok.warnings()).containsExactly("1 incomplete or unusable 1X2 price sets were left out");

    Instant k = Instant.parse("2020-10-10T14:00:00Z");
    assertThatThrownBy(() -> MatchFile.of(name, EPL, List.of(
        MatchFile.game(Instant.parse("2021-10-10T14:00:00Z"), "Northfield", "Harbour City", null, null, null),
        MatchFile.game(k, "Kingsbridge", "Kingsbridge", null, null, null),
        MatchFile.game(k, "Westmoor Rovers", "Ashvale", 1, null, null),
        MatchFile.game(k, "Brookmere", "", null, null, null),
        MatchFile.game(null, "Brookmere", "Ashvale", null, null, null),
        MatchFile.game(k, "Ashvale", "Brookmere", 0, 0, Map.of("Bad Source", new MatchFile.Prices(2, 3, 4, null, null))))))
        .isInstanceOfSatisfying(LoadException.class, e -> assertThat(e.problems()).containsExactly(
            "game 1 (Northfield v Harbour City): date 10/10/2021 is outside season 2020/21",
            "game 2 (Kingsbridge v Kingsbridge): a club cannot play itself",
            "game 3 (Westmoor Rovers v Ashvale): only one side has a score",
            "game 4 (Brookmere v ): no away club",
            "game 5 (Brookmere v Ashvale): no kick-off time",
            "game 6 (Ashvale v Brookmere): price source 'Bad Source' is not lower case letters, digits and hyphens"));
  }

  @Test
  void renamedClubsAreCheckedAgain() {
    var mf = MatchFile.of(new MatchFile.Name("feed", "EnglandPL", 2020), EPL, List.of(
        MatchFile.game(Instant.parse("2020-10-03T14:00:00Z"), "Northfield FC", "Harbour City", 2, 0, null),
        MatchFile.game(Instant.parse("2020-10-03T19:00:00Z"), "Northfield", "Harbour City", null, null, null)));
    assertThat(mf.renamed(n -> n.replace(" FC", " Town")).matches()).extracting(MatchFile.Match::home)
        .containsExactly("Northfield Town", "Northfield");
    /* Two of the feed's names for one club would make one day's game twice. */
    assertThatThrownBy(() -> mf.renamed(n -> n.replace(" FC", "")))
        .isInstanceOfSatisfying(LoadException.class, e -> assertThat(e.problems())
            .containsExactly("game 2 (Northfield v Harbour City): Northfield v Harbour City appears twice on 03/10/2020"));
  }

  @Test
  void clubCodesMatchWhatStrategiesStore() {
    assertThat(MatchFile.teamCode("Nott'm Forest")).isEqualTo("nott-m-forest");
    assertThat(MatchFile.teamCode("Man United")).isEqualTo("man-united");
    assertThat(MatchFile.teamCode("Atlético Madrid")).isEqualTo("atletico-madrid");
  }

  @Test
  void quotedCellsMayHoldCommas() {
    assertThat(MatchFile.cells("E0,\"Smith, J\",\"say \"\"hi\"\"\",")).containsExactly("E0", "Smith, J", "say \"hi\"", "");
  }
}
