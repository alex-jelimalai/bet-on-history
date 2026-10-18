import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { App } from '../App';

/* The front page as a signed-out visitor first sees it, as static HTML. The
   build writes it into index.html, so crawlers that run no JavaScript, and
   link previews, still read the pitch. No query runs here: the session check
   stays pending, exactly the frame the browser paints first, and the app then
   takes the page over from its own render. */
export function homeMarkup(): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <StaticRouter location="/">
        <App />
      </StaticRouter>
    </QueryClientProvider>
  );
}

const ROOT = '<div id="root"></div>';

/* Puts the markup into the built page. Fails loudly if the root is not the
   empty element it expects, so a changed index.html cannot ship unrendered. */
export function prerender(indexHtml: string): string {
  if (!indexHtml.includes(ROOT)) throw new Error('index.html has no empty <div id="root"></div> to fill');
  return indexHtml.replace(ROOT, '<div id="root">' + homeMarkup() + '</div>');
}
