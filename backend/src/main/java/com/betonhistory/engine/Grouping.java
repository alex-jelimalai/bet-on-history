package com.betonhistory.engine;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Bets rolled up by a key, in first-seen order. */
public final class Grouping {

  public record Group(String key, String label, int n, int won, double staked, double pl, double roi) {}

  private Grouping() {}

  public static List<Group> by(List<PlacedBet> bets, Function<PlacedBet, String> key, Function<String, String> label) {
    Map<String, double[]> acc = new LinkedHashMap<>();
    for (PlacedBet b : bets) {
      double[] g = acc.computeIfAbsent(key.apply(b), k -> new double[4]);
      g[0]++;
      if (b.won()) g[1]++;
      g[2] += b.stake();
      g[3] = Money.round2(g[3] + b.pl());
    }
    List<Group> out = new ArrayList<>();
    acc.forEach((k, g) -> out.add(new Group(k, label.apply(k), (int) g[0], (int) g[1], Money.round2(g[2]), g[3],
        g[2] > 0 ? g[3] / g[2] : 0)));
    return out;
  }
}
