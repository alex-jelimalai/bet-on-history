---
name: load-data
description: Load one or more season results files (CSV named like EnglandPL-2020-2021.csv, football-data.co.uk layout) into the bet-on-history PostgreSQL database. Use when the user gives a file or folder of season files to load, reload or import, or asks to add a league or season to the data.
argument-hint: <file or folder> [more files...]
---

# Load season data

Loads season files into the real (non-synthetic) dataset `history` through
`tools/load-data.sh`. That script runs the admin app once with the shared
`SeasonLoader`, which reads each file, rejects it whole if any row is wrong,
and writes it in one transaction. Loading a league season again replaces it in place: games keep
their ids, scores and prices are updated, and games missing from the file are
removed.

## 1. Check the files

Work out the file list from the arguments. A folder means every `*.csv` in it
that matches the naming rule.

- **Name:** `<League>-<yyyy>-<yyyy>.csv`, for example `EnglandPL-2020-2021.csv`,
  where the second year follows the first. The prefix is the league and the years
  are the season (2020/21). If a name does not fit, ask the user which league
  and season the file holds and suggest renaming it. Do not guess.
- **Format:** CSV in the football-data.co.uk column layout. The required columns
  are `Div`, `Date`, `HomeTeam`, `AwayTeam`, `FTHG` and `FTAG`. `Time` and the
  price columns are optional. Check with `head -1 <file>`. An `.xlsx` or `.xls`
  file is not supported: ask the user to save it as CSV.
- **League:** the prefix must be listed in
  `common/src/main/resources/data-load/leagues.csv`. Check with
  `grep '^<prefix>,' common/src/main/resources/data-load/leagues.csv`.

## 2. Add a new league, if needed

If the prefix is not in the registry, read the file's `Div` value
(`cut -d, -f1 <file> | sort -u`) and ask the user to confirm a line for it. Offer
a proposed line, for example:

```
SpainLaLiga,SP1,LIGA,La Liga,Spain,ESP,LIGA,2,Europe/London
```

The columns are: prefix, division (the file's `Div`), code, name, country,
country code (3 letters), short name (up to 10 characters), sort order, and the
time zone of the file's kick-off times.

- **Code:** saved strategies store this code. Reuse the one the app already
  shows for that league if there is one (`EPL`, `LIGA`, `SERIEA`, `BUNDES`,
  `LIGUE1`, `ERE`, `POR`, `BEL`, `TUR`, `SCO`). Never change a code once data is
  loaded under it.
- **Zone:** football-data.co.uk kick-off times are assumed to be UK time, so
  default to `Europe/London`. Say this is an assumption and let the user
  correct it.

Append the confirmed line to the registry. No other code change is needed.

## 3. Make sure the database is up

```
docker compose up -d --wait
```

The port comes from `BOH_DB_PORT` in `.env`, and `tools/load-data.sh` uses the
same variable. Never print `.env` values. If you need to check them, list the
keys only (`cut -d= -f1 .env`).

## 4. Load

```
tools/load-data.sh <file> [more files...]
```

Pass all the files in one call. The script compiles the admin app, loads each
file, prints one `LOADED` or `FAILED` line per file, and exits non-zero if any
file failed. Files load independently, so one failure
does not undo the others.

## 5. Report

For each file, tell the user in plain prose:

- the league, the season, and the game, played and club counts
- the date range, as DD/MM/YYYY
- how many games were added, updated and removed
- which price sources were stored
- any note about prices that were left out

For a `FAILED` file, quote the problems with their line numbers and suggest the
fix. Do not edit the user's data file to make it load. If a club code clashes
with a club from another country, ask the user how to rename one of them.

Then remind the user of three things:

- **Web app:** a running web app picks up the new data by itself at its next
  check, within a minute by default (`BOH_DATA_CHECK_INTERVAL`). No restart is
  needed. The run also shows in the admin pages' job history, and the pages
  can load files too.
- **Prices:** the app prices bets from `BOH_ODDS_SOURCE`, which defaults to
  `avg` (the market average before kick-off). The other stored sources are
  `max`, `b365` and `pinnacle`, and each of the four also has a closing-price
  version such as `avg-closing`.
- **Clubs:** a club's code comes from its name in the file, for example
  `Nott'm Forest` becomes `nott-m-forest`. If the same club is spelled
  differently in two files, it becomes two clubs, so point out any near
  duplicates you notice.

## Checking what is loaded

```
docker compose exec -T postgres psql -U boh -d boh -c "SELECT c.code, s.label, count(*) games, count(f.home_goals) played FROM fixture f JOIN competition c ON c.id = f.competition_id JOIN season s ON s.id = f.season_id GROUP BY 1, 2 ORDER BY 1, 2"
```
