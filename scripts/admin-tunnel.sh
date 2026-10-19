#!/usr/bin/env bash
# Opens the SSM port forward to the admin pages on the server, so they are at
# http://localhost:8888. Signs in to AWS first when the SSO token has expired
# and looks the instance up from the boh-server stack, so nothing is typed by
# hand. Keep the terminal open: the forward ends with it, with Ctrl-C, or after
# SSM's 20 idle minutes. Rerun the script to open it again.
#
#   scripts/admin-tunnel.sh              # localhost:8888 -> instance:8081
#   scripts/admin-tunnel.sh 9999         # another local port
#
# Needs the AWS CLI and the Session Manager plugin. See docs/deployment.md,
# "Access".
set -euo pipefail

PROFILE="${AWS_PROFILE_PASTPITCH:-pastpitch}"
REGION="eu-central-1"
LOCAL_PORT="${1:-8888}"
REMOTE_PORT="8081"

case "$LOCAL_PORT" in
  ''|*[!0-9]*) echo "usage: scripts/admin-tunnel.sh [local port]" >&2; exit 2 ;;
esac

for tool in aws session-manager-plugin; do
  if ! command -v "$tool" >/dev/null; then
    echo "$tool is not installed" >&2
    exit 1
  fi
done

if lsof -nP -iTCP:"$LOCAL_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $LOCAL_PORT is already in use. A forward may still be open:" >&2
  lsof -nP -iTCP:"$LOCAL_PORT" -sTCP:LISTEN >&2
  exit 1
fi

if ! aws sts get-caller-identity --profile "$PROFILE" >/dev/null 2>&1; then
  echo "AWS session expired, signing in to profile $PROFILE..."
  aws sso login --profile "$PROFILE"
fi

INSTANCE="$(aws cloudformation describe-stacks --profile "$PROFILE" --region "$REGION" \
  --stack-name boh-server \
  --query 'Stacks[0].Outputs[?OutputKey==`InstanceId`].OutputValue' --output text)"
if [ -z "$INSTANCE" ] || [ "$INSTANCE" = None ]; then
  echo "Could not read the instance id from the boh-server stack" >&2
  exit 1
fi

# The plugin keeps the local port after aws exits, so end both on the way out.
cleanup() {
  pkill -P $$ 2>/dev/null || true
  pkill -f "session-manager-plugin.*$LOCAL_PORT" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Forwarding http://localhost:$LOCAL_PORT -> $INSTANCE:$REMOTE_PORT (Ctrl-C to stop)"
aws ssm start-session --profile "$PROFILE" --region "$REGION" --target "$INSTANCE" \
  --document-name AWS-StartPortForwardingSession \
  --parameters "{\"portNumber\":[\"$REMOTE_PORT\"],\"localPortNumber\":[\"$LOCAL_PORT\"]}"
