# HTTP API

The contract between `backend/` (Spring Boot) and `frontend/` (React). Types are
written as TypeScript; the Java DTOs in `backend/.../web/dto` mirror them field for
field. All paths are under `/api`, all bodies are JSON, all timestamps are ISO 8601
strings in UTC (`2026-09-28T14:00:00Z`), and money is a plain number in dollars.

## Conventions

- **Auth.** Every endpoint needs a signed-in session except those marked *public*.
  The session is an HttpOnly cookie. An unauthenticated call gets `401`.
- **CSRF.** Every non-GET request must send the `X-XSRF-TOKEN` header with the
  value of the `XSRF-TOKEN` cookie. `GET /api/auth/csrf` (public) makes sure the
  cookie is set; call it once on boot and again after sign-in or sign-out.
- **Errors.** Any 4xx or 5xx carries `ApiError`. Validation failures are `400` with
  `fieldErrors`.
- **Language.** `message` and the `fieldErrors` texts, and the reset response's
  `message`, follow the request's `Accept-Language`: English (the default),
  Romanian, Russian, French, Italian, Spanish, Portuguese or German. Any other
  language, or no header, gets English. Every other text the API returns
  (meta labels, `roundLabel`, group labels) stays English; the client
  translates by the stable ids next to it.

```ts
interface ApiError { message: string; fieldErrors?: Record<string, string>; planRequired?: true }
```

- **Plans.** An account on the free plan may only use the competitions its
  plan lists (`User.plan.competitions`). Any request naming another one, or a
  fixture or live game in one, gets `403` with `planRequired: true`; unknown
  codes are still a plain `400`. The plan limits where bets go only: form and
  pattern triggers keep reading every competition a team plays in.

- **Identifiers.** Competitions are referenced by `code` (`EPL`, `UCL`), clubs by
  `code` (a slug such as `man-city`), seasons by label (`2023/24`). These are
  stable across datasets, which is why saved strategies keep working when the
  synthetic data is replaced by real data with the same codes.

## Shared types

```ts
type CompetitionKind = 'LEAGUE' | 'EUROPE';
type Stage = 'LEAGUE' | 'GROUP' | 'R16' | 'QF' | 'SF' | 'FINAL';
type MarketId = '1' | 'X' | '2' | '1X' | '12' | 'X2' | 'O' | 'U';
type Result = 'W' | 'D' | 'L';

interface Competition {
  code: string; name: string; kind: CompetitionKind;
  countryCode: string;   // 'ENG'; 'EUR' for European competitions
  shortName: string;     // 'EPL', 'UCL'
  seasons: string[];     // seasons it has games in, oldest first
}
interface TeamRef { code: string; name: string; countryCode: string }

/* What to bet on. `competitions` limits where bets go and nothing else:
   form and pattern triggers read every competition a team plays in.
   `meeting` is the side followed when two chosen teams play each other:
   one game takes one bet, so the other side's patterns are not bet on,
   though the game still counts in that team's runs. Absent means 'home'. */
type Meeting = 'home' | 'away';
interface Scope { competitions: string[]; season: string; teams: string[]; meeting?: Meeting }

interface FixtureCard {
  id: number; competition: string; stage: Stage;
  round: number;               // matchweek, or European matchday index
  roundLabel: string;          // 'Matchweek 12', 'Group C, matchday 3', 'Round of 16, first leg', 'Final'
  groupLabel: string | null; leg: 1 | 2 | null; neutral: boolean;
  kickoff: string; home: TeamRef; away: TeamRef;
}

interface Pattern {
  id: string; on: boolean;
  n: number;                   // 0 to 8; 0 bets every game, whatever came before
  trigger: string;             // Trigger.id; ignored when n is 0
  venue: 'any' | 'home' | 'away';
  bet: string;                 // BetType.id
  stake: number;
  exclude: string[];           // opponent team codes never bet against; their games still count
                               // towards runs. Optional on input, defaults to [].
}

interface Summary {
  n: number; won: number; staked: number; returned: number; profit: number;
  roi: number; hit: number; avgOdds: number; maxDrawdown: number; worstRun: number;
  t: number;                   // t-statistic of return per bet, the "Skill or luck?" tile
  ruinAt: number;              // 1-based bet index where the balance first reached 0, or -1
  bankroll: number; final: number;
  equity: number[];            // balance at start, then after each bet (n + 1 values)
}
interface Group { key: string; label: string; n: number; won: number; staked: number; pl: number; roi: number }
```

## Catalogue and meta

`GET /api/catalogue` *public*

```ts
interface Catalogue {
  dataset: { code: string; name: string; synthetic: boolean } | null;  // synthetic drives the header badge; null until data is loaded
  competitions: Competition[];      // only those with games; leagues first, then European, in display order
  seasons: string[];                // seasons any competition has games in, oldest first
  liveSeason: { label: string; sourceSeason: string } | null;  // label shown, season whose entrants apply; null until data is loaded
}
```

`GET /api/entrants?season=2023/24` *public*: clubs taking part, per competition.
Leagues keep their listed order; European fields are alphabetical.

```ts
interface Entrants { season: string; competitions: Record<string, TeamRef[]> }
```

`GET /api/meta`: the pattern language and markets, so the UI never hardcodes them.

```ts
interface Meta {
  markets: { id: MarketId; label: string; name: string; key: string | null }[];
  marketGroups: { title: string; ids: MarketId[] }[];
  triggers: { id: string; label: string; one: string; many: string }[];
  bets: { id: string; label: string; short: string; homeMarket: MarketId; awayMarket: MarketId }[];
  venues: { id: 'any' | 'home' | 'away'; label: string }[];
  presets: { name: string; hint: string; pattern: { n: number; trigger: string; venue: string; bet: string } }[];
}
```

## Manual play

`POST /api/scope/fixtures` body `Scope`: every game in the chosen competitions
involving a chosen team, in date order, without results.

```ts
interface ScopeFixtures { teams: string[] /* codes actually in scope */; fixtures: FixtureCard[] }
```

`GET /api/fixtures/{id}/preview`: what a punter can know before kick-off.

```ts
interface FormGame {
  fixtureId: number; kickoff: string; competition: string;
  stage: Stage; round: number; roundLabel: string; groupLabel: string | null; leg: 1 | 2 | null;   // as in FixtureCard
  home: boolean; neutral: boolean; opponent: string;
  goalsFor: number; goalsAgainst: number; result: Result;
}
interface SidePreview {
  team: TeamRef;
  played: number;              // games in this fixture's competition this season
  ppg: number;                 // points per game in this competition this season
  position: number | null;     // league or group table position; null in a knockout
  form: FormGame[];            // last five in any competition, most recent first
}
interface FixturePreview {
  fixture: FixtureCard; home: SidePreview; away: SidePreview;
  firstLeg: { home: string; away: string; homeGoals: number; awayGoals: number } | null;
  markets: { id: MarketId; price: number }[];
}
```

`POST /api/fixtures/{id}/reveal` body `{ market: MarketId | null; stake: number | null }`
(both null to skip): the result, and the settled bet if one was placed.

```ts
interface Reveal {
  homeGoals: number; awayGoals: number; winningMarkets: MarketId[];
  bet: { market: MarketId; odds: number; stake: number; won: boolean; pl: number } | null;
  tie: { winner: string; loser: string; winnerGoals: number; loserGoals: number;
         via: 'AGGREGATE' | 'PENALTIES' | 'RESULT'; final: boolean } | null;  // second legs and finals only
}
```

`POST /api/summary` body `{ bankroll: number; bets: { stake: number; odds: number; won: boolean; pl: number }[] }`
returns `Summary`. Manual play uses it for the end-of-season screen so the
statistics come from the same code as the backtest.

## Auto patterns

`POST /api/backtest/preview` body `{ scope: Scope; patterns: Pattern[] }`:
cheap counts for the setup screen. Each pattern is counted as if switched on.

```ts
interface BacktestPreview { gamesInScope: number; teams: string[]; fires: number[] }
```

`POST /api/backtest` body `{ scope: Scope; patterns: Pattern[]; bankroll: number }`

```ts
interface Bet {
  fixture: FixtureCard; homeGoals: number; awayGoals: number;
  team: TeamRef; home: boolean;
  pattern: number;             // index into the request's patterns
  market: MarketId; odds: number; stake: number; won: boolean; pl: number;
  balance: number;             // balance after this bet
}
interface BacktestResult {
  teams: string[]; summary: Summary; bets: Bet[];
  byPattern: Group[];          // key is the pattern index
  byTeam: Group[];             // sorted by pl, best first
  byCompetition: Group[];      // sorted by pl, best first
}
```

Each ledger row's form tooltip reads the sides' last five from
`GET /api/fixtures/{id}/preview` (manual play), fetched when it is first opened.

`GET /api/strategies`, `POST /api/strategies`, `DELETE /api/strategies/{id}`.
Posting runs the backtest and records its headline numbers.

```ts
interface StrategyInput { name: string; scope: Scope; patterns: Pattern[]; bankroll: number }
interface SavedStrategy extends StrategyInput {
  id: number; profit: number; roi: number; bets: number; createdAt: string;
  locked: boolean;             // the plan no longer covers one of its competitions; kept, but cannot be run
}
```

**Sharing.** `POST /api/strategies/{id}/share` returns the strategy's link
token, minting it on the first call and returning the same one after that;
only the owner can call it (`404` otherwise). The client builds the link as
`/s/{token}`. `GET /api/strategies/shared/{token}` returns the definition to
any signed-in account, with nothing about the owner. It does not check the
caller's plan: running the strategy goes through `/api/backtest`, which does.
Deleting the strategy ends the link; a token that matches nothing is `404`.

```ts
interface Share { token: string }          // 22 URL-safe characters
interface SharedStrategy { name: string; scope: Scope; patterns: Pattern[]; bankroll: number }
```

## Live alerts

The live season is either real upcoming fixtures or, for a synthetic dataset, the
latest synthetic season shifted forward in whole weeks. For a synthetic dataset
the client drives a demo clock and passes it as `clock`; otherwise the server
ignores `clock` and uses its own time.

`GET /api/live/season`

```ts
interface LiveSeason {
  label: string; firstKickoff: string; lastKickoff: string;
  synthetic: boolean; demoClock: boolean; serverNow: string;
}
```

`GET /api/live/strategies`, `POST /api/live/strategies`,
`PATCH /api/live/strategies/{id}`, `DELETE /api/live/strategies/{id}`

```ts
interface LiveStrategy {
  id: number; savedStrategyId: number | null; name: string;
  competitions: string[]; teams: string[]; meeting: Meeting; patterns: Pattern[];
  active: boolean; since: string;   // only games kicking off after this are signalled
  locked: boolean;                  // as for saved strategies: raises no signals until the plan covers it again
}
interface LiveStrategyInput {
  savedStrategyId?: number | null; name: string;
  competitions: string[]; teams: string[]; meeting?: Meeting; patterns: Pattern[];
  clock?: string;                   // becomes `since`; demo clock only
}
interface LiveStrategyPatch { name?: string; competitions?: string[]; teams?: string[]; meeting?: Meeting; active?: boolean }
```

`GET /api/live/board?clock=...&lead=10800000` (`lead` in milliseconds): every
signal of the user's live strategies up to the clock, the radar and the user's
marks. Locked strategies are left out of the signals, the radar and
`next-alert`. Patching a locked strategy's name or `active` is allowed;
patching its competitions to ones the plan lacks is `403`.

```ts
type SignalState = 'upcoming' | 'due' | 'inplay' | 'settled';
interface LiveGame {
  id: string; competition: string;
  stage: Stage; round: number; roundLabel: string; groupLabel: string | null; leg: 1 | 2 | null;   // as in FixtureCard
  kickoff: string; finish: string; neutral: boolean; home: TeamRef; away: TeamRef;
  homeGoals: number | null; awayGoals: number | null;   // only once finished at the clock
}
interface Signal {
  id: string;                  // stable: strategyId|gameId|teamCode|patternId
  strategyId: number; patternIndex: number; pattern: Pattern;
  team: TeamRef; home: boolean; game: LiveGame;
  market: MarketId; odds: number; stake: number;
  notifyAt: string; state: SignalState;
  won: boolean | null; pl: number | null;   // settled only
}
interface RadarRow {
  team: TeamRef;
  next: LiveGame | null;       // next game in the strategy's competitions
  waits: LiveGame | null;      // an earlier game elsewhere that must finish first
  fires: number[];             // pattern indexes that fire for `next`
  closest: { pattern: number; need: number } | null;
  otherSide: boolean;          // `next` is against another followed club, followed from that club's side
}
interface LiveBoard {
  clock: string; seasonWeek: number;
  signals: Signal[];           // kick-off order
  radar: Record<string, RadarRow[]>;          // by strategy id
  marks: Record<string, 'PLACED' | 'DISMISSED'>;
}
```

`GET /api/live/games/{id}/form?clock=...`: each side's last five results before
the game, in any competition, most recent first, counting only games finished at
the clock. Before the live season has five, earlier seasons fill the gap, dated on
the same calendar (shifted by the same whole weeks for a synthetic dataset). `404`
for an unknown game id.

```ts
interface LiveForm { home: FormGame[]; away: FormGame[] }   // FormGame as in manual play
```

`PUT /api/live/marks/{signalId}` body `{ mark: 'PLACED' | 'DISMISSED' }`,
`DELETE /api/live/marks/{signalId}`. The signal id is URL-encoded.

`POST /api/live/next-alert` body `{ clock: string; lead: number }` returns
`{ clock: string | null }`: the time the next fresh alert window opens within four
weeks, or null.

## Accounts

`GET /api/auth/csrf` *public*, returns `204`.

`GET /api/auth/me` *public*: `{ user: User | null; demoEnabled: boolean }`

```ts
interface User {
  id: number; name: string; email: string;
  favCompetition: string | null; favTeam: string | null; demo: boolean;
  plan: Plan;
}
type PlanId = 'FREE' | 'MONTHLY' | 'YEARLY';
interface Plan {
  id: PlanId;
  status: string | null;       // the payment provider's status ('active', 'cancelled', 'past_due'...); null on FREE
  renewsAt: string | null;     // next charge
  endsAt: string | null;       // set once cancelled: access lasts until then
  competitions: string[] | null;   // codes the plan covers; null for every competition
}
```

`POST /api/auth/login` *public* body `{ email; password; remember: boolean }` returns
`User`. A wrong email and a wrong password give the same `401` message. Five
failures lock that email (whether or not an account exists) and give `429` with
`retryAfterSeconds` in the body alongside `message`.

`POST /api/auth/register` *public* body
`{ name; email; password; adult: boolean; terms: boolean; favCompetition?: string; favTeam?: string; ref?: string }`
returns `201 User` and signs in. Password: 12 to 128 characters, not on the common
list. `ref` is the channel tag the visitor's link carried as `?ref=` (letters,
digits, `_`, `.` and `-`, up to 40, lower-cased); it is kept for the admin
pages' sign-up counts and never shown to the user. A tag that is not a plain
slug is dropped, never refused.

`POST /api/auth/reset` *public* body `{ email }` returns `202 { message }`, identical
whether or not the email exists, and in the same time: any lookup and the email
happen after the response. An account with a password gets a plain-text email
in the request's language with a link to `/reset?token=...`. The link works
once, for an hour; a newer request voids it; one email per address per five
minutes. The demo account never gets one.

`POST /api/auth/reset/confirm` *public* body `{ token, password }` returns
`204`. The password follows the registration rules (`fieldErrors.password`
otherwise). A wrong, used or expired token is `400` with one generic `message`.
Success also clears the address's sign-in lockout and ends the account's other
sessions.

`POST /api/auth/demo` *public*: signs in to the shared demo account. `404` unless
the server runs with `boh.demo.enabled=true`.

`POST /api/auth/logout` returns `204`.

## Plans and billing

Three plans: `FREE` covers the competitions in `boh.billing.free-competitions`
(every competition by default, the Premier League once payments go live);
`MONTHLY` and `YEARLY` cover every competition. Payment runs on the provider's hosted pages, so no card detail
reaches this API. A plan changes only when the provider tells the server, by
a signed webhook or by the server asking it (`sync`).

`GET /api/billing/plans`

```ts
interface Plans {
  available: boolean;          // false when the server takes no payments: hide the upgrade buttons
  currency: string;            // 'USD'
  freeCompetitions: string[] | null;   // null: the free plan covers every competition, so there is nothing to buy
  plans: { id: 'MONTHLY' | 'YEARLY'; price: number; interval: 'month' | 'year' }[];
}
```

`POST /api/billing/checkout` body `{ plan: 'MONTHLY' | 'YEARLY' }` returns
`{ url: string }`, the provider's checkout page, which returns the buyer to
`/plans?checkout=done`. `409` if the account already has a paid plan (change it
in the portal), `403` for the demo account, `503` when `available` is false.

`POST /api/billing/portal` returns `{ url: string }`, the provider's page for
managing the subscription. The link is short-lived, so ask for it on each
click. `404` if the account has never subscribed.

`POST /api/billing/sync` returns `Plan` after asking the provider for the
latest state of the account's subscriptions. Call it on return from checkout
or the portal; the webhook may land a few seconds after the buyer does.

`POST /api/billing/webhook` *public, no CSRF*: for the payment provider only.
The body must carry a valid `X-Signature`; anything else gets `401` and changes
nothing.
