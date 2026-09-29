#!/usr/bin/env bash
# Loads season files into the database named by .env, then exits.
#
#   tools/load-data.sh ~/Downloads/EnglandPL-2020-2021.csv [more files...]
#
# Each file must be named <League>-<yyyy>-<yyyy>.csv, with <League> listed in
# backend/src/main/resources/data-load/leagues.csv. Each file loads in its own
# transaction; loading a league season again replaces it. Restart a running app
# afterwards so it reads the new data.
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

./mvnw -q -pl backend -DskipFrontend -DskipTests compile dependency:build-classpath \
  -Dmdep.outputFile=target/load-classpath.txt -Dmdep.includeScope=runtime

# The security config needs a servlet context, so the app starts its web server
# on a random loopback port for the few seconds the load takes.
args=(--server.port=0 --server.address=127.0.0.1 --spring.main.banner-mode=off --logging.level.root=WARN
  --logging.level.org.springframework.boot.security.autoconfigure=ERROR --logging.level.com.betonhistory.data.load=INFO)
i=0
for f in "${files[@]}"; do
  args+=("--boh.load.files[$i]=$f")
  i=$((i + 1))
done

exec java -cp "backend/target/classes:$(cat backend/target/load-classpath.txt)" com.betonhistory.BohApplication "${args[@]}"
