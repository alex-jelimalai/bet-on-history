#!/usr/bin/env bash
# Gives or takes the admin flag, which lets an account sign in to the admin
# app's pages. This is the only way to set it: no page can.
#
#   tools/admin-role.sh grant someone@example.com
#   tools/admin-role.sh revoke someone@example.com
#
# The account must already exist: register it in the web app first. Uses the
# database named by .env. A revoke takes effect on that account's next request.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ $# -ne 2 ] || { [ "$1" != grant ] && [ "$1" != revoke ]; }; then
  echo "usage: tools/admin-role.sh grant|revoke <email>" >&2
  exit 2
fi

cd "$ROOT"
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${BOH_DB_PASSWORD:?Set BOH_DB_PASSWORD in .env}"
export BOH_DB_URL="${BOH_DB_URL:-jdbc:postgresql://localhost:${BOH_DB_PORT:-5432}/boh}"

./mvnw -q -pl admin -am -DskipTests compile dependency:build-classpath \
  -Dmdep.outputFile=target/load-classpath.txt -Dmdep.includeScope=runtime

exec java -cp "admin/target/classes:$(cat admin/target/load-classpath.txt)" com.betonhistory.admin.AdminApplication \
  --spring.main.web-application-type=none --boh.feed.enabled=false --boh.data.purge-synthetic=false \
  --spring.main.banner-mode=off --logging.level.root=WARN --logging.level.com.betonhistory.admin.role=INFO \
  "--boh.admin.$1=$2"
