# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A soccer betting simulator over historical seasons: call games yourself (manual
play), let team-relative patterns place the bets (auto patterns), or take a pattern
strategy live and get alerts when it fires (live alerts). `usecases.txt` holds the
original use cases.

- **Backend:** `backend/`, Spring Boot 4.1 on Java 21 with Maven, Liquibase and
  PostgreSQL. Data access is `JdbcClient`, not JPA.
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
./mvnw -pl frontend verify                # typecheck, vite build, vitest
cd frontend && PATH=$PWD/.node/node:$PATH npx vitest run src/lib   # some frontend tests
docker compose up -d --wait               # local PostgreSQL (needs .env from .env.example)
java -jar backend/target/boh-backend-*.jar --spring.profiles.active=local
node tools/export-mock-data.js            # regenerate the engine test CSVs and the parity reference
tools/load-data.sh <League>-<yyyy>-<yyyy>.csv ...   # load season files (skill: load-data)
cd mockup && node tests/data.js           # mockup checks (also tests/simulator.js, tests/auth.js)
```

The machine's own Node may be too old. Use the one Maven installs into
`frontend/.node/node`, as above. `-DskipFrontend` builds the backend without the
React jar, and `-DskipITs` skips the Testcontainers suites.

## Architecture

**Engine** (`com.betonhistory.engine`) is plain Java with no Spring. It holds:

- `FixtureBook`: every fixture of the active dataset, indexed, with the
  pre-match features computed.
- `Backtester`, `Summary` and `Grouping`.
- `LiveSeason` and `LiveEngine`.

It is a port of `mockup/js/sim-engine.js` plus the feature code from
`mockup/js/data.js`, and `ReferenceParityTest` pins it to the mockup's numbers.

**Data** (`com.betonhistory.data`):

- `CatalogueService` loads the active dataset into one immutable `Catalogue`
  snapshot. Call `refresh()` after the data changes.
- `DatasetPurger` clears synthetic data.
- `data.load`: `MatchFile` reads one season file (plain Java), `SeasonLoader`
  writes it into the real dataset `history`, and `League` is the registry in
  `data-load/leagues.csv`. A league's `code` is what strategies store, so it
  never changes once data is loaded.
- `data.feed` is the daily import of the current season, run by
  `FeedSchedule` when `boh.feed.enabled`. `SeasonFeed` is provider-neutral: it
  asks the `FeedProvider` named in `boh.feed.provider` for each league, maps
  club names through `data-load/feeds/<id>/clubs.csv`, and writes through
  `SeasonLoader.refresh`, which never drops a stored result and keeps games
  awaiting results for 14 days. Providers only fetch and translate, each in
  its own package (`footballdata/` today), building games with
  `MatchFile.of`, which applies the same checks as a file. README, "Adding a
  feed provider", has the steps. Tests replace the fetching and never use the
  network.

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
data arrives through `tools/load-data.sh`. Don't add changesets that insert
reference data. The integration suites load made-up seasons through the loader
(`it/SeasonFiles`), never real files. The synthetic CSVs in
`backend/src/test/resources/seed` are in-memory engine test fixtures only. They
come from `tools/export-mock-data.js`: change the generator in
`mockup/js/data.js`, rerun the exporter, and never hand-edit the CSVs. Changing
the generator also changes `mock-reference.json`, which the parity test reads.

**No lookahead.** A fixture's features count only games that kicked off strictly
before it, so games sharing a kick-off time never see each other. A live signal
exists only once all of that team's earlier games have finished, in every
competition. A backtest trigger reads the team's games in any competition, but
bets go only on the scope's competitions. All of this is tested. Keep it.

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
- **Redirects:** the sign-in redirect allow-list (`SAFE_NEXT`) names only `/`.
- **Secrets:** no hardcoded secrets. The database password comes from the
  environment, and `.env` is git-ignored.
- **Demo account:** it is passwordless and only exists when `boh.demo.enabled`
  is true, as it is in the `local` profile.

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
