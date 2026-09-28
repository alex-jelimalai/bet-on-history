# Bet on History

An interaction mockup for a soccer betting simulator over historical seasons. You
can call each game yourself, let simple patterns place the bets, or take a
pattern live and get told when it fires.

The point of this build is the interaction, not the analytics. It exists so the
flow can be judged before any real data pipeline is written.

## Running it

There is no build step and no dependencies. Open the simulator in a browser:

```
open simulator.html
```

Plain `<script>` tags, so opening the file directly off disk works. No server needed.
A signed-out visitor is sent to `login.html` first.

## The data is synthetic

Every fixture, scoreline and price in this mockup is generated from a fixed seed.
Nothing here is a real match or a real price. Club names are real only so the
screens are readable. The numbers are identical on every reload, which makes the
screens stable to design against.

The generator deliberately builds three distortions into its market, so that
patterns have something genuine to find:

1. Longer prices are shaded worse than short ones, the classic favourite/longshot
   skew.
2. The market is modelled as sharper late in a season than early, so the same
   pattern does better early than late. The effect is real but small.
3. The goals markets carry a thumb on the overs and both-to-score sides, which
   leaves unders and no-both-to-score as the value sides.

Rolling form, table position and rest days are computed only from earlier fixtures
in the same season, so no pattern can read the result it is betting on.

Scope: six European leagues, five seasons, 10,290 fixtures. Club lists are held
constant across seasons, with no promotion or relegation.

## The three modes

- **Manual play.** Pick leagues, a season and one or more teams, then call each
  of their games in date order: 1, X, 2, 1X, 12, X2, over or under 2.5, or skip.
  Both sides' last five results are shown, the stake can change on every game,
  and a season summary shows where you ended.
- **Auto patterns.** Build rules as sentences, such as "after 2 wins in a row,
  bet $10 on the team to win", run them over a season and read back the balance
  curve, per-pattern and per-team breakdowns, and every bet.
- **Live alerts.** Take a pattern strategy live, optionally following different
  leagues or teams, and get an alert before any game where a pattern fires. The
  current season shown there is synthetic and a demo clock moves time forward.

Results carry a "Skill or luck?" tile with the t-statistic of the return per bet.
Below about 2 the result cannot be told apart from chance at that sample size, and
the tile says so. That tile should survive into any real version.

## Signing in

The simulator opens behind a sign-in page, `login.html`, with three views: sign
in, create account and a password reset request. Registration asks for a name,
email and password (at least 12 characters, not a common one), confirms the
person is 18 or older and understands the data is synthetic, and optionally takes
a favourite league and club so the simulator opens on that club. "Explore with
the demo account" signs straight in without a password.

This is mock authentication for judging the flow. Accounts are kept in the
browser's own storage, so anyone with access to that browser can read them.
Passwords are stored only as salted PBKDF2 hashes, failed sign-ins lock an email
out for 30 seconds after five tries, and sessions expire after eight hours (or
14 days with "keep me signed in"). A real version needs server-side accounts,
HTTPS, secure session cookies and a working reset email. Please do not reuse a
real password in the demo.

## Layout

```
index.html         forwards the site root to simulator.html
simulator.html     the simulator page: manual play, auto patterns, live alerts
css/simulator.css  its blue theme, light and dark
js/data.js         the synthetic fixture generator and its price model
js/sim-engine.js   simulator markets, patterns, backtest loop and live season
js/sim-app.js      simulator state, rendering and event wiring
login.html         sign in, create account and reset request
css/login.css      the sign-in page layout, on top of css/simulator.css
js/auth.js         mock accounts, password hashing, sessions and the page guard
js/login-app.js    sign-in page rendering and form handling
tests/data.js      checks over the fixture generator, pre-match features and pricing
tests/simulator.js checks over the simulator engine and page wiring
tests/auth.js      checks over the mock sign-in and its page wiring
usecases.txt       the original use cases the simulator was built from
```

## Tests

```
node tests/data.js      # fixtures, no-lookahead features, the three distortions
node tests/simulator.js # simulator engine, no-lookahead in patterns and live mode
node tests/auth.js      # mock sign-in: hashing, lockout, sessions, safe redirects
```

All three are plain Node, no dependencies, and exit non-zero on failure. They
cannot see layout, so a browser pass is still needed for anything visual.

## Known simplifications

- One price per market per fixture. No line movement, no closing price, no
  commission, and no bet sizing limits. Double chance is priced by combining the
  two 1X2 prices, since the dataset carries no such market.
- Streaks and form count league games earlier in the same season only, so every
  team reads as having no form on matchweek 1.
- No promotion or relegation, and no cup or European fixtures competing for rest days.
