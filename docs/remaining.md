# Remaining work

What is still open after the deployment on 17/10/2026, in rough priority.
Remove an item when it is done.

## Before taking payments (plan Phase 8)

Everything is free for now: `BOH_BILLING_FREE_COMPETITIONS` defaults to `*`,
so the free plan covers every competition and the plans page sells nothing.
Lemon Squeezy declined the store on 20/10/2026, so the provider is still open
(Paddle or a local bank are the candidates).

- A merchant of record that accepts the business, and the open items listed in
  the README under "Open items before taking payments".
- Set `BOH_BILLING_FREE_COMPETITIONS=EPL` in Parameter Store when the paid
  plans go on sale, so the free plan narrows at the same deploy.
- Create the monthly (USD 10) and yearly (USD 70) variants, matching
  `boh.billing.prices`.
- Create the webhook to `https://pastpitch.com/api/billing/webhook` with a
  signing secret.
- Set `BOH_BILLING_PROVIDER=lemonsqueezy` and the `BOH_LEMONSQUEEZY_*`
  parameters, leave `BOH_BILLING_ACCEPT_TEST_MODE` unset, redeploy.
- One real purchase, confirm the plan unlocks and the portal works, refund it.

## Findings pages

Seven questions are published at /findings, English prose with localised
chrome. Still to do:

- Rerun `node tools/export-findings.mjs` after each season load so the
  numbers stay current, and commit `results.json`.
- More questions, one at a time, each answering something people actually
  search for. The exporter and the page need no code for a new entry.
- Translate the prose once there is a reader in another language; the
  pages note that they are in English.
- A way to open a finding's rule in the simulator prefilled, instead of
  naming the preset.

## Legal pages

The Terms of Service and Privacy Policy at /terms and /privacy are first
drafts written in plain language, in eight languages. Before relying on them:

- Have them reviewed by someone qualified in the law that applies to you.
- Add the operator's identity and address. Several jurisdictions require it
  on the site (an "Impressum" in Germany), and the privacy policy must name
  the controller.
- Decide the governing law and venue; the drafts are silent on both.
- Check the refund wording against Lemon Squeezy's terms and the consumer law
  of the markets you sell in, including cooling-off rights for digital
  services.
- Confirm the data retention statements still match the code if any of the
  periods change (logs 30 days, reset links 1 hour, sessions 8 hours or 14
  days).
- Data processing agreements with the processors named (AWS, Cloudflare,
  Lemon Squeezy) are standard click-through terms; keep copies.
- Translations were written with the English text; have a native speaker read
  each before launch in that market.

## Operations

- External uptime check on `https://pastpitch.com/actuator/health`
  (UptimeRobot or similar, free). Needs an account on the service.
- Repeat the restore drill with a snapshot taken after 17/10/2026; the
  first drill's snapshot predated the app database.
- Confirm the `boh-alerts` email subscription if AWS sent a confirmation.
- Switch Web Analytics off for pastpitch.com in the Cloudflare dashboard; its
  beacon is blocked by the CSP and only logs console errors.
- Narrow the Cloudflare API token to the pastpitch.com zone only.
- After a month of real usage, consider one-year no-upfront reservations for
  the instance and the database (roughly a third off each).
- Decide on HSTS preload once a few weeks of HTTPS-only service have passed.
- The Session Manager plugin on the laptop is a user-level install in
  `~/.local/bin`; replace with the Homebrew cask if preferred.

## Product and security, from the README

- A breached-password check in place of the short common-password list.
- Registration confirms whether an email already has an account; decide
  whether to keep that.
- The admin cookie is marked Secure and the pages are opened on plain
  http://localhost through the port forward; Chrome and Firefox accept that.
  If a browser refuses, set `BOH_COOKIE_SECURE=false` on the admin container
  only.
- Zero-downtime deploys: a deploy restarts the single web container (20 to
  40 seconds down).
