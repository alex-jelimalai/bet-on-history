package com.betonhistory.strategy;

import com.betonhistory.engine.Pattern;
import com.betonhistory.engine.Scope;
import java.time.Instant;
import java.util.List;

public record SavedStrategy(long id, String name, Scope scope, List<Pattern> patterns, double bankroll,
                            double profit, double roi, int bets, Instant createdAt) {}
