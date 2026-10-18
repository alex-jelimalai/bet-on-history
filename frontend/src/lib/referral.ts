/* The channel tag a shared link carries, as in pastpitch.com/?ref=hn, so the
   admin pages can count sign-ups per place a link was posted. It is held in
   memory only: nothing is written to the browser, so the privacy page's
   account of storage stays true. The cost is that a reload before signing up
   loses it, which is accepted. The server applies the same slug rule and
   drops anything else rather than refusing the sign-up. */
const SLUG = /^[a-z0-9][a-z0-9_.-]{0,39}$/;

let ref: string | undefined;

export function rememberRef(value: string | null): void {
  const v = (value ?? '').trim().toLowerCase();
  if (SLUG.test(v)) ref = v;
}

export function signupRef(): string | undefined {
  return ref;
}

export function forgetRef(): void {
  ref = undefined;
}
