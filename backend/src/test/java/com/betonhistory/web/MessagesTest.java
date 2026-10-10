package com.betonhistory.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.MessageFormat;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.ResourceBundleMessageSource;

/**
 * The API message bundles: every language has every key, keeps its
 * placeholders, escapes apostrophes where MessageFormat reads them, and keeps
 * the house rule against en and em dashes.
 */
class MessagesTest {

  static final List<String> LANGUAGES = List.of("ro", "ru", "fr", "it", "es", "pt", "de");
  static final String SENTINEL = "\u0001ARG\u0001";

  static Properties load(String name) throws IOException {
    try (InputStream in = MessagesTest.class.getResourceAsStream("/i18n/" + name + ".properties")) {
      assertThat(in).as(name).isNotNull();
      Properties p = new Properties();
      p.load(new InputStreamReader(in, StandardCharsets.UTF_8));
      return p;
    }
  }

  @Test
  void everyLanguageHasExactlyTheEnglishKeys() throws IOException {
    Properties en = load("messages");
    for (String lang : LANGUAGES) {
      assertThat(load("messages_" + lang).stringPropertyNames()).as(lang).isEqualTo(en.stringPropertyNames());
    }
  }

  @Test
  void placeholdersSurviveFormatting() throws IOException {
    Properties en = load("messages");
    for (String lang : LANGUAGES) {
      Properties p = load("messages_" + lang);
      for (String key : en.stringPropertyNames()) {
        String text = p.getProperty(key);
        assertThat(text).as(lang + " " + key).isNotBlank().doesNotContain("–", "—");
        if (!en.getProperty(key).contains("{0}")) {
          assertThat(text).as(lang + " " + key).doesNotContain("{0}");
          continue;
        }
        /* A lone apostrophe would quote the rest of the pattern and swallow
           the placeholder, so the argument must come through and every
           apostrophe in the output must have been written twice. */
        String out = new MessageFormat(text, Locale.forLanguageTag(lang)).format(new Object[] {SENTINEL});
        assertThat(out).as(lang + " " + key).contains(SENTINEL);
        long shown = out.chars().filter(c -> c == '\'').count();
        long doubled = (text.length() - text.replace("''", "").length()) / 2;
        assertThat(shown).as(lang + " " + key + " apostrophes").isEqualTo(doubled);
      }
    }
  }

  @Test
  void anUnknownLanguageFallsBackToEnglish() {
    ResourceBundleMessageSource source = new ResourceBundleMessageSource();
    source.setBasename("i18n/messages");
    source.setDefaultEncoding("UTF-8");
    source.setFallbackToSystemLocale(false);
    assertThat(source.getMessage("auth.failed", null, Locale.JAPANESE)).isEqualTo("That email and password do not match an account.");
    assertThat(source.getMessage("live.max", new Object[] {5}, Locale.forLanguageTag("ro-RO"))).contains("5");
    assertThat(source.getMessage("auth.failed", null, Locale.forLanguageTag("pt-PT")))
        .isNotEqualTo(source.getMessage("auth.failed", null, Locale.ENGLISH));
  }
}
