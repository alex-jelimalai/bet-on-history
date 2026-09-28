package com.betonhistory.engine;

/** A club. `code` is the stable identifier used by scopes and strategies. */
public record Team(long id, String code, String name, String countryCode) {}
