package com.betonhistory.web;

import com.betonhistory.account.SessionUser;
import com.betonhistory.billing.Entitlement;
import com.betonhistory.billing.Entitlements;
import com.betonhistory.data.Catalogue;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import com.betonhistory.strategy.StrategyRepository;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/strategies")
public class StrategyController {

  private static final int MAX_SAVED = 200;
  private static final java.util.regex.Pattern TOKEN = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{22}");

  private final StrategyRepository strategies;
  private final CatalogueService catalogue;
  private final BacktestController.Backtests backtests;
  private final Entitlements entitlements;

  public StrategyController(StrategyRepository strategies, CatalogueService catalogue, BacktestController.Backtests backtests,
                            Entitlements entitlements) {
    this.strategies = strategies;
    this.catalogue = catalogue;
    this.backtests = backtests;
    this.entitlements = entitlements;
  }

  /* Strategies the plan no longer covers stay listed, marked locked, so a downgrade loses nothing. */
  @GetMapping
  List<Dto.SavedStrategyDto> list(@AuthenticationPrincipal SessionUser me) {
    Entitlement e = entitlements.of(me.id());
    return strategies.list(me.id()).stream()
        .map(s -> Dto.SavedStrategyDto.of(s, !e.allowsAll(s.scope().competitions()))).toList();
  }

  @PostMapping
  ResponseEntity<Dto.SavedStrategyDto> save(@AuthenticationPrincipal SessionUser me, @RequestBody Dto.StrategyInput body) {
    Catalogue c = Validate.loaded(catalogue.current());
    if (strategies.list(me.id()).size() >= MAX_SAVED) throw ApiException.badRequest("strategy.max", MAX_SAVED);
    String name = Validate.name(body.name());
    Scope scope = Validate.scope(c, body.scope(), entitlements.of(me.id()));
    List<Pattern> patterns = Validate.patterns(body.patterns());
    double bankroll = Validate.bankroll(body.bankroll());
    var r = backtests.run(c, scope, patterns, bankroll).summary();
    long id = strategies.create(me.id(), name, scope, patterns, bankroll, r.profit(), r.roi(), r.n());
    return ResponseEntity.status(HttpStatus.CREATED).body(Dto.SavedStrategyDto.of(strategies.find(me.id(), id).orElseThrow(), false));
  }

  /* Sharing hands out the definition only; the recipient runs it under their own plan. */
  @PostMapping("/{id}/share")
  Dto.ShareDto share(@AuthenticationPrincipal SessionUser me, @PathVariable long id) {
    return new Dto.ShareDto(strategies.shareToken(me.id(), id).orElseThrow(() -> ApiException.notFound("strategy.missing")));
  }

  /* Any signed-in account may open a shared link. The plan is not checked
     here: reading a definition costs nothing, and running it goes through
     the backtest endpoint, which does check. */
  @GetMapping("/shared/{token}")
  Dto.SharedStrategyDto shared(@PathVariable String token) {
    if (!TOKEN.matcher(token).matches()) throw ApiException.notFound("strategy.shared.missing");
    return strategies.findShared(token).map(Dto.SharedStrategyDto::of)
        .orElseThrow(() -> ApiException.notFound("strategy.shared.missing"));
  }

  @DeleteMapping("/{id}")
  ResponseEntity<Void> delete(@AuthenticationPrincipal SessionUser me, @PathVariable long id) {
    if (!strategies.delete(me.id(), id)) throw ApiException.notFound("strategy.missing");
    return ResponseEntity.noContent().build();
  }
}
