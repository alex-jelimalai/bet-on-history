package com.betonhistory.account;

import java.util.Locale;
import java.util.Set;

/**
 * Length over composition, as current guidance recommends: 12 to 128
 * characters and not on a list of the most guessed passwords. The list is
 * short here; a real deployment should check a breached-password corpus.
 */
public final class PasswordPolicy {

  static final Set<String> COMMON = Set.of("password", "password1", "password123", "123456789012", "qwertyuiop",
      "letmein123", "iloveyou123", "football123", "soccer12345", "welcome12345", "admin1234567", "passw0rd1234",
      "bettingwin123", "qwerty123456", "abc123456789");

  private PasswordPolicy() {}

  /** Null when acceptable, otherwise the message to show. */
  public static String problem(String password) {
    if (password == null || password.length() < 12 || password.length() > 128) return "At least 12 characters is required.";
    if (COMMON.contains(password.toLowerCase(Locale.ROOT))) return "Not a common password is required.";
    return null;
  }
}
