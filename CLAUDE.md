# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A soccer betting simulator over historical seasons: call games yourself (manual
play), let team-relative patterns place the bets (auto patterns), or take a pattern
strategy live and get alerts when it fires (live alerts). `usecases.txt` holds the
original use cases.

- **Backend:** `backend/`, the web app: Spring Boot 4.1 on Java 21 with Maven,
  Liquibase and PostgreSQL. Data access is `JdbcClient`, not JPA. It is scaled
  out and never writes football data.
- **Admin:** `admin/`, a second Spring Boot app run as one instance, with
  server-rendered pages (Thymeleaf, port 8081, localhost by default) for
  accounts holding the admin flag. It owns every write to the football data:
  season files, the daily feed and the synthetic purge.
- **Common:** `common/`, a plain library both apps share: the Liquibase
  changelog, the league registry, the season-file code, and the password
  encoder and sign-in lockout (`auth/`). It holds no Spring components, so the
  web app gains no write path by carrying it.
- **Frontend:** `frontend/`, React 19 with TypeScript and Vite, TanStack Query
  and React Router. The Maven build packages it into the backend jar.
- **Contract:** `docs/api.md` is the HTTP contract between the two. Change it
  together with both sides.
- **Mockup:** `mockup/` is the original vanilla-JS interaction mockup. It is the
  design reference and the source of the synthetic dataset, and its own tests
  still run. Don't grow it into a second product.

## Commands

```
./mvnw verify                             # all tests: frontend, engine, integration (Docker needed)
./mvnw -pl backend -DskipFrontend test    # engine tests only, fast, no Docker
./mvnw -pl backend -DskipFrontend test -Dtest=EngineTest   # one class; add #method for one test
./mvnw -pl backend -DskipFrontend verify -Dit.test=ApiIT -Dtest=none -Dsurefire.failIfNoSpecifiedTests=false
./mvnw -pl admin -am verify               # admin app tests (Docker needed)
./mvnw -pl frontend verify                # typecheck, vite build, vitest
cd frontend && PATH=$PWD/.node/node:$PATH npx vitest run src/lib   # some frontend tests
docker compose up -d --wait               # local PostgreSQL (needs .env from .env.example)
java -jar backend/target/boh-backend-*.jar --spring.profiles.active=local
java -jar admin/target/boh-admin-*.jar --spring.profiles.active=local   # daily feed
node tools/export-mock-data.js            # regenerate the engine test CSVs and the parity reference
node tools/export-findings.mjs            # rerun the findings pages' numbers against the local app (skill: none; needs the local profile and real data)
tools/load-data.sh <League>-<yyyy>-<yyyy>.csv ...   # load season files (skill: load-data)
tools/admin-role.sh grant|revoke <email>            # the admin flag for the admin pages
cd mockup && node tests/data.js           # mockup checks (also tests/simulator.js, tests/auth.js)
```

The machine's own Node may be too old. Use the one Maven installs into
`frontend/.node/node`, as above. `-DskipFrontend` builds the backend without the
React jar, and `-DskipITs` skips the Testcontainers suites. Add `clean` after
moving resources between modules: a stale changelog left in `target/classes`
makes Liquibase find two.

## Architecture

**Engine** (`com.betonhistory.engine`) is plain Java with no Spring. It holds:

- `FixtureBook`: every fixture of the active dataset, indexed, with the
  pre-match features computed.
- `Backtester`, `Summary` and `Grouping`.
- `LiveSeason` and `LiveEngine`.

It is a port of `mockup/js/sim-engine.js` plus the feature code from
`mockup/js/data.js`, and `ReferenceParityTest` pins it to the mockup's numbers.

**Data** (web app, `com.betonhistory.data`): `CatalogueService` loads the
active dataset into one immutable `Catalogue` snapshot. Every
`boh.data.check-interval` it compares the `data_version` counter with the one
its snapshot was built from, and if it moved, builds a new snapshot and swaps it
in. This is the only link between the two apps: anything that writes football
data must call `DataVersion.bump` in the same transaction.

**Season files** (common, `com.betonhistory.data.load`): `MatchFile` reads one
season file (plain Java), `SeasonLoader` writes it into the real dataset
`history` and bumps the data version, and `League` is the registry in
`data-load/leagues.csv`. A league's `code` is what strategies store, so it never
changes once data is loaded. `SeasonLoader` is not a component; the admin app
declares it as a bean, and the web app's ITs through `it/TestLoader`.

**Admin** (`com.betonhistory.admin`):

- `jobs`: every write runs through `Jobs`, one at a time, and is recorded in
  `admin_job` whatever started it (schedule, start-up, command line or a
  page). Pages are refused while a job runs; the schedule waits.
- `web`: the pages (`Pages`), sign-in (`AdminSignIn`) and `AdminSecurity`.
  English only: it is an internal tool, unlike the eight-language frontend.
- `load`: `SeasonFileLoads` loads uploads and the files in `boh.load.files`;
  `LoadOnStartup` runs the latter, then exits. `tools/load-data.sh` runs it.
- `purge`: `DatasetPurger` clears synthetic data, from a page or at start-up
  with `boh.data.purge-synthetic`.
- `role`: `RoleCommand` sets the admin flag from `boh.admin.grant` or
  `boh.admin.revoke`, then exits. `tools/admin-role.sh` runs it.
- Command-line runs start with `--spring.main.web-application-type=none`, so
  they can run beside the long-running app. Keep anything that must only
  happen in the long-running app (such as `AbandonedJobs`) behind
  `@ConditionalOnWebApplication`.
- `feed` is the daily import of the current season, run by `FeedSchedule`
  when `boh.feed.enabled`. `SeasonFeed` is provider-neutral: it asks the
  `FeedProvider` named in `boh.feed.provider` for each league, maps club names
  through `data-load/feeds/<id>/clubs.csv`, and writes through
  `SeasonLoader.refresh`, which never drops a stored result and keeps games
  awaiting results for 14 days. Providers only fetch and translate, each in
  its own package (`footballdata/` today), building games with
  `MatchFile.of`, which applies the same checks as a file. README, "Adding a
  feed provider", has the steps. Tests replace the fetching and never use the
  network.

Keep import, scheduling and other administration jobs in the admin app. A job
in the web app would run once per instance.

**Billing** (web app, `com.betonhistory.billing`): paid plans. `Entitlements`
is the one place that decides what an account may use, read from the
`subscription` rows on every request. `BillingService` runs checkout, the
portal, sync and webhooks; `BillingProvider` is provider-neutral, with
Lemon Squeezy in `lemonsqueezy/` and `NoBilling` for `boh.billing.provider=none`.
The free plan covers `boh.billing.free-competitions`: `*` (every competition)
until payments go live, `EPL` after. Plans limit only
the scope's competitions: triggers and form still read every competition.
Every endpoint that takes a competition, fixture or live game checks the plan
through `Validate.scope(c, s, entitlement)` or `Validate.plan`; a new one must
too. Strategies outside the plan are kept and listed `locked`, never deleted.

**Web** (`com.betonhistory.web`) has controllers per mode. `Dto` holds the wire
types, field for field as in `docs/api.md`. `Validate` bounds every input;
never trust the UI to have done it.

**Accounts** are session-cookie auth:

- The session is stored in Postgres through Spring Session JDBC.
- CSRF is the SPA double-submit cookie (`XSRF-TOKEN` / `X-XSRF-TOKEN`).
- `SessionUser` is the principal. Every strategy query is scoped by its id.

**Frontend** (`frontend/src`):

- `api/` is the typed client and queries.
- `auth/` is the sign-in page and the route guard.
- `features/manual|auto|live` are the three modes. `live/useLive.ts` owns the
  demo clock and the notification logic.
- `components/` holds the shared pieces.
- `public/` holds robots.txt, sitemap.xml, the favicon and the 404 page. The
  product is PastPitch at pastpitch.com; internal names keep `betonhistory`
  and `boh`. Every page has an address: the modes are `/`, `/auto` and
  `/live`, a shared strategy is `/s/{token}`, and `lib/routes.ts` maps them.
  A new route goes in `App.tsx`, `lib/routes.ts` and `SpaController`, which
  404s every other page path (README, "Search engines").
- `prerender/` renders the signed-out front page into `dist/index.html` at
  build time, so the front page (`LoginPage`, `Landing.tsx`) must render
  without `window` or `document`; touch them only in effects. It also writes
  each findings page to `dist/findings/<slug>/index.html` with its own head,
  and lists them in the sitemap.
- `findings/` holds the findings pages' content: `findings.json` is the
  questions and their prose (English only, hand-written), `results.json` the
  numbers, written by `tools/export-findings.mjs` from `POST /api/backtest`
  on the running local app and never hand-edited or computed in the browser.
  The pages (`features/findings`) are public, prerendered, and served by
  `SpaController` one file each; an unknown slug is a 404. Add a question to
  `findings.json`, rerun the exporter, commit both.
- The CSS in `src/styles` is the mockup's, reused unchanged. Keep class names
  stable.
- `i18n/` holds the UI text in eight languages (English, the default, plus
  Romanian, Russian, French, Italian, Spanish, Portuguese and German).
  Components read it through `useT()`, plain modules through `msgs()`. Add a
  string to `en.ts` and to every other catalogue: each is typed as `Messages`,
  and `i18n.test.ts` fails on a missing key or an untranslated sentence. The
  API's own labels stay English; `lib/text.ts` translates them by id.

## Data rules

**Reference data belongs to a dataset.** Every reference table cascades from
`dataset`, and `DELETE FROM dataset WHERE synthetic` must stay a complete purge. A
new reference table needs a `dataset_id` foreign key with `ON DELETE CASCADE`. User
data (accounts, strategies) never references a dataset, and strategies name
competitions and clubs by `code`.

**Store facts, compute features.** The database holds fixtures, results and
prices. Form, tables, streaks and rest days are computed in `FixtureBook`, so real
data needs no feature columns. Don't add derived columns to `fixture`.

**No seed data in any database.** Liquibase creates the schema only, and football
data arrives through the admin app. Don't add changesets that insert reference
data. The changelog lives in `common/` and both apps apply it. The integration
suites load made-up seasons through the loader (`it/SeasonFiles` in the web
app, inline files in the admin app), never real files. The synthetic CSVs in
`backend/src/test/resources/seed` are in-memory engine test fixtures only. They
come from `tools/export-mock-data.js`: change the generator in
`mockup/js/data.js`, rerun the exporter, and never hand-edit the CSVs. Changing
the generator also changes `mock-reference.json`, which the parity test reads.

**No lookahead.** A fixture's features count only games that kicked off strictly
before it, so games sharing a kick-off time never see each other. A live signal
exists only once all of that team's earlier games have finished, in every
competition. A backtest trigger reads the team's games in any competition, but
bets go only on the scope's competitions. When two chosen clubs meet, one game
takes one bet: only the side the scope's `meeting` names (home unless set) is
bet on, in backtests and live alike, and the game still counts in both clubs'
runs. All of this is tested. Keep it.

## Two things to preserve

**The synthetic-data framing.** While the active dataset is synthetic, every
fixture, score and price is generated from a fixed seed, and club names are real
only so the screens read naturally. Never describe those figures as real. Keep the
"Synthetic data" header badge showing whenever `catalogue.dataset.synthetic` is
true, on both the sign-in page and the simulator.

**The honesty features.** A simulator that only shows a rising line teaches people
to fool themselves. The following are deliberate. Don't quietly remove them:

- the "Skill or luck?" t-statistic tile
- the thin-sample and bankroll-ran-out notices
- the no-lookahead rule
- the live notices that the season is synthetic

## Security habits

Keep these, and flag any change that weakens one:

- **Password hashing:** PBKDF2 hashes only. BCrypt would silently cut the
  128-character passwords the policy allows, since it stops at 72 bytes.
- **Sign-in failures:** one generic message and comparable timing for unknown
  emails and wrong passwords, and a lockout keyed by email whether or not an
  account exists.
- **Password reset:** an identical response whatever the email.
- **Sessions:** a fresh session id on every sign-in, and HttpOnly cookies.
- **Page headers:** a strict CSP with no inline scripts. The theme loader is
  `frontend/public/theme-init.js` for this reason.
- **Redirects:** the sign-in redirect (`safeNext`) allows only `/` and the
  app's own member pages as `lib/routes.ts` lists them (the modes, plans and
  `/s/{token}`), never a query string or anything off the site.
- **Secrets:** no hardcoded secrets. The database password comes from the
  environment, and `.env` is git-ignored.
- **Admin pages:** the admin flag is set only from the command line, never by
  a page, and is checked on every request. An account without it fails sign-in
  exactly like a wrong password. The pages bind to localhost by default, allow
  no scripts in their CSP, and register `AdminSignIn` once (as the only
  `AuthenticationProvider` bean), so a failure is not counted twice.
- **Demo account:** it is passwordless and only exists when `boh.demo.enabled`
  is true, as it is in the `local` profile. It can never buy a plan.
- **Payment webhooks:** the signature is checked on the raw body before
  anything is read; the account comes from our own checkout custom data,
  never an email; a stored subscription never changes account; older states
  never overwrite newer ones; test-mode events unlock nothing unless
  `boh.billing.accept-test-mode`. `/api/billing/webhook` is the only path
  exempt from CSRF and sessions.
- **Plans:** enforced by the server on every request. Checkout returns to the
  configured return URL only.

## Conventions

Visual and charting decisions follow the `dataviz` skill. The brand blues in the
stylesheet come from its sequential ramp. If you change a series or status colour,
re-validate in both light and dark. Standing rules:

- Profit and loss polarity uses the fixed status pair and is never signalled by
  colour alone. The sign always rides in the label as well.
- Never a dual-axis chart.
- Dark mode has its own steps and is not an automatic flip.

Code style: two-space indent everywhere.

- **Java:** records for values, and constructor injection. Keep engine classes
  free of Spring.
- **TypeScript:** function components and hooks.
- **Comments:** explain a constraint or a piece of domain reasoning, not what
  the next line does.

Copy style covers anything a user reads, including UI strings, API messages and
these docs:

- Australian English and DD/MM/YYYY dates. Translations keep DD/MM/YYYY and
  the dot-decimal numbers and odds, and read as natural copy in their own
  language rather than word for word.
- API error messages are keys into `backend/src/main/resources/i18n`, resolved
  by `Accept-Language`. Add a key to every bundle; `MessagesTest` checks them.
- No em or en dashes, so ranges read as "1.00 to 1.50". A vitest scans the
  frontend for them, in every language.
- Code comments are not held to the dash rule.
- Keep prose about betting measured.
