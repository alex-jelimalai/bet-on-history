/* Where a sign-in may send the user next. Only paths named here are allowed,
   so a crafted ?next= can never bounce someone to another site. */
export const SAFE_NEXT = ['/'];

export function safeNext(next: string | null | undefined): string {
  return next && SAFE_NEXT.includes(next) ? next : '/';
}
