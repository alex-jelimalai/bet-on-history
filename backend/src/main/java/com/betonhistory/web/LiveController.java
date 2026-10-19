package com.betonhistory.web;

import com.betonhistory.account.SessionUser;
import com.betonhistory.billing.Entitlement;
import com.betonhistory.billing.Entitlements;
import com.betonhistory.data.Catalogue;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.engine.LiveEngine;
import com.betonhistory.engine.LiveGame;
import com.betonhistory.engine.LiveSeason;
import com.betonhistory.engine.Pattern;
import com.betonhistory.strategy.LiveStrategyRecord;
import com.betonhistory.strategy.LiveStrategyRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Live alerts. With synthetic data the client's demo clock is honoured, since
 * the calendar is a replay; with real data the server's own time is the only
 * clock, so no request can see a result before it happens.
 */
@RestController
@RequestMapping("/api/live")
public class LiveController {

  private static final int MAX_LIVE = 50;
  private static final Duration MAX_LEAD = Duration.ofDays(7);
  private static final int FORM_GAMES = 5;

  private final CatalogueService catalogue;
  private final LiveStrategyRepository live;
  private final Clock clock;
  private final Entitlements entitlements;

  public LiveController(CatalogueService catalogue, LiveStrategyRepository live, Clock clock, Entitlements entitlements) {
    this.catalogue = catalogue;
    this.live = live;
    this.clock = clock;
    this.entitlements = entitlements;
  }

  @GetMapping("/season")
  Dto.LiveSeasonDto season() {
    LiveSeason s = season(Validate.loaded(catalogue.current()));
    return new Dto.LiveSeasonDto(s.label(), s.first(), s.last(), s.synthetic(), s.synthetic(), clock.instant());
  }

  @GetMapping("/strategies")
  List<Dto.LiveStrategyDto> list(@AuthenticationPrincipal SessionUser me) {
    Entitlement e = entitlements.of(me.id());
    return live.list(me.id()).stream().map(r -> Dto.LiveStrategyDto.of(r, locked(e, r))).toList();
  }

  @PostMapping("/strategies")
  ResponseEntity<Dto.LiveStrategyDto> create(@AuthenticationPrincipal SessionUser me, @RequestBody Dto.LiveStrategyInput body) {
    Catalogue c = Validate.loaded(catalogue.current());
    if (live.list(me.id()).size() >= MAX_LIVE) throw ApiException.badRequest("live.max", MAX_LIVE);
    List<String> comps = competitions(c, body.competitions());
    Validate.plan(c, entitlements.of(me.id()), comps);
    List<String> teams = teams(body.teams());
    String meeting = Validate.meeting(body.meeting()).id();
    List<Pattern> patterns = Validate.patterns(body.patterns());
    String name = freeName(me, Validate.name(body.name()), null);
    long id;
    try {
      id = live.create(me.id(), body.savedStrategyId(), name, comps, teams, meeting, patterns, clockFor(season(c), body.clock()));
    } catch (DuplicateKeyException e) {
      throw nameTaken(name);
    }
    return ResponseEntity.status(HttpStatus.CREATED).body(Dto.LiveStrategyDto.of(live.find(me.id(), id).orElseThrow(), false));
  }

  /* Renaming or pausing a locked strategy is fine; pointing it at competitions the plan lacks is not. */
  @PatchMapping("/strategies/{id}")
  Dto.LiveStrategyDto patch(@AuthenticationPrincipal SessionUser me, @PathVariable long id, @RequestBody Dto.LiveStrategyPatch body) {
    Catalogue c = Validate.loaded(catalogue.current());
    Entitlement plan = entitlements.of(me.id());
    LiveStrategyRecord r = live.find(me.id(), id).orElseThrow(() -> ApiException.notFound("live.missing"));
    LiveStrategyRecord next = new LiveStrategyRecord(r.id(), r.savedStrategyId(),
        body.name() == null ? r.name() : freeName(me, Validate.name(body.name()), r.id()),
        body.competitions() == null ? r.competitions() : planned(c, plan, competitions(c, body.competitions())),
        body.teams() == null ? r.teams() : teams(body.teams()),
        body.meeting() == null ? r.meeting() : Validate.meeting(body.meeting()).id(),
        r.patterns(), body.active() == null ? r.active() : body.active(), r.since());
    try {
      live.update(me.id(), next);
    } catch (DuplicateKeyException e) {
      throw nameTaken(next.name());
    }
    return Dto.LiveStrategyDto.of(next, locked(plan, next));
  }

  @DeleteMapping("/strategies/{id}")
  ResponseEntity<Void> delete(@AuthenticationPrincipal SessionUser me, @PathVariable long id) {
    if (!live.delete(me.id(), id)) throw ApiException.notFound("live.missing");
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/board")
  Dto.LiveBoard board(@AuthenticationPrincipal SessionUser me, @RequestParam(required = false) Instant clock,
                      @RequestParam(defaultValue = "10800000") long lead) {
    Catalogue c = Validate.loaded(catalogue.current());
    LiveSeason season = season(c);
    Instant at = clockFor(season, clock);
    Duration ahead = lead(lead);
    List<Dto.SignalDto> signals = new ArrayList<>();
    Map<String, List<Dto.RadarRowDto>> radar = new LinkedHashMap<>();
    for (LiveStrategyRecord r : unlocked(me)) {
      LiveEngine.Strategy st = r.engine();
      LiveEngine.signals(c.book(), season, st, at, ahead).forEach(s -> signals.add(Views.signal(s, at)));
      radar.put(String.valueOf(r.id()), LiveEngine.radar(c.book(), season, st, at).stream().map(x -> Views.radar(x, at)).toList());
    }
    signals.sort((a, b) -> a.game().kickoff().compareTo(b.game().kickoff()));
    return new Dto.LiveBoard(at, season.week(at), signals, radar, live.marks(me.id()));
  }

  @GetMapping("/games/{id}/form")
  Dto.LiveForm form(@AuthenticationPrincipal SessionUser me, @PathVariable String id,
                    @RequestParam(required = false) Instant clock) {
    Catalogue c = Validate.loaded(catalogue.current());
    LiveSeason season = season(c);
    LiveGame g = season.game(id);
    if (g == null) throw ApiException.notFound("game.missing");
    Validate.plan(c, entitlements.of(me.id()), List.of(g.competition()));
    Instant at = clockFor(season, clock);
    return new Dto.LiveForm(form(c, season, g, g.home().code(), at), form(c, season, g, g.away().code(), at));
  }

  @PutMapping("/marks/{signalId}")
  ResponseEntity<Void> mark(@AuthenticationPrincipal SessionUser me, @PathVariable String signalId, @RequestBody Dto.MarkRequest body) {
    if (body == null || !("PLACED".equals(body.mark()) || "DISMISSED".equals(body.mark()))) throw ApiException.badRequest("live.mark");
    if (!live.mark(me.id(), strategyOf(signalId), signalId, body.mark())) throw ApiException.notFound("live.missing");
    return ResponseEntity.noContent().build();
  }

  @DeleteMapping("/marks/{signalId}")
  ResponseEntity<Void> unmark(@AuthenticationPrincipal SessionUser me, @PathVariable String signalId) {
    live.unmark(me.id(), strategyOf(signalId), signalId);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/next-alert")
  Dto.NextAlert nextAlert(@AuthenticationPrincipal SessionUser me, @RequestBody Dto.NextAlertRequest body) {
    Catalogue c = Validate.loaded(catalogue.current());
    LiveSeason season = season(c);
    List<LiveEngine.Strategy> strategies = unlocked(me).stream().map(LiveStrategyRecord::engine).toList();
    return new Dto.NextAlert(LiveEngine.nextAlert(c.book(), season, strategies, clockFor(season, body.clock()),
        lead(body.lead())).orElse(null));
  }

  private static List<Dto.FormGame> form(Catalogue c, LiveSeason season, LiveGame g, String code, Instant at) {
    return LiveEngine.form(c.book(), season, g, code, at, FORM_GAMES).stream()
        .map(x -> Views.form(x.outcome(), x.kickoff())).toList();
  }

  /* A downgrade pauses the strategies the plan no longer covers: no signals, no radar, no next alert. */
  private List<LiveStrategyRecord> unlocked(SessionUser me) {
    Entitlement e = entitlements.of(me.id());
    return live.list(me.id()).stream().filter(r -> !locked(e, r)).toList();
  }

  private static boolean locked(Entitlement e, LiveStrategyRecord r) { return !e.allowsAll(r.competitions()); }

  private static List<String> planned(Catalogue c, Entitlement e, List<String> codes) {
    Validate.plan(c, e, codes);
    return codes;
  }

  /* Every alert is labelled with its strategy's name, so two strategies of
     one user may not share one. The unique index backs this up when two
     requests race. */
  private String freeName(SessionUser me, String name, Long except) {
    if (live.nameTaken(me.id(), name, except)) throw nameTaken(name);
    return name;
  }

  private static ApiException nameTaken(String name) { return ApiException.badRequest("live.name.taken", name); }

  private static LiveSeason season(Catalogue c) {
    if (c.liveSeason() == null) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "live.season.none");
    return c.liveSeason();
  }

  private Instant clockFor(LiveSeason season, Instant requested) {
    return season.synthetic() && requested != null ? requested : clock.instant();
  }

  private static Duration lead(long ms) {
    if (ms < 0 || ms > MAX_LEAD.toMillis()) throw ApiException.badRequest("live.lead");
    return Duration.ofMillis(ms);
  }

  private static List<String> competitions(Catalogue c, List<String> codes) {
    if (codes == null || codes.isEmpty() || codes.size() > Validate.MAX_COMPETITIONS) throw ApiException.badRequest("live.competitions");
    for (String code : codes) if (c.competition(code).isEmpty()) throw ApiException.badRequest("competition.unknown", code);
    return List.copyOf(new LinkedHashSet<>(codes));
  }

  private static List<String> teams(List<String> codes) {
    if (codes == null || codes.isEmpty() || codes.size() > Validate.MAX_TEAMS) throw ApiException.badRequest("live.teams");
    for (String code : codes) if (code == null || code.isBlank() || code.length() > 60) throw ApiException.badRequest("team.unknown");
    return List.copyOf(new LinkedHashSet<>(codes));
  }

  /** Signal ids start with the strategy id; the repository checks it is the caller's. */
  private static long strategyOf(String signalId) {
    int bar = signalId.indexOf('|');
    try {
      return Long.parseLong(bar < 0 ? signalId : signalId.substring(0, bar));
    } catch (NumberFormatException e) {
      throw ApiException.badRequest("alert.unknown");
    }
  }
}
