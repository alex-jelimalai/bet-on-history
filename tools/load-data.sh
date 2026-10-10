#!/usr/bin/env bash
# Loads season files into the database named by .env through the admin app,
# then exits.
#
#   tools/load-data.sh ~/Downloads/EnglandPL-2020-2021.csv [more files...]
#
# Each file must be named <League>-<yyyy>-<yyyy>.csv, with <League> listed in
# common/src/main/resources/data-load/leagues.csv. Each file loads in its own
# transaction; loading a league season again replaces it. A running web app
# picks up the new data at its next check (BOH_DATA_CHECK_INTERVAL, a minute by
# default). The run shows in the admin pages' job history.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ $# -eq 0 ]; then
  echo "usage: tools/load-data.sh <League>-<yyyy>-<yyyy>.csv [...]" >&2
  exit 2
fi

files=()
for f in "$@"; do
  if [ ! -f "$f" ]; then echo "Not a file: $f" >&2; exit 2; fi
  files+=("$(cd "$(dirname "$f")" && pwd)/$(basename "$f")")
done

cd "$ROOT"
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BOH_DB_PASSWORD:?Set BOH_DB_PASSWORD in .env}"
# Same port as docker-compose.yml, so the loader reaches this project's database.
export BOH_DB_URL="${BOH_DB_URL:-jdbc:postgresql://localhost:${BOH_DB_PORT:-5432}/boh}"

./mvnw -q -pl admin -am -DskipTests compile dependency:build-classpath \
  -Dmdep.outputFile=target/load-classpath.txt -Dmdep.includeScope=runtime

# No web server, so this runs alongside an admin app already serving its
# pages, and no feed: this run only loads the files.
args=(--spring.main.web-application-type=none --boh.feed.enabled=false --spring.main.banner-mode=off
  --logging.level.root=WARN --logging.level.com.betonhistory.admin.load=INFO)
i=0
for f in "${files[@]}"; do
  args+=("--boh.load.files[$i]=$f")
  i=$((i + 1))
done

exec java -cp "admin/target/classes:$(cat admin/target/load-classpath.txt)" com.betonhistory.admin.AdminApplication "${args[@]}"
