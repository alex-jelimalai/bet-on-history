#!/usr/bin/env bash
# Puts one build live on the production host. Run as root on the instance:
#
#   deploy.sh <git sha>
#
# The pipeline uploads deploy/ for each build to s3://<bucket>/<sha>/ and
# runs this through SSM Run Command; running it by hand with an older sha
# is the rollback (see docs/deployment.md). It reads every /boh/prod/*
# parameter into a root-only env file, pulls the two images tagged with the
# sha, and starts them, failing if a container does not become healthy.
set -euo pipefail

if [ $# -ne 1 ]; then echo "usage: deploy.sh <git sha>" >&2; exit 2; fi
TAG="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
APP=/opt/boh
ENV_FILE="$APP/boh.env"

# Region and account from the instance itself, so nothing here is edited
# between environments. IMDSv2 only: the instance requires the token.
token=$(curl -sS -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
REGION=$(curl -sS -H "X-aws-ec2-metadata-token: $token" \
  http://169.254.169.254/latest/dynamic/instance-identity/document | sed -n 's/.*"region" *: *"\([^"]*\)".*/\1/p')
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
ECR="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"

mkdir -p "$APP"
cp "$HERE/compose.prod.yml" "$APP/compose.prod.yml"

# The env file is Compose's interpolation file: compose.prod.yml names what
# each service receives. Values are single-quoted so a $ in a password is
# literal, which means a value may not contain a single quote or a newline.
umask 077
tmp=$(mktemp "$APP/.boh.env.XXXXXX")
trap 'rm -f "$tmp"' EXIT
{
  echo "AWS_REGION='$REGION'"
  echo "ECR='$ECR'"
  echo "TAG='$TAG'"
  aws ssm get-parameters-by-path --path /boh/prod --with-decryption --recursive \
      --query 'Parameters[].[Name,Value]' --output text |
    while IFS=$'\t' read -r name value; do
      case "$value" in *"'"*) echo "Parameter $name contains a single quote" >&2; exit 1;; esac
      echo "${name#/boh/prod/}='$value'"
    done
} > "$tmp"
mv "$tmp" "$ENV_FILE"

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ECR" >/dev/null

cd "$APP"
compose() { docker compose -p boh -f compose.prod.yml --env-file "$ENV_FILE" "$@"; }
compose pull --quiet
compose up -d --remove-orphans --wait
compose ps
# Images no container references any more. The previous build stays until
# the one after replaces it, so a rollback needs no pull.
docker image prune -f >/dev/null
