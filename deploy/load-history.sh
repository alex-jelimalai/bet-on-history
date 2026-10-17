#!/usr/bin/env bash
# Loads past seasons in bulk on the production host. Run as root, after
# deploy.sh has run at least once:
#
#   load-history.sh <first start year> <last start year>
#   load-history.sh 2005 2025        # 2005/06 to 2025/26 for every league
#
# Downloads each league's season file from football-data.co.uk into
# /opt/boh/seasons (files already there are kept), then loads every file in
# the range through the admin image as one job, which shows in the admin
# pages' job history. A file with any bad row is rejected whole and the
# rest still load; the failures are printed at the end.
#
# Never include the season the daily feed maintains: a file load replaces
# the season, and would drop the upcoming games the feed keeps. The script
# refuses a last year at or past the current season's start.
#
# Files before 2005/06 load but carry no market-average prices, so their
# games cannot be bet on with the default BOH_ODDS_SOURCE=avg.
set -euo pipefail

if [ $# -ne 2 ] || ! [[ "$1" =~ ^[0-9]{4}$ && "$2" =~ ^[0-9]{4}$ ]] || [ "$1" -gt "$2" ]; then
  echo "usage: load-history.sh <first start year> <last start year>" >&2
  exit 2
fi
FIRST=$1; LAST=$2
month=$(date +%m); year=$(date +%Y)
season_start=$(( 10#$month >= 8 ? year : year - 1 ))
if [ "$LAST" -ge "$season_start" ]; then
  echo "The last year must be before $season_start: the daily feed owns the current season." >&2
  exit 2
fi

# Mirrors common/src/main/resources/data-load/leagues.csv: file prefix and
# the provider's division code.
LEAGUES="EnglandPL E0
SpainLaLiga SP1
ItalySerieA I1
GermanyBL1 D1
FranceLigue1 F1
NetherlandsEre N1
PortugalLiga P1
BelgiumJPL B1
ScotlandPrem SC0
TurkeySuperLig T1
GreeceSuperLeague G1"

DIR=/opt/boh/seasons
mkdir -p "$DIR"
files=()
missing=0
while read -r prefix div; do
  for ((y = FIRST; y <= LAST; y++)); do
    name="$prefix-$y-$((y + 1)).csv"
    if [ ! -s "$DIR/$name" ]; then
      yy=$(printf '%02d%02d' $((y % 100)) $(((y + 1) % 100)))
      if ! curl -fsSL --retry 3 -o "$DIR/$name" "https://football-data.co.uk/mmz4281/$yy/$div.csv"; then
        rm -f "$DIR/$name"; missing=$((missing + 1)); continue
      fi
    fi
    files+=("$name")
  done
done <<< "$LEAGUES"
echo "${#files[@]} files to load, $missing not published by the provider"

args=(--spring.main.web-application-type=none --boh.feed.enabled=false --boh.data.purge-synthetic=false
  --spring.main.banner-mode=off --logging.level.root=WARN --logging.level.com.betonhistory.admin.load=INFO)
i=0
for f in "${files[@]}"; do
  args+=("--boh.load.files[$i]=/seasons/$f")
  i=$((i + 1))
done

cd /opt/boh
set +e
docker compose -p boh -f compose.prod.yml --env-file boh.env run --rm --no-deps -v "$DIR:/seasons:ro" admin "${args[@]}" \
  2>&1 | grep -E 'LOADED|FAILED' | sed -E 's/^.*(LOADED|FAILED)/\1/' > /tmp/load-history.out
code=${PIPESTATUS[0]}
set -e
echo "loaded: $(grep -c '^LOADED' /tmp/load-history.out), failed: $(grep -c '^FAILED' /tmp/load-history.out), job exit $code"
grep '^FAILED' /tmp/load-history.out | cut -c1-300 || true
exit "$code"
