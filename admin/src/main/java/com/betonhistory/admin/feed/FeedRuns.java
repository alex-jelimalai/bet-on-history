package com.betonhistory.admin.feed;

import com.betonhistory.admin.jobs.Job;
import com.betonhistory.data.load.League;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;

/** One run of the season feed, reported as a job: one line per league, as the log has them. */
@Service
public class FeedRuns {

  private final SeasonFeed feed;

  public FeedRuns(SeasonFeed feed) { this.feed = feed; }

  public Job.Result run() {
    SeasonFeed.Report r = feed.run();
    List<String> lines = new ArrayList<>();
    r.loaded().forEach(l -> lines.add("LOADED " + l.describe()));
    r.skipped().forEach(s -> lines.add("NO GAMES YET " + s));
    r.failed().forEach(f -> lines.add("FAILED " + f));
    String summary = r.season() + " from " + r.provider() + ": " + r.loaded().size() + " loaded, " + r.skipped().size()
        + " with nothing yet, " + r.failed().size() + " failed";
    return new Job.Result(Job.Result.of(r.loaded().size() + r.skipped().size(), r.failed().size()), summary, lines);
  }

  /** For the pages: the leagues a run asks for. */
  public List<String> leagues() { return feed.leagues().stream().map(League::prefix).toList(); }

  public String provider() { return feed.provider(); }
}
