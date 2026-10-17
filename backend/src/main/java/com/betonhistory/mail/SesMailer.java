package com.betonhistory.mail;

import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.Body;
import software.amazon.awssdk.services.sesv2.model.Content;
import software.amazon.awssdk.services.sesv2.model.Destination;
import software.amazon.awssdk.services.sesv2.model.EmailContent;
import software.amazon.awssdk.services.sesv2.model.Message;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;

/** Amazon SES. The sender's domain must be verified there, and the caller's role needs ses:SendEmail. */
public final class SesMailer implements Mailer {

  private final SesV2Client ses;
  private final String from;

  public SesMailer(SesV2Client ses, String from) {
    this.ses = ses;
    this.from = from;
  }

  @Override
  public void send(Mail mail) {
    Content utf8Subject = Content.builder().data(mail.subject()).charset("UTF-8").build();
    Content utf8Text = Content.builder().data(mail.text()).charset("UTF-8").build();
    ses.sendEmail(SendEmailRequest.builder()
        .fromEmailAddress(from)
        .destination(Destination.builder().toAddresses(mail.to()).build())
        .content(EmailContent.builder()
            .simple(Message.builder().subject(utf8Subject).body(Body.builder().text(utf8Text).build()).build())
            .build())
        .build());
  }
}
