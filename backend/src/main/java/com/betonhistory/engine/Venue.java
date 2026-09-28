package com.betonhistory.engine;

public enum Venue {
  ANY("any", "home or away"), HOME("home", "at home"), AWAY("away", "away");

  private final String id;
  private final String label;

  Venue(String id, String label) {
    this.id = id;
    this.label = label;
  }

  public String id() { return id; }
  public String label() { return label; }

  public static Venue byId(String id) {
    for (Venue v : values()) if (v.id.equals(id)) return v;
    throw new IllegalArgumentException("Unknown venue " + id);
  }
}
