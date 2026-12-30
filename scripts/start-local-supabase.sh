#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH"
export SUPABASE_EXPERIMENTAL_STACK_ENABLED=1

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

ENV_FILE=""
if [ -f "$REPO_ROOT/.env.multiplayer.local" ]; then
  ENV_FILE="$REPO_ROOT/.env.multiplayer.local"
elif [ -f "$REPO_ROOT/.env" ]; then
  ENV_FILE="$REPO_ROOT/.env"
fi

# Extract ONLY server-side Supabase Google OAuth variables without printing values
if [ -n "$ENV_FILE" ]; then
  SUPABASE_AUTH_GOOGLE_CLIENT_ID="$(grep -E '^SUPABASE_AUTH_GOOGLE_CLIENT_ID=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  SUPABASE_AUTH_GOOGLE_SECRET="$(grep -E '^SUPABASE_AUTH_GOOGLE_SECRET=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  export SUPABASE_AUTH_GOOGLE_CLIENT_ID SUPABASE_AUTH_GOOGLE_SECRET
fi

if [ -z "${SUPABASE_AUTH_GOOGLE_CLIENT_ID:-}" ] || [ -z "${SUPABASE_AUTH_GOOGLE_SECRET:-}" ]; then
  echo "ERROR: SUPABASE_AUTH_GOOGLE_CLIENT_ID and SUPABASE_AUTH_GOOGLE_SECRET are required in .env.multiplayer.local or .env."
  exit 1
fi

echo "Starting local Supabase stack (native runtime, ZERO Docker, preserving existing local data)..."
supabase --experimental start --runtime native --stack capital-boss-local

STATUS_JSON="$(supabase --experimental status --stack capital-boss-local --output-format json)"
API_URL="$(echo "$STATUS_JSON" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); const s=d.env||d; console.log(s.API_URL||'http://127.0.0.1:54321');")"
PUB_KEY="$(echo "$STATUS_JSON" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); const s=d.env||d; console.log(s.PUBLISHABLE_KEY||s.ANON_KEY||'');")"

echo "API_URL=$API_URL"
echo "Checking Auth settings (verifying Google provider enabled)..."
SETTINGS_JSON="$(curl -fsS -H "apikey: ${PUB_KEY}" "${API_URL}/auth/v1/settings")"
GOOGLE_ENABLED="$(echo "$SETTINGS_JSON" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(Boolean(d.external && d.external.google));")"
echo "AUTH_GOOGLE_ENABLED=$GOOGLE_ENABLED"

if [ "$GOOGLE_ENABLED" != "true" ]; then
  echo "ERROR: Local Auth Google provider is NOT enabled. If config.toml changed while stack was running, run:"
  echo "  SUPABASE_EXPERIMENTAL_STACK_ENABLED=1 supabase --experimental stop --stack capital-boss-local"
  echo "and re-run ./scripts/start-local-supabase.sh (existing local DB data is preserved)."
  exit 1
fi
echo "LOCAL_SUPABASE_READY=true"
