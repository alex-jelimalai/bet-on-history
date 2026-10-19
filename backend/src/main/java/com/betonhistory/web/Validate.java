package com.betonhistory.web;

import com.betonhistory.billing.Entitlement;
import com.betonhistory.data.Catalogue;
import com.betonhistory.engine.BetType;
import com.betonhistory.engine.Meeting;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import com.betonhistory.engine.Trigger;
import com.betonhistory.engine.Venue;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;

/**
 * Input checks for the simulation endpoints. The UI keeps values in range too,
 * but the API does not rely on it: bounds keep a single request from asking
 * for unbounded work, and unknown ids are rejected rather than ignored.
 */
final class Validate {

  static final int MAX_COMPETITIONS = 40;
  static final int MAX_TEAMS = 400;
  static final int MAX_PATTERNS = 20;
  static final double MAX_STAKE = 1_000_000;
  static final double MAX_BANKROLL = 100_000_000;

  private Validate() {}

  static Scope scope(Catalogue c, Scope s) {
    if (s == null || s.competitions() == null || s.teams() == null || s.season() == null) {
      throw ApiException.badRequest("scope.missing");
    }
    if (s.competitions().isEmpty() || s.competitions().size() > MAX_COMPETITIONS) throw ApiException.badRequest("scope.competitions", MAX_COMPETITIONS);
    if (s.teams().size() > MAX_TEAMS) throw ApiException.badRequest("scope.teams", MAX_TEAMS);
    for (String code : s.competitions()) if (c.competition(code).isEmpty()) throw ApiException.badRequest("competition.unknown", code);
    if (!c.book().seasons().contains(s.season())) throw ApiException.badRequest("season.unknown");
    return new Scope(List.copyOf(new LinkedHashSet<>(s.competitions())), s.season(), List.copyOf(new LinkedHashSet<>(s.teams())),
        meeting(s.meeting()).id());
  }

  /** The side followed when two chosen clubs meet; absent means home. */
  static Meeting meeting(String id) {
    if (id == null) return Meeting.HOME;
    try {
      return Meeting.byId(id);
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest("scope.meeting");
    }
  }

  /** As {@link #scope(Catalogue, Scope)}, and every competition must be on the account's plan. */
  static Scope scope(Catalogue c, Scope s, Entitlement e) {
    Scope checked = scope(c, s);
    plan(c, e, checked.competitions());
    return checked;
  }

  /* Run after the unknown-code checks, so a plan error always names a real competition. */
  static void plan(Catalogue c, Entitlement e, Collection<String> competitions) {
    for (String code : competitions) if (!e.allows(code)) throw ApiException.planRequired(c.competitionName(code));
  }

  static List<Pattern> patterns(List<Pattern> list) {
    if (list == null) throw ApiException.badRequest("patterns.missing");
    if (list.size() > MAX_PATTERNS) throw ApiException.badRequest("patterns.max", MAX_PATTERNS);
    List<Pattern> out = new ArrayList<>(list.size());
    for (Pattern p : list) {
      if (p == null || p.id() == null || p.id().isBlank() || p.id().length() > 40) throw ApiException.badRequest("pattern.id");
      if (p.n() < 0 || p.n() > Pattern.MAX_RUN) throw ApiException.badRequest("pattern.run", Pattern.MAX_RUN);
      Trigger.byId(p.trigger());
      Venue.byId(p.venue());
      BetType.byId(p.bet());
      stake(p.stake());
      if (p.exclude().size() > MAX_TEAMS) throw ApiException.badRequest("pattern.exclude.max", MAX_TEAMS);
      for (String code : p.exclude()) {
        if (code.isBlank() || code.length() > 60) throw ApiException.badRequest("pattern.exclude.code");
      }
      out.add(p);
    }
    return out;
  }

  static double stake(double stake) {
    if (!(stake > 0) || stake > MAX_STAKE) throw ApiException.badRequest("stake.range");
    return stake;
  }

  static double bankroll(double bankroll) {
    if (!(bankroll > 0) || bankroll > MAX_BANKROLL) throw ApiException.badRequest("bankroll.range");
    return bankroll;
  }

  static String name(String name) {
    String n = name == null ? "" : name.trim();
    if (n.isEmpty() || n.length() > 60) throw ApiException.badRequest("name.range");
    return n;
  }

  static Catalogue loaded(Catalogue c) {
    if (c.isEmpty()) throw new ApiException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "data.none");
    return c;
  }
}
