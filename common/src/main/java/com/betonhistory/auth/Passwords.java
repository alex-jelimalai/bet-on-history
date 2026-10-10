package com.betonhistory.auth;

import java.util.Map;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;

/**
 * The one password encoder, for both apps' sign-ins.
 *
 * PBKDF2-SHA256 at 310,000 iterations for new hashes. BCrypt caps input at 72
 * bytes, which would silently cut the 128 characters the policy allows. The
 * algorithm prefix stored with each hash lets this change later without
 * breaking existing accounts.
 */
public final class Passwords {

  private Passwords() {}

  public static PasswordEncoder encoder() {
    String id = "pbkdf2@SpringSecurity_v5_8";
    return new DelegatingPasswordEncoder(id, Map.of(
        id, Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8(),
        "bcrypt", new BCryptPasswordEncoder()));
  }
}
