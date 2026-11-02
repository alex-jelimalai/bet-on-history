import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { App } from '../App';
import { Prerendering } from './static';

/* A public page as a signed-out visitor first sees it, as static HTML. The
   build writes the front page into index.html and each findings page into
   its own copy, so crawlers that run no JavaScript, and link previews, still
   read the words. No query runs here: the session check stays pending,
   exactly the frame the browser paints first, and the app then takes the
   page over from its own render. */
export function pageMarkup(location: string): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <StaticRouter location={location}>
        <Prerendering.Provider value={true}>
          <App />
        </Prerendering.Provider>
      </StaticRouter>
    </QueryClientProvider>
  );
}

export const homeMarkup = (): string => pageMarkup('/');

const ROOT = '<div id="root"></div>';

/* Puts the markup into the built page. Fails loudly if the root is not the
   empty element it expects, so a changed index.html cannot ship unrendered. */
export function prerender(indexHtml: string, location = '/'): string {
  if (!indexHtml.includes(ROOT)) throw new Error('index.html has no empty <div id="root"></div> to fill');
  return indexHtml.replace(ROOT, '<div id="root">' + pageMarkup(location) + '</div>');
}

/* The head of a findings page: its own title, description and canonical
   address in place of the front page's, on the same template. Only the tags
   the template is known to carry are touched, and each must be found. */
export function withPageMeta(indexHtml: string, page: { path: string; title: string; description: string }): string {
  const site = 'https://pastpitch.com';
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const title = esc(page.title) + ' | PastPitch';
  const swaps: [RegExp, string][] = [
    [/<title>[^<]*<\/title>/, '<title>' + title + '</title>'],
    [/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(page.description) + '">'],
    [/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + site + page.path + '">'],
    [/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + site + page.path + '">'],
    [/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + title + '">'],
    [/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + esc(page.description) + '">'],
    [/<meta name="twitter:title" content="[^"]*">/, '<meta name="twitter:title" content="' + title + '">'],
    [/<meta name="twitter:description" content="[^"]*">/, '<meta name="twitter:description" content="' + esc(page.description) + '">'],
    [/<meta property="og:type" content="[^"]*">/, '<meta property="og:type" content="article">'],
    [/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '']
  ];
  let out = indexHtml;
  for (const [re, to] of swaps) {
    if (!re.test(out)) throw new Error('index.html lacks the tag ' + re.source);
    out = out.replace(re, to);
  }
  return out;
}
