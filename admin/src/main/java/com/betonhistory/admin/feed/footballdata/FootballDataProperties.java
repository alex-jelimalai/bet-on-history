package com.betonhistory.admin.feed.footballdata;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** @param baseUrl where the season files and fixtures.csv are published */
@ConfigurationProperties("boh.feed.football-data")
public record FootballDataProperties(URI baseUrl) {}
