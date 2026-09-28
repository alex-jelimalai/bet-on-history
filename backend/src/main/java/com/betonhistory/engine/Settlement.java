package com.betonhistory.engine;

/** A bet struck at the fixture's price and settled on its 90-minute result. */
public record Settlement(Market market, double odds, double stake, boolean won, double pl) {

  public static Settlement of(Fixture f, Market market, double stake) {
    if (!f.played()) throw new IllegalStateException("Fixture " + f.id() + " has not been played");
    Double odds = market.price(f);
    if (odds == null) throw new IllegalStateException("No " + market.id() + " price for fixture " + f.id());
    boolean won = market.won(f);
    return new Settlement(market, odds, stake, won, won ? Money.round2(stake * (odds - 1)) : -stake);
  }
}
