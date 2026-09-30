package com.betonhistory.web;

import com.betonhistory.data.Catalogue;
import com.betonhistory.engine.BetType;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import com.betonhistory.engine.Trigger;
import com.betonhistory.engine.Venue;
import java.util.ArrayList;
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
      throw ApiException.badRequest("Pick competitions, a season and teams.");
    }
    if (s.competitions().isEmpty() || s.competitions().size() > MAX_COMPETITIONS) throw ApiException.badRequest("Pick 1 to " + MAX_COMPETITIONS + " competitions.");
    if (s.teams().size() > MAX_TEAMS) throw ApiException.badRequest("Pick at most " + MAX_TEAMS + " teams.");
    for (String code : s.competitions()) if (c.competition(code).isEmpty()) throw ApiException.badRequest("Unknown competition " + code + ".");
    if (!c.book().seasons().contains(s.season())) throw ApiException.badRequest("Unknown season.");
    return new Scope(List.copyOf(new LinkedHashSet<>(s.competitions())), s.season(), List.copyOf(new LinkedHashSet<>(s.teams())));
  }

  static List<Pattern> patterns(List<Pattern> list) {
    if (list == null) throw ApiException.badRequest("Patterns are missing.");
    if (list.size() > MAX_PATTERNS) throw ApiException.badRequest("At most " + MAX_PATTERNS + " patterns.");
    List<Pattern> out = new ArrayList<>(list.size());
    for (Pattern p : list) {
      if (p == null || p.id() == null || p.id().isBlank() || p.id().length() > 40) throw ApiException.badRequest("Each pattern needs an id.");
      if (p.n() < 0 || p.n() > Pattern.MAX_RUN) throw ApiException.badRequest("A run is 0 to " + Pattern.MAX_RUN + " games, where 0 means every game.");
      Trigger.byId(p.trigger());
      Venue.byId(p.venue());
      BetType.byId(p.bet());
      stake(p.stake());
      if (p.exclude().size() > MAX_TEAMS) throw ApiException.badRequest("Exclude at most " + MAX_TEAMS + " clubs.");
      for (String code : p.exclude()) {
        if (code.isBlank() || code.length() > 60) throw ApiException.badRequest("Each excluded club needs a code.");
      }
      out.add(p);
    }
    return out;
  }

  static double stake(double stake) {
    if (!(stake > 0) || stake > MAX_STAKE) throw ApiException.badRequest("A stake must be above $0 and at most $1,000,000.");
    return stake;
  }

  static double bankroll(double bankroll) {
    if (!(bankroll > 0) || bankroll > MAX_BANKROLL) throw ApiException.badRequest("The bankroll must be above $0.");
    return bankroll;
  }

  static String name(String name) {
    String n = name == null ? "" : name.trim();
    if (n.isEmpty() || n.length() > 60) throw ApiException.badRequest("A name is 1 to 60 characters.");
    return n;
  }

  static Catalogue loaded(Catalogue c) {
    if (c.isEmpty()) throw new ApiException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "No fixtures are loaded yet.");
    return c;
  }
}
