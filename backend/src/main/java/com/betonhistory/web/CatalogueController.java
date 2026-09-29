package com.betonhistory.web;

import com.betonhistory.data.Catalogue;
import com.betonhistory.data.CatalogueService;
import com.betonhistory.data.Competition;
import com.betonhistory.engine.BetType;
import com.betonhistory.engine.Market;
import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Trigger;
import com.betonhistory.engine.Venue;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class CatalogueController {

  private final CatalogueService catalogue;

  public CatalogueController(CatalogueService catalogue) { this.catalogue = catalogue; }

  @GetMapping("/catalogue")
  Dto.CatalogueDto catalogue() {
    Catalogue c = catalogue.current();
    return new Dto.CatalogueDto(
        c.dataset() == null ? null : new Dto.DatasetDto(c.dataset().code(), c.dataset().name(), c.dataset().synthetic()),
        c.competitions().stream().map(comp -> competition(comp, c.seasonsOf(comp.code()))).toList(),
        c.seasons(),
        c.liveSeason() == null ? null : new Dto.LiveSeasonRef(c.liveSeason().label(), c.liveSeason().sourceSeason()));
  }

  @GetMapping("/entrants")
  Dto.Entrants entrants(@RequestParam String season) {
    Catalogue c = catalogue.current();
    if (!c.book().seasons().contains(season)) throw ApiException.notFound("Unknown season.");
    Map<String, List<Dto.TeamRef>> out = new LinkedHashMap<>();
    for (Competition comp : c.competitions()) {
      out.put(comp.code(), c.book().entrants(comp.code(), season).stream().map(e -> Views.team(e.team())).toList());
    }
    return new Dto.Entrants(season, out);
  }

  @GetMapping("/meta")
  Dto.Meta meta() {
    return new Dto.Meta(
        Arrays.stream(Market.values()).map(m -> new Dto.MarketDto(m.id(), m.label(), m.displayName(), m.key())).toList(),
        Market.GROUPS.stream().map(g -> new Dto.MarketGroupDto(g.title(), g.markets().stream().map(Market::id).toList())).toList(),
        Arrays.stream(Trigger.values()).map(t -> new Dto.TriggerDto(t.name(), t.label(), t.one(), t.many())).toList(),
        Arrays.stream(BetType.values()).map(b -> new Dto.BetTypeDto(b.id(), b.label(), b.shortLabel(),
            b.homeMarket().id(), b.awayMarket().id())).toList(),
        Arrays.stream(Venue.values()).map(v -> new Dto.VenueDto(v.id(), v.label())).toList(),
        Pattern.PRESETS.stream().map(p -> new Dto.PresetDto(p.name(), p.hint(),
            new Dto.PresetPattern(p.n(), p.trigger(), p.venue(), p.bet()))).toList());
  }

  private static Dto.CompetitionDto competition(Competition c, List<String> seasons) {
    return new Dto.CompetitionDto(c.code(), c.name(), c.kind(), c.countryCode(), c.shortName(), seasons);
  }
}
