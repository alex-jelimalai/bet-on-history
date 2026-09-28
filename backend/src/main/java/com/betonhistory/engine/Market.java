package com.betonhistory.engine;

import java.util.List;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * The markets a punter can back. Double chance is not quoted in the data, so
 * it is priced by combining its two legs, which keeps the book's margin in the
 * price rather than inventing a fresh one.
 */
public enum Market {
  HOME("1", "1", "Home win", "1", f -> f.odds().home(), f -> f.homeGoals() > f.awayGoals()),
  DRAW("X", "X", "Draw", "x", f -> f.odds().draw(), f -> f.homeGoals().equals(f.awayGoals())),
  AWAY("2", "2", "Away win", "2", f -> f.odds().away(), f -> f.homeGoals() < f.awayGoals()),
  HOME_OR_DRAW("1X", "1X", "Home or draw", null, f -> dc(f.odds().home(), f.odds().draw()), f -> f.homeGoals() >= f.awayGoals()),
  HOME_OR_AWAY("12", "12", "Home or away", null, f -> dc(f.odds().home(), f.odds().away()), f -> !f.homeGoals().equals(f.awayGoals())),
  DRAW_OR_AWAY("X2", "X2", "Draw or away", null, f -> dc(f.odds().draw(), f.odds().away()), f -> f.homeGoals() <= f.awayGoals()),
  OVER("O", "Over 2.5", "Over 2.5 goals", "o", f -> f.odds().over25(), f -> f.homeGoals() + f.awayGoals() > 2),
  UNDER("U", "Under 2.5", "Under 2.5 goals", "u", f -> f.odds().under25(), f -> f.homeGoals() + f.awayGoals() < 3);

  public record GroupDef(String title, List<Market> markets) {}

  public static final List<GroupDef> GROUPS = List.of(
      new GroupDef("Match result", List.of(HOME, DRAW, AWAY)),
      new GroupDef("Double chance", List.of(HOME_OR_DRAW, HOME_OR_AWAY, DRAW_OR_AWAY)),
      new GroupDef("Goals", List.of(OVER, UNDER)));

  private final String id;
  private final String label;
  private final String displayName;
  private final String key;
  private final Function<Fixture, Double> price;
  private final Predicate<Fixture> won;

  Market(String id, String label, String displayName, String key, Function<Fixture, Double> price, Predicate<Fixture> won) {
    this.id = id;
    this.label = label;
    this.displayName = displayName;
    this.key = key;
    this.price = price;
    this.won = won;
  }

  public String id() { return id; }
  public String label() { return label; }
  public String displayName() { return displayName; }
  public String key() { return key; }

  /** Null when the fixture has no price for this market. */
  public Double price(Fixture f) { return f.odds() == null ? null : price.apply(f); }

  /** Only meaningful once the fixture has been played. */
  public boolean won(Fixture f) { return won.test(f); }

  public static Market byId(String id) {
    for (Market m : values()) if (m.id.equals(id)) return m;
    throw new IllegalArgumentException("Unknown market " + id);
  }

  static double dc(double a, double b) { return Math.max(1.01, Money.round2(1 / (1 / a + 1 / b))); }
}
