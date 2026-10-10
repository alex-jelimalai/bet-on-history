package com.betonhistory.admin.feed.footballdata;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.betonhistory.data.load.League;
import com.betonhistory.data.load.MatchFile;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Which files are asked for and how they combine. Clubs and prices are made up. */
class FootballDataFeedTest {

  static final League EPL = League.registry().get("EnglandPL");

  final Map<String, String> files = new HashMap<>();
  final FootballDataFeed feed = new FootballDataFeed(path -> files.containsKey(path) && files.get(path) != null
      ? files.get(path).getBytes(UTF_8) : null);

  @Test
  void aSeasonFileIsNamedByItsTwoYearsAndDivision() {
    assertThat(FootballDataFeed.seasonPath(2026, EPL)).isEqualTo("mmz4281/2627/E0.csv");
    assertThat(FootballDataFeed.seasonPath(2099, EPL)).isEqualTo("mmz4281/9900/E0.csv");
  }

  @Test
  void nothingStartsWithoutTheFixturesFile() {
    assertThatThrownBy(() -> feed.open(2030)).isInstanceOf(IOException.class).hasMessageContaining("fixtures.csv");
  }

  @Test
  void playedAndUpcomingGamesCombine() throws IOException {
    files.put("fixtures.csv", "Div,Date,Time,HomeTeam,AwayTeam,AvgH,AvgD,AvgA\n"
        + "E0,12/10/2030,15:00,Harbour City,Kingsbridge,2.10,3.40,3.60\n");
    MatchFile before = feed.open(2030).league(EPL);
    assertThat(before.name().file()).isEqualTo("fixtures.csv (mmz4281/3031/E0.csv not published)");
    assertThat(before.matches()).hasSize(1);

    files.put("mmz4281/3031/E0.csv", "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG\nE0,05/10/2030,15:00,Northfield,Harbour City,2,0\n");
    MatchFile after = feed.open(2030).league(EPL);
    assertThat(after.name().file()).isEqualTo("mmz4281/3031/E0.csv + fixtures.csv");
    assertThat(after.matches()).extracting(MatchFile.Match::played).containsExactly(true, false);
  }
}
