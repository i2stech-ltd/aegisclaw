#!/usr/bin/env bash
# Turnkey single-VPS deployment for AEGISCLAW by I2sltd.tech.
#
# One command from a clean clone to a validated, running identity-mode stack:
#   1. verify prerequisites (docker, compose, openssl, python3/cryptography, node)
#   2. generate infra/.env.production from the placeholder template plus fresh secrets
#   3. generate the mTLS certificate set in infra/certs
#   4. run the fail-closed production checks (node apps/cli deploy-prod-check)
#   5. build and start the stack (docker compose up -d --build)
#   6. report status and the remaining operator steps
#
# Usage:
#   scripts/deploy-vps.sh --domain aegisclaw.io --gateway-key <VERCEL_AI_GATEWAY_KEY> [--composio-key <KEY>]
#
# Environment overrides (all optional):
#   AEGISCLAW_DOMAIN, AEGISCLAW_GATEWAY_KEY, AEGISCLAW_COMPOSIO_KEY
#
# This script never prints generated secret values.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INFRA="$ROOT/infra"
ENV_FILE="$INFRA/.env.production"
CERTS_DIR="$INFRA/certs"
DOMAIN="${AEGISCLAW_DOMAIN:-}"
GATEWAY_KEY="${AEGISCLAW_GATEWAY_KEY:-}"
COMPOSIO_KEY="${AEGISCLAW_COMPOSIO_KEY:-}"

log() { printf '[deploy] %s\n' "$*"; }
fail() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
usage: scripts/deploy-vps.sh --domain <public-hostname> --gateway-key <vercel-ai-gateway-key> [--composio-key <composio-key>]

  --domain         public hostname for the site (e.g. aegisclaw.io); used for TLS and app URL
  --gateway-key   Vercel AI Gateway key required for chat and embeddings (required)
  --composio-key  optional Composio API key for toolkits
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --gateway-key) GATEWAY_KEY="${2:-}"; shift 2 ;;
    --composio-key) COMPOSIO_KEY="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) fail "unknown argument: $1" ;;
  esac
done

[ -n "$DOMAIN" ] || { usage >&2; fail "--domain is required"; }
[ -n "$GATEWAY_KEY" ] || fail "--gateway-key is required (Vercel AI Gateway key for chat and embeddings)"

if ! [[ "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$ ]]; then
  fail "--domain must be a bare public hostname, e.g. aegisclaw.io"
fi

require() {
  command -v "$1" >/dev/null 2>&1 || fail "missing prerequisite: $1"
}

require docker
require openssl
require python3
require node
docker compose version >/dev/null 2>&1 || fail "missing prerequisite: docker compose"

python3 -c 'import cryptography' 2>/dev/null || fail "missing python module: cryptography (python3 -m pip install cryptography)"

log "prerequisites ok"

MASTER_KEY="$(openssl rand -hex 32)"
ANCHOR_KEY="$(openssl rand -hex 32)"
BRAIN_TOKEN="$(openssl rand -hex 32)"
APPROVER_TOKEN="$(openssl rand -hex 32)"
EXECUTOR_TOKEN="$(openssl rand -hex 32)"
COMPANION_TOKEN="$(openssl rand -hex 32)"
POSTGRES_PASSWORD="$(openssl rand -hex 16)"
BETTER_AUTH_SECRET="$(openssl rand -hex 48)"
CRON_SECRET="$(openssl rand -hex 48)"

ENV_CONTENT="DOMAIN_NAME=$DOMAIN
NEXT_PUBLIC_APP_URL=https://$DOMAIN
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
BETTER_AUTH_SECRET=$BETTER_AUTH_SECRET
CRON_SECRET=$CRON_SECRET
ALLOW_OPEN_SIGNUP=false
AI_GATEWAY_API_KEY=$GATEWAY_KEY
AEGIS_MASTER_KEY_HEX=$MASTER_KEY
AEGIS_BRAIN_TOKEN=$BRAIN_TOKEN
AEGIS_APPROVER_TOKEN=$APPROVER_TOKEN
AEGIS_EXECUTOR_TOKEN=$EXECUTOR_TOKEN
AEGIS_COMPANION_TOKEN=$COMPANION_TOKEN
AEGIS_COMPANION_ORIGINS=chrome-extension://aegisclaw-setup
AEGIS_COMPOSIO_API_KEY=$COMPOSIO_KEY
AEGIS_AUTH_MODE=identity
AEGIS_IDENTITY_SOURCE=mtls
AEGIS_TLS_CERT=$INFRA/certs/server.pem
AEGIS_TLS_KEY=$INFRA/certs/server.key
AEGIS_TLS_CA=$INFRA/certs/ca.pem
AEGIS_BRAIN_IDENTITY=spiffe://aegisclaw/brain
AEGIS_APPROVER_IDENTITY=spiffe://aegisclaw/approver
AEGIS_EXECUTOR_IDENTITY=spiffe://aegisclaw/executor
AEGIS_COMPANION_IDENTITY=spiffe://aegisclaw/companion-gateway
AEGIS_ANCHOR_KEY_HEX=$ANCHOR_KEY
AEGIS_ANCHOR_PATH=/data/anchors.jsonl
"

printf '%s\n' "$ENV_CONTENT" > "$ENV_FILE"
chmod 600 "$ENV_FILE"
log "wrote $ENV_FILE"

rm -rf "$CERTS_DIR"
python3 "$INFRA/generate-certs.py" "$CERTS_DIR" >/dev/null
log "generated mTLS certificate set in $CERTS_DIR"

log "running fail-closed production checks"
CHECK_OUTPUT="$(node "$ROOT/apps/cli/index.mjs" deploy-prod-check --env-file "$ENV_FILE")"
printf '%s\n' "$CHECK_OUTPUT"
if printf '%s\n' "$CHECK_OUTPUT" | grep -q 'deploy-prod-check: FAIL'; then
  fail "production checks failed; fix the reported issues before booting the stack"
fi

log "building and starting the stack"
cd "$INFRA"
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build

log "waiting for postgres healthcheck"
PG_CONTAINER=""
for _ in $(seq 1 60); do
  PG_CONTAINER="$(docker compose -f docker-compose.prod.yml ps -q postgres 2>/dev/null || true)"
  if [ -n "$PG_CONTAINER" ] && [ "$(docker inspect --format '{{.State.Health.Status}}' "$PG_CONTAINER" 2>/dev/null || echo starting)" = "healthy" ]; then
    break
  fi
  sleep 2
done
if [ "$(docker inspect --format '{{.State.Health.Status}}' "${PG_CONTAINER:-x}" 2>/dev/null || echo missing)" != "healthy" ]; then
  fail "postgres did not become healthy in time"
fi

log "stack started"
docker compose --env-file .env.production -f docker-compose.prod.yml ps

log "turnkey deploy complete"
cat <<'EOF'

Next operator steps:
  1. Point DNS for $DOMAIN at this VPS and make ports 80/443 reachable (Caddy obtains TLS).
  2. Install the browser companion (Chrome/Firefox) and set AEGIS_COMPANION_ORIGINS to the
     exact extension origins, then set the verify token in the extension and a Brain companion
     token in the Brain dashboard.
  3. Finish invite-only signup: set ALLOW_OPEN_SIGNUP=false and ADMIN_USER_ID after the first
     account is created through /login.
  4. Re-run: pnpm deploy:prod:check --env-file infra/.env.production (already passed above).
EOF
