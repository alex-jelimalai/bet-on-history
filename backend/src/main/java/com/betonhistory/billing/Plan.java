package com.betonhistory.billing;

/** What an account may use. Free covers boh.billing.free-competitions; the paid plans cover every competition. */
public enum Plan {
  FREE, MONTHLY, YEARLY;

  public boolean paid() { return this != FREE; }
}
