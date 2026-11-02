# PastPitch

A football betting simulator over historical seasons, at
[pastpitch.com](https://pastpitch.com). It began as "Bet on History", which
is why code, packages and settings still say `betonhistory` and `boh`.

You can call games yourself (manual play), let team-relative patterns place the
bets (auto patterns), or take a pattern strategy live and get alerts when it
fires (live alerts). Stats and pattern triggers count every competition a club
plays in, domestic and European.

- **Backend:** Java 21, Spring Boot 4.1, Spring Security, Spring Session JDBC,
  Liquibase, PostgreSQL, Maven.
- **Frontend:** React 19, TypeScript, Vite, TanStack Query and React Router.
  There is no component library: the mockup's stylesheet is reused as is, which
  keeps its look.
- **Two deployables:** the web app (`backend/`), which serves the API and,
  packaged inside its jar, the React app; and the admin app (`admin/`), which
  owns every write to the football data and has its own pages for admins. The web app can be scaled out. The
  admin app runs as a single instance, so a scheduled import never runs twice.
  Both share the schema and season-file code in `common/`.

The original interaction mockup is kept, working, under `mockup/`. It is the design
reference, and its generator is the source of the synthetic dataset.

## Running it

You need Java 21 and Docker. Node is not needed: the build downloads its own.

```
cp .env.example .env            # then set your own BOH_DB_PASSWORD in .env
docker compose up -d --wait     # PostgreSQL on localhost:5432
./mvnw -DskipTests package      # builds the React app and both Spring Boot jars
set -a; . ./.env; set +a
java -jar backend/target/boh-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=local
open http://localhost:8080
```

The `local` profile turns on the passwordless demo account and allows the session
cookie over plain http. The first start runs the Liquibase migrations, which
create the schema only. The app starts with no football data until a dataset is
loaded (see "Loading real data" below).

If port 5432 is already taken, set `BOH_DB_PORT` in `.env` and point the app at it
with `BOH_DB_URL=jdbc:postgresql://localhost:<port>/boh`.

### Working on the frontend

Run the API as above (or `./mvnw -pl backend -DskipFrontend spring-boot:run
-Dspring-boot.run.profiles=local`), then start the Vite dev server, which proxies
`/api` to port 8080:

```
cd frontend
PATH=$PWD/.node/node:$PATH npm run dev     # http://localhost:5173
```

`frontend/.node` is created by any Maven build of the frontend module.
If you use nvm instead, `nvm use` in `frontend` picks the same Node version from
`.nvmrc`. Older Node versions fail at start-up with a regular expression error.

### The admin app

The admin app imports the current season daily and has pages to see what is
loaded, run the feed, upload season files, clear synthetic data and read the
history of every run. Start it alongside the web app, in another terminal with
the same `.env`, and run one instance only:

```
java -jar admin/target/boh-admin-0.1.0-SNAPSHOT.jar --spring.profiles.active=local
open http://localhost:8081
```

Its `local` profile turns the daily import on and allows the session cookie over
plain http. To sign in, an account needs the admin flag. Register the account in
the web app, then give it the flag from the command line:

```
tools/admin-role.sh grant you@example.com
tools/admin-role.sh revoke you@example.com   # takes effect on its next request
```

No page can set the flag, so signing in never lets anyone widen their own
access. The passwordless demo account can never hold it.

## Tests

```
./mvnw verify                          # everything: frontend, engine, integration
./mvnw -pl frontend verify             # typecheck, build and vitest only
./mvnw -pl backend -DskipFrontend test # engine tests only, no Docker needed
./mvnw -pl admin -am verify            # the admin app: season files, feed, purge
./mvnw verify -DskipITs                # skip the PostgreSQL integration tests
```

- **Engine tests** (`backend/src/test/.../engine`) run the Java engine on the
  synthetic CSV fixtures in `src/test/resources/seed`. `ReferenceParityTest`
  compares its form, streaks, table positions and backtests with numbers the
  mockup's JavaScript engine computed on the same data.
- **Integration tests** (`*IT`) start PostgreSQL in Docker through Testcontainers
  and exercise the real applications. The web app's suites load made-up seasons
  through the season loader (`SeasonFiles`) and cover the migrations, picking
  up new data, sign-in and its protections, CSRF, per-user isolation and the
  live board. The admin app's cover loading, the daily import and clearing
  synthetic data.
- **Mockup tests** still run, with plain Node: `cd mockup && node tests/data.js`.

## The data, and replacing it with real data

Everything shown is read from PostgreSQL. The schema keeps two kinds of table apart:

- **Reference data:** `dataset`, `competition`, `season`, `team`,
  `competition_entry`, `fixture` and `fixture_odds`. Every row belongs to a
  dataset, and every foreign key cascades down from `dataset`.
- **User data:** `app_user`, `strategy`, `live_strategy`, `live_mark` and the
  session tables. None of it references a dataset.

Only raw facts are stored: who played whom, when, the score and the prices. Form,
tables, streaks and every other pre-match feature are computed by the application.
Real data therefore needs no extra columns.

### Synthetic data

No Liquibase changeset loads football data, so a fresh database holds none
until season files are loaded. The synthetic dataset from the mockup survives
only as engine test fixtures in `backend/src/test/resources/seed`, which are
read in memory and never written to a database. They are generated: regenerate
them with `node tools/export-mock-data.js` rather than editing them.

### Clearing synthetic data

A database from an older build may still hold a synthetic dataset. Any one of
these clears it:

- **From the admin pages:** "Clear synthetic data" shows whenever there is
  some. Tick the box to confirm.
- **At start-up:** start the admin app with `BOH_PURGE_SYNTHETIC=true` (or
  `--boh.data.purge-synthetic=true`). This deletes every synthetic dataset in
  one transaction and logs how many fixtures went.
- **In SQL:** run `DELETE FROM dataset WHERE synthetic;` by hand, then restart
  the web app, since a hand-written delete does not move the data version (see
  "How the web app sees new data").

Either way, the cascades remove the dataset's competitions, seasons, clubs,
entries, fixtures and prices. Accounts and saved strategies stay.

### Loading real data

Season files load from the admin pages ("Load season files"), or with one
command (or the `load-data` Claude Code skill), which runs the admin app once
and exits. It works while the admin app is running, and the run shows in its
job history:

```bash
tools/load-data.sh ~/Downloads/EnglandPL-2020-2021.csv [more files...]
```

- **Files:** each file is one league season, named `<League>-<yyyy>-<yyyy>.csv`,
  in the football-data.co.uk column layout. Columns are read by name, so older
  and newer layouts both work.
- **Leagues:** the prefix must be listed in
  `common/src/main/resources/data-load/leagues.csv`, which maps it to the
  competition code, name and country. A new league is a new line there.
- **Where it goes:** everything loads into one real dataset, `history`. Club
  codes come from club names (`Nott'm Forest` becomes `nott-m-forest`), and
  matchweeks are worked out from each club's game count.
- **Checks:** a file with any bad row is rejected whole, with line numbers, and
  nothing from it is written. Two clubs may meet more than once a season
  (play-offs, the Scottish split); each meeting is its own game, and only the
  same pairing on the same day is rejected.
- **Reloading:** loading a league season again replaces it in place. Games keep
  their ids, scores and prices are updated, and games missing from the file are
  removed.
- **Prices:** each game can have prices from `avg`, `max`, `b365` and
  `pinnacle`, and from the closing-price version of each (`avg-closing` and so
  on). The app reads the source named in `BOH_ODDS_SOURCE`, `avg` by default.

A running web app picks the new data up by itself (see below). It serves the
newest non-synthetic dataset, or the one named in `BOH_ACTIVE_DATASET`.

Other sources can fill the reference tables directly. A few rules for them:

- **Data version:** bump `data_version` in the same transaction (see
  `DataVersion.bump`), or the web app keeps serving what it already holds.
- **Codes:** strategies name competitions and clubs by `code`, not by id. Reusing
  the synthetic codes (`EPL`, `UCL`, `man-city` and so on) keeps existing saved
  strategies meaningful.
- **Entries:** `competition_entry` says who plays in what each season, so
  promotion and relegation are just different rows.
- **Knockouts:** leave `home_goals` and `away_goals` null until a game is played.
  On a knockout second leg or a final, set `first_leg_fixture_id`,
  `tie_winner_team_id` and `decided_by`. Penalties cannot be read off a
  90-minute score.
- **Prices:** `fixture_odds` holds one row per fixture per price source. The app
  reads the source named in `BOH_ODDS_SOURCE`.

Once the data is real, live alerts watch the latest stored season as it happens.
The demo clock switches off and the server's own clock is used.

### How the web app sees new data

Each web instance holds the active dataset in memory. Every write the admin app
makes (a season file, a feed run, a purge) also bumps a counter in the
one-row `data_version` table, in the same transaction. Each web instance reads
that counter every `BOH_DATA_CHECK_INTERVAL` (a minute by default), and when it
has moved on, builds a fresh copy of the dataset and swaps it in. Requests are
served from the old copy until then, so nobody waits on the reload.

### Daily import of the current season

With `BOH_FEED_ENABLED=true` (the default in the admin app's `local` profile),
the admin app imports the current season once a day, at 07:00 UK time by
default, and once in the background at start-up. Prices move from day to day, so upcoming games
are rewritten on every run until they are played. A new season starts in July.

The data comes from the feed provider named in `BOH_FEED_PROVIDER`. Today that
is `football-data`, the free football-data.co.uk service: for each league in
the registry (or those in `BOH_FEED_LEAGUES`), the season file
`mmz4281/<yyyy>/<division>.csv` gives the games played so far, and that
league's rows in `fixtures.csv` give the next few days' games with today's
prices. Whichever provider is used, the rules below hold.

- **Never loses results:** if a game that has a stored result is missing from
  the download, or comes back without one, that league is left unchanged for the
  day and the log says why. If `fixtures.csv` cannot be fetched, nothing changes.
- **Games awaiting results:** a game that kicked off but has no result yet stays
  for up to 14 days, so live alerts for its clubs wait for it. After that it is
  treated as postponed and removed until it is listed again.
- **Other changes:** a future game that drops off the fixtures list is removed,
  as it has most likely been moved. Running web instances pick the changes up
  without a restart.

football-data.co.uk publishes results a few times a week, so the newest results
can lag the calendar by some days. Each run logs one `FEED` line per league.

### Adding a feed provider

The import is split so that a new service, such as a licensed data feed,
touches only its own package and configuration. The shared part (the schedule,
which leagues and season to ask for, club-name mapping, the checks and the
rules above) stays as it is.

1. **Write the provider.** Add a package under `com.betonhistory.admin.feed`
   in the admin app, next to `footballdata`, with a Spring `@Component` that implements `FeedProvider`:
   - `id()` is the name `BOH_FEED_PROVIDER` selects, for example `acme`.
   - `open(seasonStart)` starts one run. Fetch anything all leagues share here.
     If it throws, nothing is imported that day.
   - `Run.league(league)` returns that league's games for the season, played
     and upcoming, built with `MatchFile.game(...)` and `MatchFile.of(...)`.
     Throwing skips only that league.
2. **Fetch over HTTPS** with `FeedHttp`, which caps the size, refuses redirects
   to plain HTTP and never logs headers. Pass an API key as a header.
3. **Settings** go under `boh.feed.<id>` in the admin app's `application.yml`
   with their own
   `@ConfigurationProperties` record, as `FootballDataProperties` does. Read
   secrets such as an API key from the environment, for example
   `api-key: ${BOH_FEED_ACME_API_KEY:}`, and never commit them.
4. **Map names** in `admin/src/main/resources/data-load/feeds/<id>/`:
   - `clubs.csv` is read automatically. Each line holds the provider's name for
     a club, then the name already stored, for example
     `Manchester City,Man City`. That keeps each club's code, so its history,
     form and saved strategies carry over. Without it, a renamed club arrives as
     a new club.
   - Other lookups, such as the provider's league ids by league code, can be
     kept the same way and read with `FeedMapping.load(id(), "leagues")`.
5. **Prices** are keyed by a source id of your choosing (lower case letters,
   digits and hyphens). Point `BOH_ODDS_SOURCE` at it to price from it.
6. **Test** the provider with its fetching replaced, as `FootballDataFeedTest`
   does, and add a run to `FeedIT`. Tests never fetch from the network.

Then set `BOH_FEED_PROVIDER=<id>`. The provider is checked again on every run:
any bad game rejects that league for the day, and a league's stored results are
never removed. Switching mid-season is safe, because games are matched on the
two clubs, so they keep their ids.

## Configuration

Both apps read the database settings:

| Variable | Default | Meaning |
| --- | --- | --- |
| `BOH_DB_URL` | `jdbc:postgresql://localhost:5432/boh` | Database URL |
| `BOH_DB_PORT` | `5432` | Host port for the compose database, also used by `tools/load-data.sh` |
| `BOH_DB_USER` | `boh` | Database user |
| `BOH_DB_PASSWORD` | none, required | Database password. Never commit it. |
| `BOH_LIQUIBASE_CONTEXTS` | `main` | Liquibase contexts to run. Keep it explicit |

Both apply the Liquibase changelog at start-up. Liquibase's lock table keeps
concurrent starts from running a changeset twice.

The web app:

| Variable | Default | Meaning |
| --- | --- | --- |
| `BOH_ACTIVE_DATASET` | blank | Dataset code to serve. Blank means newest real, else synthetic |
| `BOH_ODDS_SOURCE` | `avg` | Which `fixture_odds.source` to price from |
| `BOH_DATA_CHECK_INTERVAL` | `PT1M` | How often to look for new data, as an ISO-8601 duration |
| `BOH_DEMO_ENABLED` | `false` | Offer the passwordless shared demo account |
| `BOH_COOKIE_SECURE` | `true` | Session cookie only over HTTPS |
| `BOH_BILLING_PROVIDER` | `none` | `lemonsqueezy` to take payments. `none` keeps every account on the free plan |
| `BOH_BILLING_FREE_COMPETITIONS` | `*` | Competition codes the free plan covers, comma separated, or `*` for every competition |
| `BOH_BILLING_RETURN_URL` | blank (`http://localhost:8080/plans?checkout=done` in `local`) | Where checkout returns the buyer. Required with a provider; https only, except `http://localhost` |
| `BOH_BILLING_ACCEPT_TEST_MODE` | `false` (`true` in `local`) | Whether test-mode purchases unlock a plan. Never `true` in production |
| `BOH_LEMONSQUEEZY_API_KEY` | blank | Lemon Squeezy API key. Never commit it |
| `BOH_LEMONSQUEEZY_WEBHOOK_SECRET` | blank | The signing secret set on the store's webhook. Never commit it |
| `BOH_LEMONSQUEEZY_STORE_ID` | blank | The store's numeric id |
| `BOH_LEMONSQUEEZY_VARIANT_MONTHLY` | blank | The variant sold as the monthly plan |
| `BOH_LEMONSQUEEZY_VARIANT_YEARLY` | blank | The variant sold as the yearly plan |
| `BOH_APP_URL` | `https://pastpitch.com` (`http://localhost:8080` in `local`) | Where the site is reached. Links in email start with it |
| `BOH_MAIL_PROVIDER` | `none` (`log` in `local`) | `ses` sends email (password resets, sign-up notices) through Amazon SES, `log` writes it to the log, `none` sends nothing |
| `BOH_MAIL_FROM` | blank | The sender, as `PastPitch <no-reply@pastpitch.com>`. Required with `ses`, and SES must have verified the domain |
| `BOH_MAIL_NOTIFY` | blank | An address that gets a short email for every new account. Blank sends none |

With `BOH_BILLING_PROVIDER=lemonsqueezy` the web app refuses to start until
every `BOH_LEMONSQUEEZY_*` setting and the return URL are set. The prices the
plans page shows are `boh.billing.prices` in `application.yml` (10 and 70 US
dollars); checkout charges what the variants say, so keep the two equal.

The admin app:

| Variable | Default | Meaning |
| --- | --- | --- |
| `BOH_ADMIN_ADDRESS` | `127.0.0.1` | Address the pages listen on. Widen it only behind a VPN or an internal network |
| `BOH_ADMIN_PORT` | `8081` | Port the pages listen on |
| `BOH_ADMIN_ZONE` | `Europe/London` | Time zone the pages show times in |
| `BOH_COOKIE_SECURE` | `true` | Session cookie only over HTTPS |
| `BOH_PURGE_SYNTHETIC` | `false` | Delete synthetic datasets at start-up |
| `BOH_FEED_ENABLED` | `false` (`true` in `local`) | Import the current season daily and at start-up |
| `BOH_FEED_CRON` | `0 0 7 * * *` | When the daily import runs, as a Spring cron expression in UK time |
| `BOH_FEED_PROVIDER` | `football-data` | Which feed provider the daily import uses |
| `BOH_FEED_LEAGUES` | blank | League prefixes to import, comma separated. Blank means every registered league |

## Findings

`/findings` publishes common betting ideas run through the simulator over
every league and season loaded, one page per question, with the numbers as
the engine produced them. The questions and their prose live in
`frontend/src/findings/findings.json`; the numbers in `results.json` beside it
come from `node tools/export-findings.mjs`, which signs in to the local app as
the demo account, runs each question through `POST /api/backtest` season by
season, checks its own arithmetic against the API's summary, and writes the
file. The pages are prerendered at build time, one HTML file each, so search
engines read the words without running the app. Rerun the exporter after
loading a season, and commit the result.

## Plans and payments

There are three plans. Free covers the competitions in
`BOH_BILLING_FREE_COMPETITIONS`, which is `*` (every competition) until payments
go live and becomes `EPL` then. Monthly and yearly cover every competition.
Every plan has all three modes. While the free plan covers everything, the
plans page shows it alone and the account menu offers no upgrade.
The plan limits only where bets go: form and pattern triggers still read every
competition a team plays in. Strategies outside a plan, for example after a
downgrade, are kept and marked locked, and their live alerts pause.

Payments run through [Lemon Squeezy](https://www.lemonsqueezy.com/) as
merchant of record, behind the provider-neutral `BillingProvider` interface
in `com.betonhistory.billing`. To set it up:

1. In Lemon Squeezy, create one subscription product with two variants:
   monthly at 10 US dollars and yearly at 70.
2. Add a webhook pointing at `https://<your host>/api/billing/webhook` with a
   signing secret, sending at least the `subscription_*` events.
3. Set the `BOH_BILLING_*` and `BOH_LEMONSQUEEZY_*` variables above and
   restart the web app.

Try it in test mode first: keep `BOH_BILLING_ACCEPT_TEST_MODE=true` outside
production, and expose a local app to the webhook through a tunnel
(`cloudflared tunnel --url http://localhost:8080` gives a temporary public
URL for the webhook). Checkout and the webhooks work before Lemon Squeezy
activates the store; the customer portal (Manage billing, and changing plan)
only works after activation.

How it works:

- **Access** is worked out from the stored subscriptions on every request
  (`Entitlements`), so every instance agrees as soon as a webhook lands. Paid
  while `active`, `on_trial` or `past_due` (during the provider's card
  retries), and while `cancelled` until the paid period ends.
- **Checkout and the portal** are the provider's hosted pages. No card detail
  reaches this app, and the strict CSP needs no change.
- **Return from checkout** lands on `/plans?checkout=done`, which asks the
  provider for the latest state, in case the webhook was lost.

A second provider is one more `BillingProvider` implementation, chosen by
`BOH_BILLING_PROVIDER`.

### Open items before taking payments

Noted on 11/10/2026, when plans were added. Remove each one once it is done.

- **Provider approval.** Lemon Squeezy's prohibited-products list names
  "gambling" as a regulated product, and also excludes anything its payment
  partners restrict. This is a simulator with no real money at stake, but get
  Lemon Squeezy's written confirmation that it accepts the product before
  switching `BOH_BILLING_PROVIDER` on in production.
- **Provider future.** Stripe owns Lemon Squeezy, and reports in 2026 say it
  is being folded into Stripe Managed Payments. No official timeline was found.
  If it changes, write another `BillingProvider`; nothing else needs to move.
- **Vendor review and privacy notice.** Lemon Squeezy becomes a processor of
  customer emails (checkout is pre-filled with the account's email) and
  payment data. Take it through the ISMS / Security team's supplier review,
  and name it in the privacy notice.
- **Prices in two places.** The plans page shows `boh.billing.prices`, while
  checkout charges the variants' prices in Lemon Squeezy. Keep them equal, or
  read the price from the variant instead.
- **Tax wording.** Lemon Squeezy adds tax as merchant of record, and the plans
  page says tax may be added at checkout. Confirm that wording suits the
  markets you sell in.
- **Checkout rate limit.** Each press of Choose creates a checkout through the
  Lemon Squeezy API, with no limit per account. Add one if it is abused.
- **Reconciliation.** Webhooks are retried only three times, and a return to
  the plans page catches up on a lost one. If lost webhooks turn out to matter
  in practice, add a daily sync job to the admin app, not the web app, so it
  runs once.
- **End-to-end check in test mode.** Run one monthly purchase, a cancellation
  and an expiry against a real Lemon Squeezy test store before going live. The
  automated tests answer the provider's API in memory and never reach the
  network.

## Accounts and security

Sign-in uses real server-side accounts. Protections are governed by these choices,
each covered by the integration tests:

- **Passwords:** stored only as salted PBKDF2-SHA256 hashes at 310,000
  iterations, with an algorithm prefix so the scheme can change later.
  Passwords must be 12 to 128 characters and not on the common-password list.
- **Sign-in messages:** one message for a wrong password and for an unknown
  email, with comparable timing. Five failures lock that email for 15 minutes,
  whether or not an account exists.
- **Password reset:** the request answers the same way and in the same time
  for any address, with the lookup and the email done after the response. The
  link's token is random; only its SHA-256 is stored, so the table opens
  nothing. A link works once, for an hour, a newer link voids the older, and
  one email goes out per address per five minutes. A reset clears the
  address's lockout and ends the account's other sessions. With
  `BOH_MAIL_PROVIDER=none` nothing is sent and the form behaves as before.
- **Sessions:** kept server-side in PostgreSQL behind an HttpOnly, SameSite=Lax
  cookie, with a fresh session id on every sign-in. They last 8 hours, or 14
  days with "keep me signed in".
- **CSRF:** a double-submit cookie on every state-changing request.
- **Headers:** a strict Content-Security-Policy with no inline scripts, and
  frame denial.
- **Per-user data:** every strategy query is scoped to the signed-in user.
- **Input:** the API validates and bounds every request itself.
- **Plans:** checked by the server on every request that names a competition,
  fixture or live game. The UI only shows the locks.
- **Payment webhooks:** the HMAC-SHA256 signature is checked in constant time
  on the raw body before anything in it is read. Unsigned requests change
  nothing and are not recorded. The account is taken only from the user id our
  own server put in the checkout, never from an email, and a stored
  subscription never moves to another account. Late or repeated deliveries
  never overwrite newer state. Test-mode events are ignored in production.
  `billing_event` keeps an audit trail without payloads or emails.
- **Payment redirects:** checkout returns to the configured
  `BOH_BILLING_RETURN_URL`, never to an address taken from the request, and
  only https links from the provider are handed to the browser.

The admin pages have the same sign-in protections and share the lockout, with
these differences, each covered by `AdminPagesIT`:

- **Who:** only accounts with the admin flag. An account without it fails with
  the same message as a wrong password, and counts towards the lockout.
- **Revoking:** the flag is checked on every request, not only at sign-in.
- **Accounts page:** lists every account with its registration time, last
  sign-in (recorded by the web app on every sign-in) and current plan. It
  changes nothing; the admin flag still comes only from the command line.
- **Where:** the pages listen on localhost unless `BOH_ADMIN_ADDRESS` says
  otherwise. Keep them off the public internet.
- **Sessions:** held in the admin app's memory behind its own HttpOnly,
  SameSite=Strict cookie (`BOH_ADMIN_SESSION`), ending after 30 idle minutes or
  a restart.
- **CSRF and headers:** a session-held token in every form, and a CSP that
  allows no scripts at all.
- **Uploads:** at most 20 files of 20 MB each. A file's name only picks the
  league and season; it is never used as a path.

Before any public deployment, the following are still needed:

- HTTPS in front of the app.
- `BOH_MAIL_PROVIDER=ses` with a verified sender domain, so reset email goes
  out. Until then reset requests are accepted and nothing is sent.
- Rate limiting at the edge.
- A breached-password check in place of the short common-password list.
- `BOH_DEMO_ENABLED` left off.
- A decision on whether registration should stop confirming that an email
  already has an account. It does today, as the mockup did, which lets someone
  test whether an address is registered.

## Layout

```
backend/              the web app: API, engine, data access, security (scaled out)
  src/main/java/com/betonhistory/
    engine/           the simulator engine in plain Java: markets, features, patterns, backtest, live
    data/             holds the active dataset in memory and reloads it when the data version moves
    account/          accounts, password policy, sign-in throttling
    strategy/         saved and live strategies
    web/              REST controllers and wire types
    config/           security, properties, clock
  src/test/resources/seed/           synthetic CSV fixtures for the engine tests
admin/                the admin app: every write to the football data, and its pages (one instance)
  src/main/java/com/betonhistory/admin/
    web/              the pages, their sign-in and security
    jobs/             runs writes one at a time and records each in admin_job
    load/             loads season files from uploads or the command line (tools/load-data.sh)
    feed/             the daily import, with one package per feed provider
    purge/            clears synthetic data
    role/             gives or takes the admin flag (tools/admin-role.sh)
  src/main/resources/templates/         the pages (Thymeleaf, no scripts)
  src/main/resources/data-load/feeds/   each feed provider's name mappings
common/               a plain library both apps share
  src/main/java/com/betonhistory/data/load/   reads season files and writes them to the database
  src/main/java/com/betonhistory/auth/        password hashing and the sign-in lockout, for both sign-ins
  src/main/resources/db/changelog/            Liquibase changelogs (schema only)
  src/main/resources/data-load/               the league registry
frontend/             React app, packaged into the backend jar
  public/             robots.txt, sitemap.xml, the favicon and the 404 page
docs/api.md           the HTTP contract between the two
mockup/               the original vanilla-JS mockup and its tests
tools/export-mock-data.js   regenerates the engine test fixtures from the mockup's generator
tools/load-data.sh          loads season files into the database through the admin app
tools/admin-role.sh         gives or takes the admin flag
.claude/skills/load-data/   the Claude Code skill that drives it
docker-compose.yml    local PostgreSQL
usecases.txt          the original use cases
```

## Search engines

The front page and the two legal pages are public, and the front page is
the one meant for search results. Signed out, `/` shows the pitch, the
sign-in card and, below them, the `LandingAbout` section (what the product
is, the three modes, the honesty features and a few questions) rather than
redirecting to `/login`. The rest follows from that:

- **Prerendering.** `npm run build` renders the signed-out front page to
  static HTML and writes it into `dist/index.html` (`frontend/src/prerender`,
  an SSR bundle built into `dist-ssr/`, which is not packaged). Crawlers
  that run no JavaScript, and link previews, read the pitch and the about
  section from the HTML; the app then renders over it from the same state,
  so nothing jumps. Anything the front page renders must therefore work
  without a browser: no `window` or `document` during render, only in
  effects. `prerender.test.tsx` and `ApiIT` check the output.
- `frontend/index.html` carries the title, description, canonical URL
  (`https://pastpitch.com/`), Open Graph tags and a `WebApplication` JSON-LD
  block. Every page sets its own title through `useDocumentTitle`, so a tab
  reads "Plans | PastPitch" or "Live alerts | PastPitch". `lib/seo.ts` moves
  the canonical link to `/terms` and `/privacy` on those pages and marks the
  members' pages (the modes, plans, shared strategies) `noindex`.
- `frontend/public/robots.txt` and `sitemap.xml` name the production domain.
  Change them with the domain, and with `lib/seo.ts`.
- Every page has an address. The three modes are `/` (manual play, and the
  front page when signed out), `/auto` and `/live`, with `/manual` as an
  alias; a shared strategy opens at `/s/{token}`. `lib/routes.ts` maps
  addresses to tabs, and `SpaController` serves the app only for the routes
  in `App.tsx`. Any other page path is a real 404 with `public/404.html`, so
  search engines never index copies of the app. A new route goes in
  `App.tsx`, `SpaController`, `lib/routes.ts` if members only (which marks it
  `noindex` and lets sign-in return to it) and `robots.txt`.
- **Caching.** `index.html` is sent with `Cache-Control: no-cache`, since it
  names the bundle by content hash; the hashed files under `/assets/` are
  sent as immutable for a year (`WebConfig`).

- **Link previews.** `frontend/public/og.png` is the Open Graph and Twitter
  card image (1200 by 630). It is drawn by `tools/OgImage.java`, so the
  wording and colours stay in one place: run `java tools/OgImage.java` after
  changing it and commit the PNG.
- **Where sign-ups come from.** A shared link can carry a channel tag,
  `pastpitch.com/?ref=hn`. The front page keeps it in memory, sends it with
  the registration, and the admin pages' Accounts page counts sign-ups per
  tag over the last 7 and 30 days. Use one tag per place a link is posted.
  No tracker is involved, and the privacy page says the tag is stored.

Not done yet: one URL per language with `hreflang` links (the catalogues
exist, but every language shares `/`).

## Known simplifications

- One price per market per fixture, with no line movement or closing price.
  Double chance is priced by combining the two 1X2 prices.
- The synthetic European format is simplified: groups of four, no qualifying
  rounds, no away goals rule and no extra time. A level tie goes to penalties.
- Streaks and triggers count games earlier in the same season only. The on-screen
  form guide reaches back into the previous season.
- The whole active dataset is held in memory. That is fine at this scale; much
  larger real data would want loading per season.
