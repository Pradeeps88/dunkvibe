package com.dunkvibes.api.common;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Errors as { statusCode, message, error }: the shape the storefront and admin already read. */
@RestControllerAdvice
public class ErrorHandler {
  private static final Logger log = LoggerFactory.getLogger(ErrorHandler.class);

  public static Map<String, Object> body(HttpStatus s, Object message) {
    Map<String, Object> b = new LinkedHashMap<>();
    b.put("statusCode", s.value()); b.put("message", message); b.put("error", s.getReasonPhrase());
    return b;
  }

  private static ResponseEntity<Map<String, Object>> of(HttpStatus s, Object message) { return ResponseEntity.status(s).body(body(s, message)); }

  @ExceptionHandler(ApiException.class)
  ResponseEntity<Map<String, Object>> api(ApiException e) { return of(e.status(), e.getMessage()); }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<Map<String, Object>> invalid(MethodArgumentNotValidException e) {
    // in the order the fields are declared (the order the forms show them), like before
    Object target = e.getBindingResult().getTarget();
    List<String> order = target == null ? List.of() : java.util.Arrays.stream(target.getClass().getDeclaredFields()).map(java.lang.reflect.Field::getName).toList();
    List<String> msgs = e.getBindingResult().getFieldErrors().stream()
        .sorted(java.util.Comparator.comparingInt((org.springframework.validation.FieldError f) -> order.indexOf(f.getField())).thenComparing(f -> String.valueOf(f.getDefaultMessage())))
        .map(f -> f.getDefaultMessage()).distinct().toList();
    return of(HttpStatus.BAD_REQUEST, msgs);
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<Map<String, Object>> unreadable(HttpMessageNotReadableException e) {
    if (e.getCause() instanceof com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException u)
      return of(HttpStatus.BAD_REQUEST, List.of("property " + u.getPropertyName() + " should not exist"));
    return of(HttpStatus.BAD_REQUEST, "The request couldn't be read");
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  ResponseEntity<Map<String, Object>> tooBig() { return of(HttpStatus.PAYLOAD_TOO_LARGE, "Image must be under 5 MB"); }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<Map<String, Object>> denied() { return of(HttpStatus.FORBIDDEN, "Insufficient permissions"); }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<Map<String, Object>> noRoute() { return of(HttpStatus.NOT_FOUND, "Not found"); }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<Map<String, Object>> method() { return of(HttpStatus.NOT_FOUND, "Not found"); }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Map<String, Object>> other(Exception e) {
    log.error("Unhandled error", e);
    return of(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error");
  }
}
