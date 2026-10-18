package com.betonhistory.admin.web;

import com.betonhistory.admin.AdminProperties;
import com.betonhistory.admin.feed.FeedProperties;
import com.betonhistory.admin.feed.FeedRuns;
import com.betonhistory.admin.jobs.Job;
import com.betonhistory.admin.jobs.Jobs;
import com.betonhistory.admin.load.SeasonFileLoads;
import com.betonhistory.admin.purge.DatasetPurger;
import com.betonhistory.data.load.League;
import com.betonhistory.data.load.MatchFile;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.support.CronExpression;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

/**
 * The admin pages: what is loaded, the feed and its schedule, and the job
 * history, with forms to run the feed, upload season files and clear
 * synthetic data. Each action runs as a job, refused while another is running.
 */
@Controller
class Pages {

  /* Matches server.tomcat.max-part-count, less the CSRF field. */
  static final int MAX_FILES = 20;
  private static final String BUSY = "Another job is running. Try again when it has finished.";

  private final Jobs jobs;
  private final FeedRuns feed;
  private final FeedProperties feedProps;
  private final SeasonFileLoads loads;
  private final DatasetPurger purger;
  private final Overview overview;
  private final Accounts accounts;
  private final Views views;
  private final Clock clock;

  Pages(Jobs jobs, FeedRuns feed, FeedProperties feedProps, SeasonFileLoads loads, DatasetPurger purger,
      Overview overview, Accounts accounts, AdminProperties props, Clock clock) {
    this.jobs = jobs;
    this.feed = feed;
    this.feedProps = feedProps;
    this.loads = loads;
    this.purger = purger;
    this.overview = overview;
    this.accounts = accounts;
    this.views = new Views(props.admin().zone());
    this.clock = clock;
  }

  @GetMapping("/login")
  String login(@RequestParam(required = false) String error, @RequestParam(required = false) String locked,
      @RequestParam(required = false) String out, Model model) {
    /* One message for every failed sign-in, whatever went wrong. */
    if (error != null) model.addAttribute("problem", "That email and password do not match an admin account.");
    if (locked != null) model.addAttribute("problem", "Too many failed sign-ins for this email. Try again in a few minutes.");
    if (out != null) model.addAttribute("notice", "You have signed out.");
    return "login";
  }

  record Dataset(String code, boolean synthetic, List<DataRow> rows) {}

  record DataRow(String competition, String competitionName, String season, int clubs, int games, int played,
      String from, String lastResult, String nextGame, String sources) {}

  record FeedView(boolean enabled, String provider, String cron, String zone, String leagues, String nextRun) {}

  @GetMapping("/")
  String dashboard(@AuthenticationPrincipal AdminUser me, Model model) {
    Map<String, Dataset> datasets = new LinkedHashMap<>();
    for (Overview.Dataset d : overview.datasets()) datasets.put(d.code(), new Dataset(d.code(), d.synthetic(), new ArrayList<>()));
    for (Overview.Row r : overview.rows(clock.instant())) {
      Dataset ds = datasets.get(r.dataset());
      if (ds == null) continue;
      ds.rows().add(new DataRow(r.competition(), r.competitionName(), r.season(), r.clubs(), r.games(),
          r.played(), views.day(r.firstGame()), views.day(r.lastResult()), views.when(r.nextGame()),
          r.sources() == null ? "none" : r.sources()));
    }
    String next = "";
    if (feedProps.enabled()) {
      ZonedDateTime at = CronExpression.parse(feedProps.cron()).next(ZonedDateTime.now(clock.withZone(feedProps.zone())));
      next = at == null ? "" : views.when(at.toInstant());
    }
    model.addAttribute("me", me);
    model.addAttribute("datasets", List.copyOf(datasets.values()));
    model.addAttribute("synthetic", datasets.values().stream().anyMatch(Dataset::synthetic));
    model.addAttribute("dataVersion", overview.dataVersion());
    model.addAttribute("feed", new FeedView(feedProps.enabled(), feed.provider(), feedProps.cron(), feedProps.zone().getId(),
        String.join(", ", feed.leagues()), next));
    model.addAttribute("jobs", jobs.recent(25).stream().map(views::job).toList());
    model.addAttribute("busy", jobs.busy());
    model.addAttribute("maxFiles", MAX_FILES);
    model.addAttribute("leagues", String.join(", ", League.registry().keySet()));
    model.addAttribute("zone", views.zone());
    return "dashboard";
  }

  /** Every account, most recently signed in first, and the sign-ups per channel for judging where to promote. */
  @GetMapping("/users")
  String users(@AuthenticationPrincipal AdminUser me, Model model) {
    List<Accounts.Row> rows = accounts.all();
    model.addAttribute("me", me);
    model.addAttribute("users", rows.stream().map(r -> new UserRow(r.id(), r.name(), r.email(), r.admin(), r.demo(),
        views.when(r.createdAt()), r.lastLoginAt() == null ? "never" : views.when(r.lastLoginAt()),
        r.plan() == null ? "" : r.plan() + " (" + r.planStatus() + ")", source(r.signupRef()))).toList());
    model.addAttribute("signedIn", rows.stream().filter(r -> r.lastLoginAt() != null).count());
    model.addAttribute("sources", accounts.bySource(clock.instant()).stream()
        .map(s -> new SourceRow(source(s.ref()), s.last7(), s.last30(), s.total())).toList());
    model.addAttribute("zone", views.zone());
    return "users";
  }

  private static String source(String ref) { return ref == null ? "(no tag)" : ref; }

  record UserRow(long id, String name, String email, boolean admin, boolean demo, String registered, String lastSignIn,
      String plan, String source) {}

  record SourceRow(String source, long last7, long last30, long total) {}

  @GetMapping("/jobs/{id}")
  String job(@PathVariable long id, @AuthenticationPrincipal AdminUser me, Model model) {
    Job job = jobs.byId(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    model.addAttribute("me", me);
    model.addAttribute("job", views.job(job));
    model.addAttribute("zone", views.zone());
    return "job";
  }

  @PostMapping("/feed/run")
  String runFeed(@AuthenticationPrincipal AdminUser me, RedirectAttributes flash) {
    OptionalLong id = jobs.startIfIdle(Job.Kind.FEED, Job.StartedBy.USER, me.id(), feed::run);
    if (id.isEmpty()) {
      flash.addFlashAttribute("problem", BUSY);
      return "redirect:/";
    }
    flash.addFlashAttribute("notice", "The feed is running. Its result shows here when it finishes.");
    return "redirect:/jobs/" + id.getAsLong();
  }

  @PostMapping("/load")
  String load(@RequestParam(name = "files", required = false) List<MultipartFile> files,
      @AuthenticationPrincipal AdminUser me, RedirectAttributes flash) {
    List<MultipartFile> chosen = files == null ? List.of() : files.stream().filter(f -> !f.isEmpty()).toList();
    if (chosen.isEmpty()) return problem(flash, "Choose at least one season file.");
    if (chosen.size() > MAX_FILES) return problem(flash, "Upload at most " + MAX_FILES + " files at a time.");
    List<SeasonFileLoads.Item> items = new ArrayList<>();
    for (MultipartFile f : chosen) {
      if (f.getSize() > MatchFile.MAX_BYTES) return problem(flash, "Each file must be " + (MatchFile.MAX_BYTES >> 20) + " MB or smaller.");
      items.add(SeasonFileLoads.Item.upload(baseName(f.getOriginalFilename()), bytes(f)));
    }
    OptionalLong id = jobs.runIfIdle(Job.Kind.LOAD, Job.StartedBy.USER, me.id(), () -> loads.load(items));
    if (id.isEmpty()) return problem(flash, BUSY);
    return "redirect:/jobs/" + id.getAsLong();
  }

  @PostMapping("/purge")
  String purge(@RequestParam(required = false) String confirm, @AuthenticationPrincipal AdminUser me,
      RedirectAttributes flash) {
    if (!"yes".equals(confirm)) return problem(flash, "Tick the box to confirm clearing the synthetic data.");
    OptionalLong id = jobs.runIfIdle(Job.Kind.PURGE, Job.StartedBy.USER, me.id(),
        () -> DatasetPurger.report(purger.purgeSynthetic()));
    if (id.isEmpty()) return problem(flash, BUSY);
    return "redirect:/jobs/" + id.getAsLong();
  }

  @ExceptionHandler(MultipartException.class)
  String uploadRejected(RedirectAttributes flash) {
    return problem(flash, "That upload was too large or had too many files. Send at most " + MAX_FILES
        + " files of up to " + (MatchFile.MAX_BYTES >> 20) + " MB each, 100 MB in all.");
  }

  private static String problem(RedirectAttributes flash, String message) {
    flash.addFlashAttribute("problem", message);
    return "redirect:/";
  }

  /* The browser's name for the file, reduced to a bare name. It only labels
     the upload and picks the league and season; it never becomes a path. */
  static String baseName(String original) {
    if (original == null) return "";
    String name = original.substring(Math.max(original.lastIndexOf('/'), original.lastIndexOf('\\')) + 1);
    return name.length() > 100 ? name.substring(0, 100) : name;
  }

  private static byte[] bytes(MultipartFile f) {
    try {
      return f.getBytes();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
