package com.betonhistory.mail;

import com.betonhistory.config.BohProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.services.sesv2.SesV2Client;

/**
 * Picks the mailer named by boh.mail.provider. `none` is the default and
 * sends nothing, so a server without email configured still answers reset
 * requests the same way. `log` is for development: the mail, link included,
 * goes to the log. `ses` is production.
 */
@Configuration
public class MailConfig {

  private static final Logger log = LoggerFactory.getLogger(MailConfig.class);

  @Bean
  Mailer mailer(BohProperties props) {
    String provider = props.mail().provider() == null ? "none" : props.mail().provider();
    return switch (provider) {
      case "none" -> mail -> log.debug("No mailer configured; dropping mail to a user ({} characters)", mail.text().length());
      case "log" -> new LogMailer();
      case "ses" -> {
        if (props.mail().from() == null || props.mail().from().isBlank()) {
          throw new IllegalStateException("boh.mail.from is required with the ses mailer");
        }
        /* Region and credentials come from the default chains: on the instance,
           the instance role through the metadata service. */
        var client = SesV2Client.builder().httpClientBuilder(UrlConnectionHttpClient.builder()).build();
        yield new SesMailer(client, props.mail().from());
      }
      default -> throw new IllegalStateException("Unknown boh.mail.provider " + provider);
    };
  }
}
