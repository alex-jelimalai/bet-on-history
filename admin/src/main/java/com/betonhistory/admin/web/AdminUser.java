package com.betonhistory.admin.web;

import java.io.Serial;
import java.io.Serializable;

/** Who is signed in to the admin pages. */
public record AdminUser(long id, String email, String name) implements Serializable {
  @Serial
  private static final long serialVersionUID = 1L;
}
