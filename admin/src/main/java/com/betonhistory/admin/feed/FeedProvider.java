package com.betonhistory.admin.feed;

import com.betonhistory.data.load.League;
import com.betonhistory.data.load.MatchFile;
import java.io.IOException;

/**
 * A service the current season is imported from, such as football-data.co.uk
 * or a licensed data feed. A provider only fetches and translates. Everything
 * else is shared: {@link SeasonFeed} picks the leagues and season to ask for,
 * maps club names, and writes through SeasonLoader.refresh, which checks every
 * game again and never drops a stored result.
 *
 * A new provider is a Spring bean implementing this, with its settings under
 * boh.feed.<id>, chosen with boh.feed.provider. README, "Adding a feed
 * provider", has the steps.
 */
public interface FeedProvider {

  /** What boh.feed.provider names it by, and its folder for mapping files under data-load/feeds. */
  String id();

  /**
   * Starts one import of the season that starts in `seasonStart` (2026 for
   * 2026/27). Anything every league shares, such as one file of all upcoming
   * games, is fetched here. If this throws, nothing is imported this time.
   */
  Run open(int seasonStart) throws IOException;

  /** One import. */
  interface Run {
    /**
     * Every game the provider has for this league in the season: played ones
     * with their scores, upcoming ones with today's prices. Build it with
     * {@link MatchFile#of}. No games yet is an empty one, not an error.
     * Throwing skips this league only.
     */
    MatchFile league(League league) throws IOException;
  }
}
