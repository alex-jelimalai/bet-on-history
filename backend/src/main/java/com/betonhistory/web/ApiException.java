package com.betonhistory.web;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * An error the API reports to the client. The message is a key into
 * `i18n/messages*.properties`, resolved in the caller's language by
 * {@link ApiExceptionHandler}, so every message must be safe to show. Field
 * errors map a field name to a key in the same way.
 */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final transient Object[] args;
  private final Map<String, String> fieldErrors;
  private final Long retryAfterSeconds;
  private final boolean planRequired;

  public ApiException(HttpStatus status, String key, Object... args) { this(status, key, args, null, null, false); }

  private ApiException(HttpStatus status, String key, Object[] args, Map<String, String> fieldErrors, Long retryAfterSeconds,
                       boolean planRequired) {
    super(key);
    this.status = status;
    this.args = args;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
    this.planRequired = planRequired;
  }

  public static ApiException badRequest(String key, Object... args) { return new ApiException(HttpStatus.BAD_REQUEST, key, args); }

  public static ApiException notFound(String key, Object... args) { return new ApiException(HttpStatus.NOT_FOUND, key, args); }

  public static ApiException invalid(Map<String, String> fieldErrors) {
    return new ApiException(HttpStatus.BAD_REQUEST, "error.fields", new Object[0], fieldErrors, null, false);
  }

  public static ApiException tooManyRequests(long retryAfterSeconds, String key, Object... args) {
    return new ApiException(HttpStatus.TOO_MANY_REQUESTS, key, args, null, retryAfterSeconds, false);
  }

  /** The account's plan does not cover the competition named. The client offers an upgrade. */
  public static ApiException planRequired(String competitionName) {
    return new ApiException(HttpStatus.FORBIDDEN, "plan.required", new Object[] {competitionName}, null, null, true);
  }

  public HttpStatus status() { return status; }
  public String key() { return getMessage(); }
  public Object[] args() { return args; }
  public Map<String, String> fieldErrors() { return fieldErrors; }
  public Long retryAfterSeconds() { return retryAfterSeconds; }
  public boolean planRequired() { return planRequired; }
}
