package com.betonhistory.data;

public record Competition(String code, String name, String kind, String countryCode, String shortName) {
  public boolean europe() { return "EUROPE".equals(kind); }
}
