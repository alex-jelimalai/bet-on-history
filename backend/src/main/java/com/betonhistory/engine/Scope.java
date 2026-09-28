package com.betonhistory.engine;

import java.util.List;

/**
 * What to bet on. `competitions` limits where bets go and nothing else: a
 * team's history always reads every competition it plays in.
 */
public record Scope(List<String> competitions, String season, List<String> teams) {}
