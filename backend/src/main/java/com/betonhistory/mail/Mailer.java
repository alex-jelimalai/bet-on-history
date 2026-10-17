package com.betonhistory.mail;

/** Sends one email. Implementations only deliver; what to say is decided by the caller. */
public interface Mailer {
  void send(Mail mail);
}
