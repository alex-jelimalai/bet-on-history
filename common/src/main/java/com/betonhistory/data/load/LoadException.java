package com.betonhistory.data.load;

import java.util.List;

/** A season file that cannot be loaded. Nothing from it has been written. */
public class LoadException extends RuntimeException {

  private final List<String> problems;

  public LoadException(String message) {
    super(message);
    this.problems = List.of();
  }

  public LoadException(String file, List<String> problems) {
    super(file + ": " + problems.size() + (problems.size() == 1 ? " problem" : " problems")
        + (problems.size() >= MatchFile.MAX_PROBLEMS ? " (stopped counting)" : ""));
    this.problems = List.copyOf(problems);
  }

  public List<String> problems() { return problems; }
}
