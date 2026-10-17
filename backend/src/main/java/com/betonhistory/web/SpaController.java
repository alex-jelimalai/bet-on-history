package com.betonhistory.web;

import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * The React app routes in the browser with history URLs, so its pages serve
 * index.html. Keep PAGES in step with the routes in App.tsx.
 *
 * Any other page path is a real 404 rather than the app with a 200, so search
 * engines don't index endless copies of the home page. Paths with a dot are
 * files and go to the static handler; /api and /actuator are never caught
 * here, so they keep returning JSON errors.
 */
@Controller
public class SpaController {

  private static final Resource NOT_FOUND = new ClassPathResource("META-INF/resources/404.html");

  @GetMapping({"/", "/login", "/reset", "/plans", "/terms", "/privacy"})
  String index() { return "forward:/index.html"; }

  /* The first segment decides: api and actuator keep their JSON errors, and
     assets holds the built bundle, served by the static handler. */
  @GetMapping({"/{page:^(?!api$|actuator$|assets$)[^.]*$}", "/{page:^(?!api$|actuator$|assets$)[^.]*$}/**"})
  ResponseEntity<Resource> missing() {
    var res = ResponseEntity.status(HttpStatus.NOT_FOUND);
    /* The page is packaged with the frontend, absent from -DskipFrontend builds. */
    return NOT_FOUND.exists() ? res.contentType(MediaType.TEXT_HTML).body(NOT_FOUND) : res.build();
  }
}
