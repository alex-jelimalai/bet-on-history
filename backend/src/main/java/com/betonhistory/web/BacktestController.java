package com.betonhistory.web;

import com.betonhistory.account.SessionUser;
import com.betonhistory.billing.Entitlements;
import com.betonhistory.data.Catalogue;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.engine.Backtester;
import com.betonhistory.engine.Fixture;
import com.betonhistory.engine.FixtureBook;
import com.betonhistory.engine.Grouping;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.PlacedBet;
import com.betonhistory.engine.Scope;
import com.betonhistory.engine.Summary;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/backtest")
public class BacktestController {

  private final CatalogueService catalogue;
  private final Backtests backtests;
  private final Entitlements entitlements;

  public BacktestController(CatalogueService catalogue, Backtests backtests, Entitlements entitlements) {
    this.catalogue = catalogue;
    this.backtests = backtests;
    this.entitlements = entitlements;
  }

  @PostMapping("/preview")
  Dto.BacktestPreview preview(@AuthenticationPrincipal SessionUser me, @RequestBody Dto.PreviewRequest body) {
    Catalogue c = Validate.loaded(catalogue.current());
    Scope scope = Validate.scope(c, body.scope(), entitlements.of(me.id()));
    List<Pattern> patterns = Validate.patterns(body.patterns());
    int games = (int) c.book().scopeFixtures(scope).stream().filter(Fixture::played).count();
    return new Dto.BacktestPreview(games, c.book().scopeTeams(scope), Backtester.fires(c.book(), scope, patterns));
  }

  @PostMapping
  Dto.BacktestResult run(@AuthenticationPrincipal SessionUser me, @RequestBody Dto.BacktestRequest body) {
    Catalogue c = Validate.loaded(catalogue.current());
    return backtests.run(c, Validate.scope(c, body.scope(), entitlements.of(me.id())), Validate.patterns(body.patterns()),
        Validate.bankroll(body.bankroll()));
  }

  /** Shared with saving a strategy, which records the same headline numbers. */
  @Service
  public static class Backtests {
    public Dto.BacktestResult run(Catalogue c, Scope scope, List<Pattern> patterns, double bankroll) {
      FixtureBook book = c.book();
      List<PlacedBet> bets = Backtester.run(book, scope, patterns);
      Summary s = Summary.ofBets(bets, bankroll);
      List<Dto.BetDto> rows = new ArrayList<>(bets.size());
      for (int i = 0; i < bets.size(); i++) {
        PlacedBet b = bets.get(i);
        Fixture f = b.fixture();
        rows.add(new Dto.BetDto(Views.card(f), f.homeGoals(), f.awayGoals(), Views.team(b.team()), b.home(), b.pattern(),
            b.settlement().market().id(), b.odds(), b.stake(), b.won(), b.pl(), s.equity().get(i + 1)));
      }
      Comparator<Grouping.Group> best = Comparator.comparingDouble(Grouping.Group::pl).reversed();
      List<Grouping.Group> byPattern = Grouping.by(bets, b -> String.valueOf(b.pattern()),
          k -> "Pattern " + (Integer.parseInt(k) + 1) + ": " + patterns.get(Integer.parseInt(k)).describe(code -> book.team(code) == null ? code : book.team(code).name()));
      byPattern = byPattern.stream().sorted(Comparator.comparingInt(g -> Integer.parseInt(g.key()))).toList();
      List<Grouping.Group> byTeam = Grouping.by(bets, b -> b.team().code(), k -> book.team(k).name())
          .stream().sorted(best).toList();
      List<Grouping.Group> byComp = Grouping.by(bets, b -> b.fixture().competition(), c::competitionName)
          .stream().sorted(best).toList();
      return new Dto.BacktestResult(book.scopeTeams(scope), Views.summary(s), rows, byPattern, byTeam, byComp);
    }
  }
}
