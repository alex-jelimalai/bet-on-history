package com.betonhistory.engine;

/** Money arithmetic as the mockup does it: doubles rounded to cents at each step. */
public final class Money {
  private Money() {}

  /** Same as JavaScript's Math.round(x * 100) / 100, including halves rounding up. */
  public static double round2(double x) { return Math.floor(x * 100 + 0.5) / 100; }
}
