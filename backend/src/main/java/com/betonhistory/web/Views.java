package com.betonhistory.web;

import com.betonhistory.billing.Entitlement;
import com.betonhistory.engine.Fixture;
import com.betonhistory.engine.LiveEngine;
import com.betonhistory.engine.LiveGame;
import com.betonhistory.engine.Outcome;
import com.betonhistory.engine.Summary;
import com.betonhistory.engine.Team;
import java.time.Instant;

/** Engine types to wire types. Results never leak into a view meant for before kick-off. */
final class Views {
  private Views() {}

  static Dto.PlanInfo plan(Entitlement e) {
    return new Dto.PlanInfo(e.plan().name(), e.status(), e.renewsAt(), e.endsAt(), e.competitions());
  }

  static Dto.TeamRef team(Team t) { return t == null ? null : new Dto.TeamRef(t.code(), t.name(), t.countryCode()); }

  static Dto.FixtureCard card(Fixture f) {
    return new Dto.FixtureCard(f.id(), f.competition(), f.stage().name(), f.round(), f.roundLabel(), f.groupLabel(),
        f.leg(), f.neutral(), f.kickoff(), team(f.home()), team(f.away()));
  }

  static Dto.FormGame form(Outcome o) { return form(o, o.fixture().kickoff()); }

  /** `kickoff` is the date to show, which on the live calendar may be shifted from the stored one. */
  static Dto.FormGame form(Outcome o, Instant kickoff) {
    Fixture f = o.fixture();
    return new Dto.FormGame(f.id(), kickoff, f.competition(), f.stage().name(), f.round(), f.roundLabel(),
        f.groupLabel(), f.leg(), o.home(), f.neutral(),
        o.opponent().name(), o.goalsFor(), o.goalsAgainst(), String.valueOf(o.result()));
  }

  static Dto.SummaryDto summary(Summary s) {
    return new Dto.SummaryDto(s.n(), s.won(), s.staked(), s.returned(), s.profit(), s.roi(), s.hit(), s.avgOdds(),
        s.maxDrawdown(), s.worstRun(), s.t(), s.ruinAt(), s.bankroll(), s.finalBalance(), s.equity());
  }

  /** The score only appears once the game has finished at `clock`. */
  static Dto.LiveGameDto liveGame(LiveGame g, Instant clock) {
    if (g == null) return null;
    Fixture f = g.source();
    boolean over = g.settledAt(clock);
    return new Dto.LiveGameDto(g.id(), f.competition(), f.stage().name(), f.round(), f.roundLabel(), f.groupLabel(),
        f.leg(), g.kickoff(), g.finish(),
        f.neutral(), team(f.home()), team(f.away()), over ? f.homeGoals() : null, over ? f.awayGoals() : null);
  }

  static Dto.SignalDto signal(LiveEngine.Signal s, Instant clock) {
    return new Dto.SignalDto(s.id(), s.strategyId(), s.patternIndex(), s.pattern(), team(s.team()), s.home(),
        liveGame(s.game(), clock), s.market().id(), s.odds(), s.stake(), s.notifyAt(),
        s.state().name().toLowerCase(java.util.Locale.ROOT), s.won(), s.pl());
  }

  static Dto.RadarRowDto radar(LiveEngine.RadarRow r, Instant clock) {
    return new Dto.RadarRowDto(team(r.team()), liveGame(r.next(), clock), liveGame(r.waits(), clock), r.fires(),
        r.closest() == null ? null : new Dto.Closest(r.closest().pattern(), r.closest().need()), r.otherSide());
  }
}
