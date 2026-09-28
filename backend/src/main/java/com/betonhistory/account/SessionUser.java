package com.betonhistory.account;

import java.io.Serial;
import java.io.Serializable;

/** What the session remembers about who is signed in. Kept small: it is serialised into the session table. */
public record SessionUser(long id, String email) implements Serializable {
  @Serial
  private static final long serialVersionUID = 1L;
}
