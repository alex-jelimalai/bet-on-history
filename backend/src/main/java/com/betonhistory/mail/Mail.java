package com.betonhistory.mail;

/** One plain-text email. No HTML: nothing the app sends needs it, and plain text is what every client renders alike. */
public record Mail(String to, String subject, String text) {}
