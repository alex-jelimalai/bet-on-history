package com.betonhistory.engine;

public enum Stage {
  LEAGUE("League"), GROUP("Group stage"), R16("Round of 16"), QF("Quarter-final"), SF("Semi-final"), FINAL("Final");

  private final String label;

  Stage(String label) { this.label = label; }

  public String label() { return label; }

  public boolean knockout() { return this != LEAGUE && this != GROUP; }
}
