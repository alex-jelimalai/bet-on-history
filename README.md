# Bet on History

A soccer betting simulator over historical seasons. You can call games yourself
(manual play), let team-relative patterns place the bets (auto patterns), or take a
pattern strategy live and get alerts when it fires (live alerts). Stats and
pattern triggers count every competition a club plays in, domestic and European.

- **Backend:** Java 21, Spring Boot 4.1, Spring Security, Spring Session JDBC,
  Liquibase, PostgreSQL, Maven.
- **Frontend:** React 19, TypeScript, Vite, TanStack Query and React Router.
  There is no component library: the mockup's stylesheet is reused as is, which
  keeps its look.
- **One deployable:** the Maven build packages the React app inside the Spring
  Boot jar.

The original interaction mockup is kept, working, under `mockup/`. It is the design
reference, and its generator is the source of the synthetic dataset.

## Running it

You need Java 21 and Docker. Node is not needed: the build downloads its own.

```
cp .env.example .env            # then set your own BOH_DB_PASSWORD in .env
docker compose up -d --wait     # PostgreSQL on localhost:5432
./mvnw -DskipTests package      # builds the React app and the Spring Boot jar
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

## Tests

```
./mvnw verify                          # everything: frontend, engine, integration
./mvnw -pl frontend verify             # typecheck, build and vitest only
./mvnw -pl backend -DskipFrontend test # engine tests only, no Docker needed
./mvnw verify -DskipITs                # skip the PostgreSQL integration tests
```

- **Engine tests** (`backend/src/test/.../engine`) run the Java engine on the
  synthetic CSV fixtures in `src/test/resources/seed`. `ReferenceParityTest`
  compares its form, streaks, table positions and backtests with numbers the
  mockup's JavaScript engine computed on the same data.
- **Integration tests** (`*IT`) start PostgreSQL in Docker through Testcontainers
  and exercise the real application. They load made-up seasons through the
  season loader (`SeasonFiles`), and cover the migrations, loading, sign-in and
  its protections, CSRF, per-user isolation, the live board and clearing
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

- **At start-up:** start the app with `BOH_PURGE_SYNTHETIC=true` (or
  `--boh.data.purge-synthetic=true`). This deletes every synthetic dataset in
  one transaction and logs how many fixtures went.
- **In SQL:** run `DELETE FROM dataset WHERE synthetic;` by hand.

Either way, the cascades remove the dataset's competitions, seasons, clubs,
entries, fixtures and prices. Accounts and saved strategies stay.

### Loading real data

Season files load with one command (or the `load-data` Claude Code skill):

```bash
tools/load-data.sh ~/Downloads/EnglandPL-2020-2021.csv [more files...]
```

- **Files:** each file is one league season, named `<League>-<yyyy>-<yyyy>.csv`,
  in the football-data.co.uk column layout. Columns are read by name, so older
  and newer layouts both work.
- **Leagues:** the prefix must be listed in
  `backend/src/main/resources/data-load/leagues.csv`, which maps it to the
  competition code, name and country. A new league is a new line there.
- **Where it goes:** everything loads into one real dataset, `history`. Club
  codes come from club names (`Nott'm Forest` becomes `nott-m-forest`), and
  matchweeks are worked out from each club's game count.
- **Checks:** a file with any bad row is rejected whole, with line numbers, and
  nothing from it is written.
- **Reloading:** loading a league season again replaces it in place. Games keep
  their ids, scores and prices are updated, and games missing from the file are
  removed.
- **Prices:** each game can have prices from `avg`, `max`, `b365` and
  `pinnacle`, and from the closing-price version of each (`avg-closing` and so
  on). The app reads the source named in `BOH_ODDS_SOURCE`, `avg` by default.

Restart a running app afterwards. It serves the newest non-synthetic dataset, or
the one named in `BOH_ACTIVE_DATASET`.

Other sources can fill the reference tables directly. A few rules for them:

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

### Daily import of the current season

With `BOH_FEED_ENABLED=true` (the default in the `local` profile), the app
imports the current season once a day, at 07:00 UK time by default, and once
in the background at start-up. Prices move from day to day, so upcoming games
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
  as it has most likely been moved. A running app picks the changes up without a
  restart.

football-data.co.uk publishes results a few times a week, so the newest results
can lag the calendar by some days. Each run logs one `FEED` line per league.

### Adding a feed provider

The import is split so that a new service, such as a licensed data feed,
touches only its own package and configuration. The shared part (the schedule,
which leagues and season to ask for, club-name mapping, the checks and the
rules above) stays as it is.

1. **Write the provider.** Add a package under `data/feed/`, next to
   `footballdata/`, with a Spring `@Component` that implements `FeedProvider`:
   - `id()` is the name `BOH_FEED_PROVIDER` selects, for example `acme`.
   - `open(seasonStart)` starts one run. Fetch anything all leagues share here.
     If it throws, nothing is imported that day.
   - `Run.league(league)` returns that league's games for the season, played
     and upcoming, built with `MatchFile.game(...)` and `MatchFile.of(...)`.
     Throwing skips only that league.
2. **Fetch over HTTPS** with `FeedHttp`, which caps the size, refuses redirects
   to plain HTTP and never logs headers. Pass an API key as a header.
3. **Settings** go under `boh.feed.<id>` in `application.yml` with their own
   `@ConfigurationProperties` record, as `FootballDataProperties` does. Read
   secrets such as an API key from the environment, for example
   `api-key: ${BOH_FEED_ACME_API_KEY:}`, and never commit them.
4. **Map names** in `backend/src/main/resources/data-load/feeds/<id>/`:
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

| Variable | Default | Meaning |
| --- | --- | --- |
| `BOH_DB_URL` | `jdbc:postgresql://localhost:5432/boh` | Database URL |
| `BOH_DB_PORT` | `5432` | Host port for the compose database, also used by `tools/load-data.sh` |
| `BOH_DB_USER` | `boh` | Database user |
| `BOH_DB_PASSWORD` | none, required | Database password. Never commit it. |
| `BOH_LIQUIBASE_CONTEXTS` | `main` | Liquibase contexts to run. Keep it explicit |
| `BOH_ACTIVE_DATASET` | blank | Dataset code to serve. Blank means newest real, else synthetic |
| `BOH_ODDS_SOURCE` | `avg` | Which `fixture_odds.source` to price from |
| `BOH_PURGE_SYNTHETIC` | `false` | Delete synthetic datasets at start-up |
| `BOH_DEMO_ENABLED` | `false` | Offer the passwordless shared demo account |
| `BOH_COOKIE_SECURE` | `true` | Session cookie only over HTTPS |
| `BOH_FEED_ENABLED` | `false` (`true` in `local`) | Import the current season daily and at start-up |
| `BOH_FEED_CRON` | `0 0 7 * * *` | When the daily import runs, as a Spring cron expression in UK time |
| `BOH_FEED_PROVIDER` | `football-data` | Which feed provider the daily import uses |
| `BOH_FEED_LEAGUES` | blank | League prefixes to import, comma separated. Blank means every registered league |

## Accounts and security

Sign-in uses real server-side accounts. Protections are governed by these choices,
each covered by the integration tests:

- **Passwords:** stored only as salted PBKDF2-SHA256 hashes at 310,000
  iterations, with an algorithm prefix so the scheme can change later.
  Passwords must be 12 to 128 characters and not on the common-password list.
- **Sign-in messages:** one message for a wrong password and for an unknown
  email, with comparable timing. Five failures lock that email for 15 minutes,
  whether or not an account exists.
- **Sessions:** kept server-side in PostgreSQL behind an HttpOnly, SameSite=Lax
  cookie, with a fresh session id on every sign-in. They last 8 hours, or 14
  days with "keep me signed in".
- **CSRF:** a double-submit cookie on every state-changing request.
- **Headers:** a strict Content-Security-Policy with no inline scripts, and
  frame denial.
- **Per-user data:** every strategy query is scoped to the signed-in user.
- **Input:** the API validates and bounds every request itself.

Before any public deployment, the following are still needed:

- HTTPS in front of the app.
- A real password-reset email. Reset requests are accepted, but no email is sent
  yet.
- Rate limiting at the edge.
- A breached-password check in place of the short common-password list.
- `BOH_DEMO_ENABLED` left off.
- A decision on whether registration should stop confirming that an email
  already has an account. It does today, as the mockup did, which lets someone
  test whether an address is registered.

## Layout

```
backend/              Spring Boot API: engine, data access, security, Liquibase changelogs
  src/main/java/com/betonhistory/
    engine/           the simulator engine in plain Java: markets, features, patterns, backtest, live
    data/             loads the active dataset into memory, clears synthetic data
    data/load/        reads season files and writes them to the database
    data/feed/        the daily import, with one package per feed provider
    account/          accounts, password policy, sign-in throttling
    strategy/         saved and live strategies
    web/              REST controllers and wire types
    config/           security, properties, clock
  src/main/resources/db/changelog/   Liquibase changelogs (schema only)
  src/main/resources/data-load/      the league registry, and each feed provider's name mappings
  src/test/resources/seed/           synthetic CSV fixtures for the engine tests
frontend/             React app, packaged into the backend jar
docs/api.md           the HTTP contract between the two
mockup/               the original vanilla-JS mockup and its tests
tools/export-mock-data.js   regenerates the engine test fixtures from the mockup's generator
tools/load-data.sh          loads season files into the database
.claude/skills/load-data/   the Claude Code skill that drives it
docker-compose.yml    local PostgreSQL
usecases.txt          the original use cases
```

## Known simplifications

- One price per market per fixture, with no line movement or closing price.
  Double chance is priced by combining the two 1X2 prices.
- The synthetic European format is simplified: groups of four, no qualifying
  rounds, no away goals rule and no extra time. A level tie goes to penalties.
- Streaks and triggers count games earlier in the same season only. The on-screen
  form guide reaches back into the previous season.
- The whole active dataset is held in memory. That is fine at this scale; much
  larger real data would want loading per season.
