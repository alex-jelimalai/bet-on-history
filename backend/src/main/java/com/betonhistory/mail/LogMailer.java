package com.betonhistory.mail;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Development only: the whole mail, address and link included, goes to the log instead of a mailbox. */
public final class LogMailer implements Mailer {

  private static final Logger log = LoggerFactory.getLogger(LogMailer.class);

  @Override
  public void send(Mail mail) {
    log.info("Mail to {}\nSubject: {}\n\n{}", mail.to(), mail.subject(), mail.text());
  }
}
