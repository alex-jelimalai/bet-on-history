package com.betonhistory.engine;

/**
 * Which side a strategy follows when two of its chosen clubs meet. One game
 * takes one bet: following both clubs would back opposite outcomes of the
 * same match, or double the stake on one. The other club's game still counts
 * towards its own runs, so only the bet is skipped.
 */
public enum Meeting {
  HOME("home"), AWAY("away");

  private final String id;

  Meeting(String id) { this.id = id; }

  public String id() { return id; }

  /** Whether a chosen club's game is bet on from its side. */
  public boolean follows(boolean home, boolean opponentChosen) {
    return !opponentChosen || home == (this == HOME);
  }

  public static Meeting byId(String id) {
    for (Meeting m : values()) if (m.id.equals(id)) return m;
    throw new IllegalArgumentException("Unknown meeting side " + id);
  }
}
