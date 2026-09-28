package com.betonhistory.engine;

/**
 * Team-relative bets, so one pattern reads the same whether the team is at
 * home (a 1) or away (a 2).
 */
public enum BetType {
  WIN("win", "the team to win", "Team wins", Market.HOME, Market.AWAY),
  DRAW("draw", "a draw", "Draw", Market.DRAW, Market.DRAW),
  LOSE("lose", "the team to lose", "Team loses", Market.AWAY, Market.HOME),
  WIN_OR_DRAW("windraw", "the team to win or draw", "Team wins or draws", Market.HOME_OR_DRAW, Market.DRAW_OR_AWAY),
  LOSE_OR_DRAW("losedraw", "the team to lose or draw", "Team loses or draws", Market.DRAW_OR_AWAY, Market.HOME_OR_DRAW),
  NO_DRAW("nodraw", "either team to win", "No draw", Market.HOME_OR_AWAY, Market.HOME_OR_AWAY),
  OVER("over", "over 2.5 goals", "Over 2.5", Market.OVER, Market.OVER),
  UNDER("under", "under 2.5 goals", "Under 2.5", Market.UNDER, Market.UNDER);

  private final String id;
  private final String label;
  private final String shortLabel;
  private final Market homeMarket;
  private final Market awayMarket;

  BetType(String id, String label, String shortLabel, Market homeMarket, Market awayMarket) {
    this.id = id;
    this.label = label;
    this.shortLabel = shortLabel;
    this.homeMarket = homeMarket;
    this.awayMarket = awayMarket;
  }

  public String id() { return id; }
  public String label() { return label; }
  public String shortLabel() { return shortLabel; }
  public Market homeMarket() { return homeMarket; }
  public Market awayMarket() { return awayMarket; }

  public Market market(boolean home) { return home ? homeMarket : awayMarket; }

  public static BetType byId(String id) {
    for (BetType b : values()) if (b.id.equals(id)) return b;
    throw new IllegalArgumentException("Unknown bet " + id);
  }
}
