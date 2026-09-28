package com.betonhistory.web;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** An error the API reports to the client as-is. Messages must be safe to show. */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final Map<String, String> fieldErrors;
  private final Long retryAfterSeconds;

  public ApiException(HttpStatus status, String message) { this(status, message, null, null); }

  public ApiException(HttpStatus status, String message, Map<String, String> fieldErrors, Long retryAfterSeconds) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
  }

  public static ApiException badRequest(String message) { return new ApiException(HttpStatus.BAD_REQUEST, message); }

  public static ApiException notFound(String message) { return new ApiException(HttpStatus.NOT_FOUND, message); }

  public static ApiException invalid(Map<String, String> fieldErrors) {
    return new ApiException(HttpStatus.BAD_REQUEST, "Please check the highlighted fields.", fieldErrors, null);
  }

  public HttpStatus status() { return status; }
  public Map<String, String> fieldErrors() { return fieldErrors; }
  public Long retryAfterSeconds() { return retryAfterSeconds; }
}
