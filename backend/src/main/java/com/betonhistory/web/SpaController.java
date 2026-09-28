package com.betonhistory.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * The React app routes in the browser with history URLs, so any page path
 * serves index.html. Paths with a dot are files and go to the static handler;
 * /api and /actuator are never forwarded, so they keep returning JSON errors.
 */
@Controller
public class SpaController {
  @GetMapping({"/", "/{page:^(?!api$|actuator$)[^.]*$}", "/{page:^(?!api$|actuator$)[^.]*$}/**"})
  String index() { return "forward:/index.html"; }
}
