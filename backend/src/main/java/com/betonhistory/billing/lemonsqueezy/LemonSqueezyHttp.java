package com.betonhistory.billing.lemonsqueezy;

import com.betonhistory.billing.BillingProvider;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The Lemon Squeezy API over HTTPS. The key travels only in the Authorization
 * header; errors name the status and never the key or the response body.
 */
final class LemonSqueezyHttp implements LemonSqueezyBilling.Api {

  private static final Duration TIMEOUT = Duration.ofSeconds(20);
  private static final int MAX_BYTES = 1 << 20;
  private static final String JSON_API = "application/vnd.api+json";

  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
      .followRedirects(HttpClient.Redirect.NEVER).build();
  private final String base;
  private final String key;
  private final JsonMapper json;

  LemonSqueezyHttp(URI base, String key, JsonMapper json) {
    if (base == null || !"https".equals(base.getScheme()) || base.getHost() == null) {
      throw new IllegalStateException("boh.billing.lemonsqueezy.api-url must be an https URL");
    }
    String url = base.toString();
    this.base = url.endsWith("/") ? url : url + "/";
    this.key = key;
    this.json = json;
  }

  @Override
  public JsonNode get(String path) throws IOException { return send(request(path).GET()); }

  @Override
  public JsonNode post(String path, String body) throws IOException {
    return send(request(path).header("Content-Type", JSON_API).POST(HttpRequest.BodyPublishers.ofString(body)));
  }

  private HttpRequest.Builder request(String path) {
    return HttpRequest.newBuilder(URI.create(base + path)).timeout(TIMEOUT)
        .header("Accept", JSON_API).header("Authorization", "Bearer " + key);
  }

  private JsonNode send(HttpRequest.Builder request) throws IOException {
    try {
      HttpResponse<InputStream> response = http.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
      try (InputStream in = response.body()) {
        if (response.statusCode() == 404) return null;
        if (response.statusCode() == 400 || response.statusCode() == 422) {
          throw new BillingProvider.Rejected("Lemon Squeezy refused the request with HTTP " + response.statusCode());
        }
        if (response.statusCode() / 100 != 2) throw new IOException("Lemon Squeezy answered HTTP " + response.statusCode());
        byte[] body = in.readNBytes(MAX_BYTES + 1);
        if (body.length > MAX_BYTES) throw new IOException("Lemon Squeezy response too large");
        return json.readTree(new String(body, StandardCharsets.UTF_8));
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IOException("interrupted", e);
    }
  }
}
