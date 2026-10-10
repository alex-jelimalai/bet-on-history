package com.betonhistory.admin.feed;

import com.betonhistory.data.load.MatchFile;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

/**
 * HTTPS GETs for feed providers. Redirects are followed only to other HTTPS
 * addresses, and a body is cut off at the size a season file may be. Headers
 * can carry a licensed feed's API key; they are never logged, and errors name
 * only the status.
 */
public final class FeedHttp {

  private static final Duration TIMEOUT = Duration.ofSeconds(60);

  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15))
      .followRedirects(HttpClient.Redirect.NORMAL).build();
  private final String base;
  private final Map<String, String> headers;

  /** @param base where the provider's paths start; https only */
  public FeedHttp(URI base, Map<String, String> headers) {
    if (base == null || !"https".equals(base.getScheme()) || base.getHost() == null) {
      throw new IllegalStateException("A feed's base URL must be an https URL");
    }
    String url = base.toString();
    this.base = url.endsWith("/") ? url : url + "/";
    this.headers = Map.copyOf(headers);
  }

  /** The body at `path` under the base URL, or null if there is nothing there (404). */
  public byte[] get(String path) throws IOException {
    HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(base + path)).timeout(TIMEOUT)
        .header("User-Agent", "bet-on-history season import").GET();
    headers.forEach(request::header);
    try {
      HttpResponse<InputStream> response = http.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
      try (InputStream in = response.body()) {
        if (response.statusCode() == 404) return null;
        if (response.statusCode() != 200) throw new IOException("HTTP " + response.statusCode());
        byte[] body = in.readNBytes((int) MatchFile.MAX_BYTES + 1);
        if (body.length > MatchFile.MAX_BYTES) throw new IOException("larger than " + (MatchFile.MAX_BYTES >> 20) + " MB");
        return body;
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IOException("interrupted", e);
    }
  }
}
