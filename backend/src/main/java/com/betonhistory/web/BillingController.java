package com.betonhistory.web;

import com.betonhistory.account.SessionUser;
import com.betonhistory.billing.BillingProperties;
import com.betonhistory.billing.BillingService;
import com.betonhistory.billing.Plan;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/billing")
public class BillingController {

  public static final String WEBHOOK = "/api/billing/webhook";
  /* A subscription event is a few kilobytes; anything far larger is not one. */
  private static final int MAX_WEBHOOK_BYTES = 64 * 1024;

  private final BillingService billing;
  private final BillingProperties props;

  public BillingController(BillingService billing, BillingProperties props) {
    this.billing = billing;
    this.props = props;
  }

  @GetMapping("/plans")
  Dto.Plans plans() {
    return new Dto.Plans(billing.available(), props.currency(), props.freeCompetitions(), List.of(
        new Dto.PlanOffer(Plan.MONTHLY.name(), props.prices().monthly(), "month"),
        new Dto.PlanOffer(Plan.YEARLY.name(), props.prices().yearly(), "year")));
  }

  @PostMapping("/checkout")
  Dto.Redirect checkout(@AuthenticationPrincipal SessionUser me, @RequestBody Dto.CheckoutRequest body) {
    return new Dto.Redirect(billing.checkout(me.id(), plan(body == null ? null : body.plan())).toString());
  }

  @PostMapping("/portal")
  Dto.Redirect portal(@AuthenticationPrincipal SessionUser me) { return new Dto.Redirect(billing.portal(me.id()).toString()); }

  @PostMapping("/sync")
  Dto.PlanInfo sync(@AuthenticationPrincipal SessionUser me) { return Views.plan(billing.sync(me.id())); }

  /** Read as raw bytes: the signature covers the body exactly as sent. */
  @PostMapping("/webhook")
  ResponseEntity<Void> webhook(HttpServletRequest req, @RequestHeader(value = "X-Signature", required = false) String signature)
      throws IOException {
    if (req.getContentLengthLong() > MAX_WEBHOOK_BYTES) throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "error.request");
    byte[] body;
    try (InputStream in = req.getInputStream()) {
      body = in.readNBytes(MAX_WEBHOOK_BYTES + 1);
    }
    if (body.length > MAX_WEBHOOK_BYTES) throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "error.request");
    billing.webhook(body, signature);
    return ResponseEntity.ok().build();
  }

  private static Plan plan(String id) {
    if (id == null) throw ApiException.badRequest("billing.plan");
    try {
      return Plan.valueOf(id.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest("billing.plan");
    }
  }
}
