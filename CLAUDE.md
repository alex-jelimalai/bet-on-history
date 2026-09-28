# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An interaction mockup for a soccer betting simulator over historical seasons:
call games yourself (manual play), let team-relative patterns place the bets
(auto patterns), or take a pattern strategy live and get alerts when it fires
(live alerts). The purpose is to settle the interaction design before any real
data pipeline exists, so favour clarity of the flow over analytical sophistication.
`usecases.txt` holds the original use cases it was built from.

Vanilla HTML, CSS and JavaScript on purpose. No build step, no framework, no
dependencies, no package.json. Do not introduce any of those without being asked.

## Commands

```
open simulator.html      # run it; plain <script> tags, so file:// works
                         # (index.html only forwards to simulator.html, for hosting)
open login.html          # sign in / create account; the simulator redirects here
node tests/data.js       # fixture generator, no-lookahead features, pricing distortions
node tests/simulator.js  # simulator engine: settlement, patterns, live season, page ids
node tests/auth.js       # mock sign-in: hashing, lockout, sessions, redirect allow-list
```

All three test files are plain Node with no dependencies and exit non-zero on failure.
Run all three after touching anything in `js/`.

There is no test runner and therefore no single-test flag. To run one check in
isolation, comment out the others or add a temporary early `process.exit`. To probe
the engine interactively, load `js/data.js` and `js/sim-engine.js` into a `vm`
context the way `tests/simulator.js` does.

The tests cannot see layout, colour or overflow, so anything visual still needs a
browser.

## Architecture

Scripts attach namespaces to a shared `window.BOH` global. Each is a self-invoking
function taking `BOH`. There is no module system.

```
js/data.js        BOH.data     synthetic fixtures, European competitions, the price model
js/sim-engine.js  BOH.sim      headless: markets including double chance,
                               team-relative patterns, the backtest loop, the live season
js/sim-app.js     BOH.simApp   all simulator UI
js/auth.js        BOH.auth     mock accounts, sessions, the page guard
js/login-app.js                sign-in page UI
```

`simulator.html` loads `js/auth.js` (with `data-guard`) in its head, then
`js/data.js`, `js/sim-engine.js`, `js/sim-app.js` at the end of the body.
`tests/simulator.js` asserts that script order, so keep it. The page is styled by
`css/simulator.css`, a blue theme.

Patterns are relative to the team, so "the team to win" settles as 1 at home and
2 away.

A scope's `leagues` are competition ids, domestic (`D.LEAGUES`) or European
(`D.EUROPE`, currently `UCL` and `UEL`). They limit where bets go and nothing
else: a team's history, form guide and pattern triggers always read every game
it played in any competition. Use `E.inScope` / `E.scopeTeams` to decide whether
a team plays in a scope (European entrants change every season), not
`TEAM_LEAGUE`, which only knows a club's domestic league. A neutral-venue final
is only picked by a pattern whose venue is "home or away".

The live mode borrows the last synthetic season and shifts it forward in whole
weeks so that today falls a few matchweeks in; nothing there is a real fixture.
A live signal is only produced once all of that team's earlier games have
finished, in every competition, which is the live form of the no-lookahead rule
and is tested. The radar reports `waits` when a game outside the strategy's
competitions has to finish first.

### Sign-in

`login.html` (sign in, create account, reset) runs on `js/auth.js` and
`js/login-app.js`, styled by `css/simulator.css` plus `css/login.css`. The
`data-guard` on `simulator.html` sends a signed-out visitor to
`login.html?next=simulator.html` before anything renders.

This is a mockup, not security: accounts and sessions live in browser storage.
Keep the habits it models anyway: store only salted PBKDF2 hashes, never a
password; keep sign-in and reset messages identical whether or not an email
exists; keep the lockout, session expiry and the `SAFE_NEXT` redirect allow-list
(which names only `simulator.html`); and never hardcode a password (the demo
account deliberately has none). `tests/auth.js` covers each.

## Conventions

Visual and charting decisions follow the `dataviz` skill. The brand blues in
`css/simulator.css` come from its sequential ramp; if you change a series or
status colour, re-validate in both light and dark. Standing rules:

- Profit and loss polarity uses the fixed status pair and is never signalled by
  colour alone. The sign always rides in the label as well.
- Never a dual-axis chart.
- Dark mode has its own steps and is not an automatic flip.

Code style: ES5-flavoured (`var`, `function`) in `js/`, since these files run
unbundled straight off disk. The test files are the exception and use modern syntax,
as they only ever run in Node. Two-space indent throughout. Comments explain a
constraint or a piece of domain reasoning, not what the next line does.

Copy style, meaning anything a user reads (UI strings, README, this file):
Australian English, DD/MM/YYYY dates, and no em or en dashes, so ranges read as
"1.00 to 1.50" rather than with a dash. Code comments are not held to the dash rule
and do use them. Keep the synthetic-data badge visible in the header, and keep prose
about betting measured.

## Two things to preserve

**The synthetic-data framing.** Every fixture, scoreline and price is generated from
a fixed seed. Club names are real only so the screens read naturally. Never describe
any figure in this app as a real result or a real price, and keep the header badge in
place on both `simulator.html` and `login.html`.

**The honesty features.** A simulator that only shows a rising line teaches people
to fool themselves. The "Skill or luck?" t-statistic tile, the no-lookahead rule in
both the backtest loop and the live season, and the notices that the live season is
synthetic are deliberate. Do not quietly remove them.

## Where the numbers come from

`js/data.js` gives each club a latent strength, draws scorelines from a Poisson model
with a home advantage, then prices the model's own probabilities with a bookmaker
margin. Three distortions are deliberate so patterns have something real to find:
a power transform shading longer prices worse than short ones, a shade that
tightens as a season progresses, and a straight thumb on the overs and
both-to-score sides of the goals markets. `tests/data.js` asserts all three remain
findable, so changing the pricing constants will fail those checks until you update
them on purpose.

Pre-match features (form, table position, rest days, each side's last ten results
and the first meeting this season) are computed only from earlier fixtures in the
same season. Preserve that: it is what stops a pattern reading the result it is
betting on, and it is tested. Form, rest days, the last-ten list and the first
meeting count every competition; games played, points per game and table
position belong to the fixture's own competition (null in a knockout tie).
`f.pre.homeLast` / `awayLast` run oldest first and are empty on matchweek 1, so
every streak is 0 there.

European entrants come from the previous season's final tables, so seasons are
built in order. Domestic rounds are spread over the same weeks whatever the
league's size, always on a Saturday or Sunday; European games are midweek.
The pricing distortions apply to European games too. The early-versus-late
check reads domestic fixtures only, since a European matchday is not a season
stage.
