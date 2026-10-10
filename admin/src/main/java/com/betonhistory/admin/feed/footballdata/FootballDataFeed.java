package com.betonhistory.admin.feed.footballdata;

import com.betonhistory.admin.feed.FeedHttp;
import com.betonhistory.admin.feed.FeedProvider;
import com.betonhistory.data.load.League;
import com.betonhistory.data.load.MatchFile;
import java.io.IOException;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * football-data.co.uk, a free service. Each league has a season file, with
 * the games played so far and their prices, and one fixtures.csv lists the
 * next few days' games for every league with today's prices. Leagues are
 * found by the registry's division, which is this service's own code.
 */
@Component
public class FootballDataFeed implements FeedProvider {

  public static final String ID = "football-data";
  public static final String FIXTURES = "fixtures.csv";

  /** The service's files by path; null for one not published. */
  public interface Files {
    byte[] get(String path) throws IOException;
  }

  private final Files files;

  @Autowired
  FootballDataFeed(FootballDataProperties props) { this(new FeedHttp(props.baseUrl(), Map.of())::get); }

  public FootballDataFeed(Files files) { this.files = files; }

  @Override
  public String id() { return ID; }

  public static String seasonPath(int start, League league) {
    return String.format(Locale.ROOT, "mmz4281/%02d%02d/%s.csv", start % 100, (start + 1) % 100, league.division());
  }

  @Override
  public Run open(int start) throws IOException {
    /* Without it every upcoming game would look called off, so no league is
       imported until it can be fetched. */
    byte[] fixtures = fetch(FIXTURES);
    if (fixtures == null) throw new IOException(FIXTURES + " is not published");
    return league -> {
      MatchFile upcoming = MatchFile.upcoming(new MatchFile.Name(FIXTURES, league.prefix(), start), league, fixtures);
      String path = seasonPath(start, league);
      byte[] played = fetch(path);
      /* Before a league's first round there is no season file yet. If it is
         missing mid-season instead, the refresh refuses to drop results. */
      if (played == null) {
        return new MatchFile(new MatchFile.Name(FIXTURES + " (" + path + " not published)", league.prefix(), start),
            league, upcoming.matches(), upcoming.warnings());
      }
      return MatchFile.read(new MatchFile.Name(path, league.prefix(), start), league, played).plus(upcoming);
    };
  }

  private byte[] fetch(String path) throws IOException {
    try {
      return files.get(path);
    } catch (IOException e) {
      throw new IOException(path + ": " + e.getMessage(), e);
    }
  }
}
