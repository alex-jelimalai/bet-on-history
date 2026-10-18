const SITE = 'https://pastpitch.com';

/* index.html is one file for every route, so its canonical link names the
   front page. The two legal pages are their own search results, and the
   plans page is for members: it asks not to be indexed as well as being
   kept out of robots.txt. Everything else is the front page under another
   address (sign-in, reset). */
export function applyRouteMeta(pathname: string): void {
  const own = pathname === '/terms' || pathname === '/privacy';
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = SITE + (own ? pathname : '/');
  const noindex = pathname === '/plans';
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
