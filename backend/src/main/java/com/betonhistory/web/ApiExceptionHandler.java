package com.betonhistory.web;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Every API error leaves as `ApiError`, worded in the request's
 * Accept-Language when there is a bundle for it and in English otherwise.
 * Unexpected exceptions are logged in full but reach the client only as a
 * generic message, so no stack trace or SQL detail leaks.
 */
@RestControllerAdvice
public class ApiExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

  private final MessageSource messages;

  public ApiExceptionHandler(MessageSource messages) { this.messages = messages; }

  private String text(String key, Object... args) {
    return messages.getMessage(key, args, key, LocaleContextHolder.getLocale());
  }

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ApiError(String message, Map<String, String> fieldErrors, Long retryAfterSeconds, Boolean planRequired) {
    ApiError(String message, Map<String, String> fieldErrors, Long retryAfterSeconds) {
      this(message, fieldErrors, retryAfterSeconds, null);
    }
  }

  @ExceptionHandler(ApiException.class)
  ResponseEntity<ApiError> api(ApiException e) {
    Map<String, String> fields = e.fieldErrors() == null ? null : e.fieldErrors().entrySet().stream()
        .collect(Collectors.toMap(Map.Entry::getKey, f -> text(f.getValue()), (a, b) -> a, LinkedHashMap::new));
    return ResponseEntity.status(e.status())
        .body(new ApiError(text(e.key(), e.args()), fields, e.retryAfterSeconds(), e.planRequired() ? Boolean.TRUE : null));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<ApiError> invalid(MethodArgumentNotValidException e) {
    Map<String, String> fields = new LinkedHashMap<>();
    e.getBindingResult().getFieldErrors().forEach(f -> fields.putIfAbsent(f.getField(), f.getDefaultMessage()));
    return ResponseEntity.badRequest().body(new ApiError(text("error.fields"), fields, null));
  }

  @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
      MissingServletRequestParameterException.class, IllegalArgumentException.class})
  ResponseEntity<ApiError> unreadable(Exception e) {
    return ResponseEntity.badRequest().body(new ApiError(text("error.request"), null, null));
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<ApiError> missing(NoResourceFoundException e) {
    return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ApiError(text("error.notFound"), null, null));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ApiError> unexpected(Exception e) {
    log.error("Unhandled error", e);
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
        .body(new ApiError(text("error.unexpected"), null, null));
  }
}
