package com.betonhistory.account;

import java.io.Serial;
import java.io.Serializable;
import java.security.Principal;

/**
 * What the session remembers about who is signed in. Kept small: it is
 * serialised into the session table. As a Principal its name is the account
 * id, which Spring Session indexes, so every session of one account can be
 * found and ended (see PasswordResetService).
 */
public record SessionUser(long id, String email) implements Serializable, Principal {
  @Serial
  private static final long serialVersionUID = 1L;

  @Override
  public String getName() { return Long.toString(id); }
}
