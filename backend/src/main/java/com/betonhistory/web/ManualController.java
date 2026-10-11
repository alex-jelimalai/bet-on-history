package com.betonhistory.web;

import com.betonhistory.account.SessionUser;
import com.betonhistory.billing.Entitlements;
import com.betonhistory.data.Catalogue;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.engine.Fixture;
import com.betonhistory.engine.FixtureBook;
import com.betonhistory.engine.Market;
import com.betonhistory.engine.Scope;
import com.betonhistory.engine.Settlement;
import com.betonhistory.engine.Summary;
import com.betonhistory.engine.Team;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Manual play. The fixture list and the preview carry no results; a result is
 * only returned by reveal, after the punter has committed to a call or a skip.
 */
@RestController
@RequestMapping("/api")
public class ManualController {

  private final CatalogueService catalogue;
  private final Entitlements entitlements;

  public ManualController(CatalogueService catalogue, Entitlements entitlements) {
    this.catalogue = catalogue;
    this.entitlements = entitlements;
  }

  @PostMapping("/scope/fixtures")
  Dto.ScopeFixtures fixtures(@AuthenticationPrincipal SessionUser me, @RequestBody Scope body) {
    Catalogue c = Validate.loaded(catalogue.current());
    Scope scope = Validate.scope(c, body, entitlements.of(me.id()));
    return new Dto.ScopeFixtures(c.book().scopeTeams(scope),
        c.book().scopeFixtures(scope).stream().filter(Fixture::played).map(Views::card).toList());
  }

  @GetMapping("/fixtures/{id}/preview")
  Dto.FixturePreview preview(@AuthenticationPrincipal SessionUser me, @PathVariable long id) {
    Catalogue c = Validate.loaded(catalogue.current());
    FixtureBook book = c.book();
    Fixture f = fixture(book, id);
    Validate.plan(c, entitlements.of(me.id()), List.of(f.competition()));
    FixtureBook.Pre pre = book.pre(id);
    Dto.FirstLeg firstLeg = null;
    if (f.firstLegId() != null) {
      Fixture l = book.fixture(f.firstLegId());
      if (l != null && l.played()) firstLeg = new Dto.FirstLeg(l.home().name(), l.away().name(), l.homeGoals(), l.awayGoals());
    }
    List<Dto.MarketPrice> prices = new ArrayList<>();
    for (Market m : Market.values()) {
      Double p = m.price(f);
      if (p != null) prices.add(new Dto.MarketPrice(m.id(), p));
    }
    return new Dto.FixturePreview(Views.card(f), side(book, f, f.home(), pre.home()), side(book, f, f.away(), pre.away()),
        firstLeg, prices);
  }

  @PostMapping("/fixtures/{id}/reveal")
  Dto.Reveal reveal(@AuthenticationPrincipal SessionUser me, @PathVariable long id, @RequestBody Dto.RevealRequest body) {
    Catalogue c = Validate.loaded(catalogue.current());
    Fixture f = fixture(c.book(), id);
    Validate.plan(c, entitlements.of(me.id()), List.of(f.competition()));
    Dto.BetResult bet = null;
    if (body != null && body.market() != null) {
      Market m = Market.byId(body.market());
      if (m.price(f) == null) throw ApiException.badRequest("market.unpriced");
      double stake = Validate.stake(body.stake() == null ? 0 : body.stake());
      Settlement s = Settlement.of(f, m, stake);
      bet = new Dto.BetResult(m.id(), s.odds(), s.stake(), s.won(), s.pl());
    }
    List<String> winning = Arrays.stream(Market.values()).filter(m -> m.won(f)).map(Market::id).toList();
    return new Dto.Reveal(f.homeGoals(), f.awayGoals(), winning, bet, tie(c.book(), f));
  }

  @PostMapping("/summary")
  Dto.SummaryDto summary(@RequestBody Dto.SummaryRequest body) {
    double bankroll = Validate.bankroll(body.bankroll());
    if (body.bets() == null || body.bets().size() > 5000) throw ApiException.badRequest("summary.bets");
    return Views.summary(Summary.of(body.bets().stream()
        .map(b -> new Summary.Line(Validate.stake(b.stake()), b.odds(), b.won(), b.pl())).toList(), bankroll));
  }

  private static Fixture fixture(FixtureBook book, long id) {
    Fixture f = book.fixture(id);
    if (f == null || !f.played()) throw ApiException.notFound("game.missing");
    return f;
  }

  private static Dto.SidePreview side(FixtureBook book, Fixture f, Team team, FixtureBook.SidePre pre) {
    return new Dto.SidePreview(Views.team(team), pre.played(), pre.ppg(), pre.position(),
        book.lastN(team.code(), f.kickoff(), 5).stream().map(Views::form).toList());
  }

  /** How a knockout tie ended, on second legs and finals only. */
  private static Dto.Tie tie(FixtureBook book, Fixture f) {
    if (f.tieWinner() == null) return null;
    boolean isFinal = f.stage() == com.betonhistory.engine.Stage.FINAL;
    int homeTotal = f.homeGoals(), awayTotal = f.awayGoals();
    Fixture l = f.firstLegId() == null ? null : book.fixture(f.firstLegId());
    if (l != null && l.played()) {
      homeTotal += l.awayGoals();
      awayTotal += l.homeGoals();
    }
    boolean homeWon = f.tieWinner().code().equals(f.home().code());
    return new Dto.Tie(f.tieWinner().name(), homeWon ? f.away().name() : f.home().name(),
        homeWon ? homeTotal : awayTotal, homeWon ? awayTotal : homeTotal, f.decidedBy(), isFinal);
  }
}
