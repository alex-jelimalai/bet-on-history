package com.betonhistory.billing.lemonsqueezy;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.betonhistory.billing.BillingEvent;
import com.betonhistory.billing.BillingProvider;
import com.betonhistory.billing.Plan;
import java.net.URI;
import java.time.Instant;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Signatures, payload translation and the checkout request, with the API answered in memory. Ids are made up. */
class LemonSqueezyBillingTest {

  static final String SECRET = "test-signing-secret";
  static final LemonSqueezyProperties PROPS = new LemonSqueezyProperties(URI.create("https://api.example.test/v1/"),
      "test-key", SECRET, "11", "101", "102");
  static final JsonMapper JSON = JsonMapper.builder().build();

  final Map<String, String> answers = new HashMap<>();
  final Map<String, String> posted = new HashMap<>();
  final LemonSqueezyBilling billing = new LemonSqueezyBilling(PROPS, new LemonSqueezyBilling.Api() {
    @Override
    public JsonNode get(String path) { return answers.containsKey(path) ? JSON.readTree(answers.get(path)) : null; }

    @Override
    public JsonNode post(String path, String body) {
      posted.put(path, body);
      return JSON.readTree(answers.get(path));
    }
  }, JSON);

  static String sign(String body) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(SECRET.getBytes(UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(body.getBytes(UTF_8)));
  }

  static String subscription(String event, String userId, String store, String variant, String status, String updated) {
    String custom = userId == null ? "" : ",\"custom_data\":{\"user_id\":\"" + userId + "\"}";
    return """
        {"meta":{"event_name":"%s"%s},
         "data":{"type":"subscriptions","id":"5001","attributes":{
           "store_id":%s,"customer_id":7001,"variant_id":%s,"status":"%s","user_email":"buyer@example.com",
           "renews_at":"2026-11-11T09:00:00.000000Z","ends_at":null,"test_mode":true,
           "updated_at":"%s","urls":{"customer_portal":"https://shop.example.test/billing?sig=abc"}}}}"""
        .formatted(event, custom, store, variant, status, updated);
  }

  @Test
  void aSignedSubscriptionEventIsTranslated() throws Exception {
    String body = subscription("subscription_created", "42", "11", "102", "active", "2026-10-11T09:00:00.000000Z");
    BillingEvent e = billing.event(body.getBytes(UTF_8), sign(body));
    assertThat(e.name()).isEqualTo("subscription_created");
    assertThat(e.userId()).isEqualTo(42L);
    var s = e.subscription();
    assertThat(s.subscriptionId()).isEqualTo("5001");
    assertThat(s.customerId()).isEqualTo("7001");
    assertThat(s.plan()).isEqualTo(Plan.YEARLY);
    assertThat(s.status()).isEqualTo("active");
    assertThat(s.renewsAt()).isEqualTo(Instant.parse("2026-11-11T09:00:00Z"));
    assertThat(s.endsAt()).isNull();
    assertThat(s.testMode()).isTrue();
    assertThat(s.updatedAt()).isEqualTo(Instant.parse("2026-10-11T09:00:00Z"));
  }

  @Test
  void aBadMissingOrReshapedSignatureIsRefused() throws Exception {
    String body = subscription("subscription_created", "42", "11", "102", "active", "2026-10-11T09:00:00Z");
    String good = sign(body);
    for (String sig : new String[] {null, "", "00", good.substring(1), good.replace(good.charAt(0), good.charAt(0) == 'a' ? 'b' : 'a')}) {
      assertThatThrownBy(() -> billing.event(body.getBytes(UTF_8), sig)).as(String.valueOf(sig))
          .isInstanceOf(BillingProvider.InvalidSignature.class);
    }
    /* The signature covers the bytes as sent, so the same JSON re-spaced fails. */
    assertThatThrownBy(() -> billing.event(body.replace("\n", " ").getBytes(UTF_8), good))
        .isInstanceOf(BillingProvider.InvalidSignature.class);
    assertThat(billing.event(body.getBytes(UTF_8), good.toUpperCase()).userId()).isEqualTo(42L);
  }

  @Test
  void otherStoresVariantsAndNonSubscriptionsCarryNoSubscription() throws Exception {
    for (String body : new String[] {
        subscription("subscription_created", "42", "99", "102", "active", "2026-10-11T09:00:00Z"),
        subscription("subscription_created", "42", "11", "555", "active", "2026-10-11T09:00:00Z"),
        subscription("subscription_created", "42", "11", "102", "active", "not a time"),
        "{\"meta\":{\"event_name\":\"order_created\"},\"data\":{\"type\":\"orders\",\"id\":\"9\",\"attributes\":{}}}"}) {
      assertThat(billing.event(body.getBytes(UTF_8), sign(body)).subscription()).as(body).isNull();
    }
  }

  @Test
  void aUserIdThatIsNotANumberIsDropped() throws Exception {
    String body = subscription("subscription_updated", "42 OR 1=1", "11", "101", "active", "2026-10-11T09:00:00Z");
    BillingEvent e = billing.event(body.getBytes(UTF_8), sign(body));
    assertThat(e.userId()).isNull();
    assertThat(e.subscription().plan()).isEqualTo(Plan.MONTHLY);
  }

  @Test
  void checkoutCarriesTheUserIdAndVariant() {
    answers.put("checkouts", "{\"data\":{\"type\":\"checkouts\",\"id\":\"c1\",\"attributes\":{\"url\":\"https://shop.example.test/checkout/c1\"}}}");
    URI url = billing.checkout(42, "buyer@example.com", Plan.MONTHLY, URI.create("https://app.example.test/plans?checkout=done"));
    assertThat(url).hasToString("https://shop.example.test/checkout/c1");
    JsonNode sent = JSON.readTree(posted.get("checkouts")).path("data");
    assertThat(sent.path("relationships").path("store").path("data").path("id").asString()).isEqualTo("11");
    assertThat(sent.path("relationships").path("variant").path("data").path("id").asString()).isEqualTo("101");
    assertThat(sent.path("attributes").path("checkout_data").path("custom").path("user_id").asString()).isEqualTo("42");
    assertThat(sent.path("attributes").path("product_options").path("redirect_url").asString())
        .isEqualTo("https://app.example.test/plans?checkout=done");
  }

  @Test
  void aCheckoutUrlThatIsNotHttpsIsRefused() {
    answers.put("checkouts", "{\"data\":{\"attributes\":{\"url\":\"javascript:alert(1)\"}}}");
    assertThatThrownBy(() -> billing.checkout(42, "buyer@example.com", Plan.YEARLY, URI.create("https://app.example.test/plans")))
        .isInstanceOf(BillingProvider.Unreachable.class);
  }

  @Test
  void subscriptionsAndPortalsAreLookedUpOnlyByNumericId() throws Exception {
    String doc = subscription("x", null, "11", "101", "cancelled", "2026-10-12T09:00:00Z");
    answers.put("subscriptions/5001", doc);
    assertThat(billing.subscription("5001")).get().extracting(s -> s.status()).isEqualTo("cancelled");
    assertThat(billing.portal("5001")).contains(URI.create("https://shop.example.test/billing?sig=abc"));
    assertThat(billing.subscription("../stores/1")).isEmpty();
    assertThat(billing.subscription("404")).isEmpty();
  }

  @Test
  void itRefusesToStartWithoutItsSettings() {
    assertThatThrownBy(() -> new LemonSqueezyBilling(new LemonSqueezyProperties(PROPS.apiUrl(), "k", "", "11", "101", "102"), JSON))
        .hasMessageContaining("webhook-secret");
    assertThatThrownBy(() -> new LemonSqueezyBilling(new LemonSqueezyProperties(PROPS.apiUrl(), "k", "s", "11", "", "102"), JSON))
        .hasMessageContaining("variant-monthly");
    assertThatThrownBy(() -> new LemonSqueezyBilling(new LemonSqueezyProperties(URI.create("http://api.example.test/"), "k", "s", "11", "101", "102"), JSON))
        .hasMessageContaining("https");
  }
}
