import { createContext } from 'react';

/* True while the build renders a page to static HTML (src/prerender), false
   in the browser and in tests. A component that has a form for a page with
   no layout yet, such as a chart that would otherwise measure its host,
   reads this rather than probing for `window`. */
export const Prerendering = createContext(false);
