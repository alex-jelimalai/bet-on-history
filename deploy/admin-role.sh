#!/usr/bin/env bash
# Gives or takes the admin flag on the production database. Run as root on
# the instance, after deploy.sh has run at least once:
#
#   admin-role.sh grant someone@example.com
#   admin-role.sh revoke someone@example.com
#
# The account must already exist: register it on the site first. This is the
# server's equivalent of tools/admin-role.sh, which needs Maven: it runs the
# same one-shot command in a throwaway container from the deployed admin
# image, with the deployed settings. No web server and no feed, so it never
# collides with the admin app serving its pages.
set -euo pipefail

if [ $# -ne 2 ] || { [ "$1" != grant ] && [ "$1" != revoke ]; }; then
  echo "usage: admin-role.sh grant|revoke <email>" >&2
  exit 2
fi

cd /opt/boh
exec docker compose -p boh -f compose.prod.yml --env-file boh.env run --rm --no-deps admin \
  --spring.main.web-application-type=none --boh.feed.enabled=false --boh.data.purge-synthetic=false \
  --spring.main.banner-mode=off --logging.level.root=WARN --logging.level.com.betonhistory.admin.role=INFO \
  "--boh.admin.$1=$2"
