import { isFindingsPage, isMemberPage } from './routes';

const SITE = 'https://pastpitch.com';

/* index.html is one file for every route, so its canonical link names the
   front page. The two legal pages and the findings are their own search results, and the
   members' pages (the three modes, plans, a shared strategy) ask not to be
   indexed as well as being kept out of robots.txt. Everything else is the
   front page under another address (sign-in, reset). */
export function applyRouteMeta(pathname: string): void {
  const own = pathname === '/terms' || pathname === '/privacy' || isFindingsPage(pathname);
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = SITE + (own ? pathname : '/');
  const noindex = isMemberPage(pathname);
  let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (noindex && !robots) {
    robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.appendChild(robots);
  } else if (!noindex && robots) {
    robots.remove();
  }
}
