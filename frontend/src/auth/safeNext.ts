import { isMemberPage } from '../lib/routes';

/* Where a sign-in may send the user next: the simulator and the app's own
   signed-in pages, including a shared strategy link, so someone sent one
   lands on it after signing in. Nothing else, so a crafted ?next= can never
   bounce someone to another site. */
export function safeNext(next: string | null | undefined): string {
  return next === '/' || (!!next && isMemberPage(next)) ? next : '/';
}
