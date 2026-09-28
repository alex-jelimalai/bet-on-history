package com.betonhistory.engine;

/** Decimal prices for one fixture. The goals and both-to-score lines may be missing in real data. */
public record Odds(double home, double draw, double away, Double over25, Double under25, Double bttsYes, Double bttsNo) {}
