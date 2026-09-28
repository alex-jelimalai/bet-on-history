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

The `local` profile loads the synthetic dataset, turns on the passwordless demo
account and allows the session cookie over plain http. The first start runs the
Liquibase migrations and seeds about 17,000 fixtures, which takes a few seconds.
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

## Tests

```
./mvnw verify                          # everything: frontend, engine, integration
./mvnw -pl frontend verify             # typecheck, build and vitest only
./mvnw -pl backend -DskipFrontend test # engine tests only, no Docker needed
./mvnw verify -DskipITs                # skip the PostgreSQL integration tests
```

- **Engine tests** (`backend/src/test/.../engine`) run the Java engine on the seed
  CSVs directly. `ReferenceParityTest` compares its form, streaks, table positions
  and backtests with numbers the mockup's JavaScript engine computed on the same
  data.
- **Integration tests** (`*IT`) start PostgreSQL in Docker through Testcontainers
  and exercise the real application. They cover the migrations, the seed load,
  sign-in and its protections, CSRF, per-user isolation, the live board and
  clearing the synthetic data.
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

### The synthetic dataset

The synthetic dataset loads through Liquibase changesets marked with the `mock`
context (`db/changelog/100-synthetic-dataset.xml`), under the dataset code
`synthetic`. The application always passes its contexts explicitly (`main` by
default, `main,mock` under the `local` profile), so a deployment without `mock`
never loads it.

The seed files in `backend/src/main/resources/db/mock/` are generated. Regenerate
them with `node tools/export-mock-data.js` rather than editing them.

### Clearing the synthetic data

Any one of these works:

- **At start-up:** start the app with `BOH_PURGE_SYNTHETIC=true` (or
  `--boh.data.purge-synthetic=true`). This deletes every synthetic dataset in
  one transaction and logs how many fixtures went.
- **In SQL:** run `DELETE FROM dataset WHERE synthetic;` by hand.

Either way, the cascades remove the dataset's competitions, seasons, clubs,
entries, fixtures and prices. Accounts and saved strategies stay. Liquibase keeps
its record that the seed ran, so it does not come back on the next start.

### Loading real data

1. Insert a `dataset` row with `synthetic = false`.
2. Fill the reference tables under that dataset id.
3. Restart the app. It serves the newest non-synthetic dataset automatically, or
   the one named in `BOH_ACTIVE_DATASET`.

A few rules for the reference tables:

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

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `BOH_DB_URL` | `jdbc:postgresql://localhost:5432/boh` | Database URL |
| `BOH_DB_USER` | `boh` | Database user |
| `BOH_DB_PASSWORD` | none, required | Database password. Never commit it. |
| `BOH_LIQUIBASE_CONTEXTS` | `main` | `main,mock` also loads the synthetic dataset |
| `BOH_ACTIVE_DATASET` | blank | Dataset code to serve. Blank means newest real, else synthetic |
| `BOH_ODDS_SOURCE` | `synthetic` | Which `fixture_odds.source` to price from |
| `BOH_PURGE_SYNTHETIC` | `false` | Delete synthetic datasets at start-up |
| `BOH_DEMO_ENABLED` | `false` | Offer the passwordless shared demo account |
| `BOH_COOKIE_SECURE` | `true` | Session cookie only over HTTPS |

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
    account/          accounts, password policy, sign-in throttling
    strategy/         saved and live strategies
    web/              REST controllers and wire types
    config/           security, properties, clock
  src/main/resources/db/changelog/   Liquibase changelogs
  src/main/resources/db/mock/        generated synthetic seed files
frontend/             React app, packaged into the backend jar
docs/api.md           the HTTP contract between the two
mockup/               the original vanilla-JS mockup and its tests
tools/export-mock-data.js   regenerates the seed files from the mockup's generator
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
