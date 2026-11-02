import type { Tab } from '../features/SimContext';

/* The simulator's addresses. Each mode is a page of its own, so a tab can be
   bookmarked, reloaded and sent to someone; `/` is the manual tab and, signed
   out, the front page. `/s/{token}` opens a strategy someone shared, on the
   auto tab. Keep this list in step with App.tsx and SpaController. */
const SHARED = /^\/s\/([A-Za-z0-9_-]{1,64})$/;
const FINDING = /^\/findings\/([a-z0-9-]{1,80})$/;

export function tabFromPath(pathname: string): Tab {
  if (pathname === '/auto' || SHARED.test(pathname)) return 'auto';
  if (pathname === '/live') return 'live';
  return 'manual';
}

export function pathForTab(tab: Tab): string {
  return tab === 'manual' ? '/' : '/' + tab;
}

export function sharedToken(pathname: string): string | null {
  const m = SHARED.exec(pathname);
  return m ? m[1] : null;
}

export function sharedPath(token: string): string {
  return '/s/' + token;
}

/* The findings are public pages with their own search results: the index
   and one page per question. */
export function isFindingsPage(pathname: string): boolean {
  return pathname === '/findings' || FINDING.test(pathname);
}

/* Pages that only make sense signed in. Search engines are asked to skip
   them, and the sign-in page may send a user on to them. */
export function isMemberPage(pathname: string): boolean {
  return pathname === '/manual' || pathname === '/auto' || pathname === '/live' || pathname === '/plans' || SHARED.test(pathname);
}
