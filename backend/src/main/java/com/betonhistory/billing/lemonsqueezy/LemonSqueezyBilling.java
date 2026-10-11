package com.betonhistory.billing.lemonsqueezy;

import com.betonhistory.billing.BillingEvent;
import com.betonhistory.billing.BillingProvider;
import com.betonhistory.billing.Plan;
import com.betonhistory.billing.SubscriptionState;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lemon Squeezy, a merchant of record: buyers pay on its hosted checkout,
 * which keeps card details off our servers, and manage the subscription in its
 * customer portal.
 *
 * Webhooks are signed with an HMAC-SHA256 of the raw body, hex encoded in
 * X-Signature. The user id travels as checkout custom data, which Lemon
 * Squeezy echoes in every webhook's meta.custom_data; we set it server-side
 * when creating the checkout, so the buyer cannot choose it.
 */
public final class LemonSqueezyBilling implements BillingProvider {

  public static final String ID = "lemonsqueezy";
  private static final Pattern ID_SHAPE = Pattern.compile("[0-9]{1,20}");

  /** The JSON:API calls, so tests can answer them without the network. */
  public interface Api {
    /** The document at `path`, or null if there is none (404). */
    JsonNode get(String path) throws IOException;

    JsonNode post(String path, String body) throws IOException;
  }

  private final LemonSqueezyProperties props;
  private final Api api;
  private final JsonMapper json;
  private final SecretKeySpec signingKey;

  public LemonSqueezyBilling(LemonSqueezyProperties props, JsonMapper json) {
    this(props, new LemonSqueezyHttp(props.apiUrl(), required(props.apiKey(), "api-key"), json), json);
  }

  public LemonSqueezyBilling(LemonSqueezyProperties props, Api api, JsonMapper json) {
    required(props.apiKey(), "api-key");
    for (var e : Map.of("store-id", nz(props.storeId()), "variant-monthly", nz(props.variantMonthly()),
        "variant-yearly", nz(props.variantYearly())).entrySet()) {
      if (!ID_SHAPE.matcher(e.getValue()).matches()) {
        throw new IllegalStateException("boh.billing.lemonsqueezy." + e.getKey() + " must be a Lemon Squeezy id");
      }
    }
    this.props = props;
    this.api = api;
    this.json = json;
    this.signingKey = new SecretKeySpec(required(props.webhookSecret(), "webhook-secret").getBytes(StandardCharsets.UTF_8),
        "HmacSHA256");
  }

  @Override
  public String id() { return ID; }

  @Override
  public URI checkout(long userId, String email, Plan plan, URI returnUrl) {
    String variant = switch (plan) {
      case MONTHLY -> props.variantMonthly();
      case YEARLY -> props.variantYearly();
      case FREE -> throw new IllegalArgumentException("The free plan has no checkout");
    };
    Map<String, Object> body = Map.of("data", Map.of(
        "type", "checkouts",
        "attributes", Map.of(
            "checkout_data", Map.of("email", email, "custom", Map.of("user_id", String.valueOf(userId))),
            "product_options", Map.of("redirect_url", returnUrl.toString())),
        "relationships", Map.of(
            "store", Map.of("data", Map.of("type", "stores", "id", props.storeId())),
            "variant", Map.of("data", Map.of("type", "variants", "id", variant)))));
    JsonNode doc = call(() -> api.post("checkouts", json.writeValueAsString(body)));
    URI url = doc == null ? null : uri(text(doc.path("data").path("attributes").path("url")));
    if (url == null) throw new Unreachable("Lemon Squeezy returned no checkout URL");
    return url;
  }

  @Override
  public Optional<SubscriptionState> subscription(String subscriptionId) {
    return document(subscriptionId).map(d -> state(d.path("data")));
  }

  @Override
  public Optional<URI> portal(String subscriptionId) {
    return document(subscriptionId).map(d -> uri(text(d.path("data").path("attributes").path("urls").path("customer_portal"))));
  }

  @Override
  public BillingEvent event(byte[] body, String signature) {
    if (!signed(body, signature)) throw new InvalidSignature();
    JsonNode doc = json.readTree(new String(body, StandardCharsets.UTF_8));
    JsonNode meta = doc.path("meta");
    String name = nz(text(meta.path("event_name")));
    Long userId = userId(text(meta.path("custom_data").path("user_id")));
    JsonNode data = doc.path("data");
    SubscriptionState state = "subscriptions".equals(text(data.path("type"))) ? state(data) : null;
    return new BillingEvent(name, userId, state);
  }

  /** Constant-time, on the bytes as received: parsing first could let a re-serialised body pass. */
  boolean signed(byte[] body, String signature) {
    if (signature == null || signature.isBlank()) return false;
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(signingKey);
      byte[] expected = HexFormat.of().formatHex(mac.doFinal(body)).getBytes(StandardCharsets.US_ASCII);
      return MessageDigest.isEqual(expected, signature.trim().toLowerCase(java.util.Locale.ROOT).getBytes(StandardCharsets.US_ASCII));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  /*
   * Null when the subscription is not one of ours: another store, or a
   * variant that is neither plan, or missing the fields we rely on.
   */
  private SubscriptionState state(JsonNode data) {
    JsonNode a = data.path("attributes");
    String id = text(data.path("id"));
    Plan plan = plan(text(a.path("variant_id")));
    Instant updated = instant(text(a.path("updated_at")));
    if (id == null || plan == null || updated == null || !props.storeId().equals(text(a.path("store_id")))) return null;
    String status = text(a.path("status"));
    if (status == null) return null;
    return new SubscriptionState(ID, id, text(a.path("customer_id")), text(a.path("variant_id")), plan, status,
        instant(text(a.path("renews_at"))), instant(text(a.path("ends_at"))), a.path("test_mode").asBoolean(false), updated);
  }

  private Plan plan(String variant) {
    if (props.variantMonthly().equals(variant)) return Plan.MONTHLY;
    if (props.variantYearly().equals(variant)) return Plan.YEARLY;
    return null;
  }

  private Optional<JsonNode> document(String subscriptionId) {
    if (subscriptionId == null || !ID_SHAPE.matcher(subscriptionId).matches()) return Optional.empty();
    return Optional.ofNullable(call(() -> api.get("subscriptions/" + subscriptionId)));
  }

  private interface Call { JsonNode run() throws IOException; }

  private static JsonNode call(Call c) {
    try {
      return c.run();
    } catch (IOException e) {
      throw new Unreachable(e.getMessage());
    }
  }

  private static String text(JsonNode n) {
    if (n == null || n.isMissingNode() || n.isNull()) return null;
    String s = n.asString();
    return s == null || s.isBlank() ? null : s;
  }

  private static Long userId(String s) {
    if (s == null || !ID_SHAPE.matcher(s).matches()) return null;
    try {
      return Long.parseLong(s);
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static Instant instant(String s) {
    if (s == null) return null;
    try {
      return Instant.parse(s);
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  /* Only https links are handed to the browser. */
  private static URI uri(String s) {
    if (s == null) return null;
    try {
      URI u = URI.create(s);
      return "https".equals(u.getScheme()) && u.getHost() != null ? u : null;
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  private static String nz(String s) { return s == null ? "" : s.trim(); }

  private static String required(String value, String name) {
    if (value == null || value.isBlank()) throw new IllegalStateException("boh.billing.lemonsqueezy." + name + " is not set");
    return value;
  }
}
