package com.betonhistory.it;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import jakarta.servlet.http.Cookie;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Drives MockMvc the way the React app drives the server: it keeps the cookies
 * it is sent (the session and XSRF-TOKEN) and echoes the CSRF token in the
 * X-XSRF-TOKEN header on every non-GET request.
 */
final class Browser {

  /** body is parsed only for JSON answers; a page or a script leaves it null. */
  record Response(int status, JsonNode body, String raw, String contentType) {}

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private final MockMvc mvc;
  private final Map<String, String> cookies = new LinkedHashMap<>();
  private boolean sendCsrf = true;
  private String language;

  Browser(MockMvc mvc) { this.mvc = mvc; }

  Browser withoutCsrf() {
    sendCsrf = false;
    return this;
  }

  /** Sends Accept-Language, as the app does with the language picked in its header. */
  Browser language(String tag) {
    language = tag;
    return this;
  }

  String cookie(String name) { return cookies.get(name); }

  Response get(String url) { return send(HttpMethod.GET, url, null); }
  Response post(String url, Object body) { return send(HttpMethod.POST, url, body); }
  Response put(String url, Object body) { return send(HttpMethod.PUT, url, body); }
  Response patch(String url, Object body) { return send(HttpMethod.PATCH, url, body); }
  Response delete(String url) { return send(HttpMethod.DELETE, url, null); }

  /** What the app does on boot and after signing in or out. */
  Browser csrf() {
    get("/api/auth/csrf");
    return this;
  }

  Response send(HttpMethod method, String url, Object body) {
    try {
      /* A URI, not a template string, so an already-encoded path is not encoded twice. */
      MockHttpServletRequestBuilder req = request(method, java.net.URI.create(url)).accept(MediaType.APPLICATION_JSON);
      if (!cookies.isEmpty()) req.cookie(cookies.entrySet().stream().map(e -> new Cookie(e.getKey(), e.getValue())).toArray(Cookie[]::new));
      if (language != null) req.header("Accept-Language", language);
      if (sendCsrf && method != HttpMethod.GET && cookies.containsKey("XSRF-TOKEN")) req.header("X-XSRF-TOKEN", cookies.get("XSRF-TOKEN"));
      if (body != null) req.contentType(MediaType.APPLICATION_JSON).content(body instanceof String s ? s : JSON.writeValueAsString(body));
      MvcResult result = mvc.perform(req).andReturn();
      MockHttpServletResponse res = result.getResponse();
      for (String header : res.getHeaders("Set-Cookie")) keep(header);
      String raw = res.getContentAsString();
      String type = res.getContentType() == null ? "" : res.getContentType();
      JsonNode json = raw.isBlank() || !type.contains("json") ? null : JSON.readTree(raw);
      return new Response(res.getStatus(), json, raw, type);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private void keep(String header) {
    String pair = header.split(";", 2)[0];
    int eq = pair.indexOf('=');
    String name = pair.substring(0, eq).trim(), value = pair.substring(eq + 1).trim();
    boolean expired = header.toLowerCase().contains("max-age=0") || value.isEmpty();
    if (expired) cookies.remove(name);
    else cookies.put(name, value);
  }
}
