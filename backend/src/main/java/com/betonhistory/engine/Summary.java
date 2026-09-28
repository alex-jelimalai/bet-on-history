package com.betonhistory.engine;

import java.util.ArrayList;
import java.util.List;

/**
 * Headline numbers for a run of bets. Level stakes throughout: a falling
 * bankroll never shrinks the stake, so the balance can pass below zero, and
 * `ruinAt` records where it first did.
 *
 * `t` is the t-statistic of the return per bet. Below about 2 the result cannot
 * be told apart from chance at that sample size; the UI shows it as the "Skill
 * or luck?" tile, which should never be dropped.
 */
public record Summary(
    int n, int won, double staked, double returned, double profit, double roi, double hit, double avgOdds,
    double maxDrawdown, int worstRun, double t, int ruinAt, double bankroll, double finalBalance, List<Double> equity) {

  public record Line(double stake, double odds, boolean won, double pl) {}

  public static Summary of(List<Line> bets, double bankroll) {
    double bal = bankroll, peak = bankroll, maxDD = 0, staked = 0, returned = 0, oddsSum = 0;
    int won = 0, run = 0, worstRun = 0, ruinAt = -1;
    List<Double> rs = new ArrayList<>(bets.size());
    List<Double> equity = new ArrayList<>(bets.size() + 1);
    equity.add(bankroll);
    for (int i = 0; i < bets.size(); i++) {
      Line b = bets.get(i);
      staked += b.stake();
      bal = Money.round2(bal + b.pl());
      if (b.won()) {
        won++;
        returned += b.stake() * b.odds();
        run = 0;
      } else if (++run > worstRun) {
        worstRun = run;
      }
      if (bal > peak) peak = bal;
      if (peak - bal > maxDD) maxDD = peak - bal;
      if (bal <= 0 && ruinAt < 0) ruinAt = i + 1;
      rs.add(b.pl() / b.stake());
      oddsSum += b.odds();
      equity.add(bal);
    }
    int n = bets.size();
    double mean = 0, sd = 0;
    for (double r : rs) mean += r;
    mean = n > 0 ? mean / n : 0;
    for (double r : rs) sd += (r - mean) * (r - mean);
    sd = n > 1 ? Math.sqrt(sd / (n - 1)) : 0;
    double profit = Money.round2(bal - bankroll);
    return new Summary(n, won, Money.round2(staked), Money.round2(returned), profit,
        staked > 0 ? profit / staked : 0, n > 0 ? (double) won / n : 0, n > 0 ? oddsSum / n : 0,
        Money.round2(maxDD), worstRun, sd > 0 ? mean / (sd / Math.sqrt(n)) : 0, ruinAt, bankroll, bal, equity);
  }

  public static Summary ofBets(List<PlacedBet> bets, double bankroll) {
    return of(bets.stream().map(b -> new Line(b.stake(), b.odds(), b.won(), b.pl())).toList(), bankroll);
  }
}
