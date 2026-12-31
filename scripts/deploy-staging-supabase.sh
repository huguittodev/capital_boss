#!/usr/bin/env bash
set -euo pipefail

# Capital Boss — Safe Cloud Staging Migration Deployment Script (Phase 2.3.4 / Supabase CLI 3.8.0+)
#
# Strictly targets project ref: hflwlsbqehbvjwfzzesu (Capital Boss Free tier).
# NEVER resets the remote database, NEVER seeds fake users, NEVER deploys local credentials.
# Automatically enforces `app_private.staging_access_config.enforce_allowlist = TRUE`
# immediately after migration push so Cloud Staging is fail-closed from second zero.
#
# Supported authentication modes (export in your terminal — NEVER commit to Git!):
#   Option A (DB URL — zero PAT required):
#     export SUPABASE_DB_URL="postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres"
#
#   Option B (Project ref + DB password + optional scoped PAT):
#     export SUPABASE_ACCESS_TOKEN="sbp_scoped_token_for_hflwlsbqehbvjwfzzesu"
#     export SUPABASE_DB_PASSWORD="your_capital_boss_remote_db_password"
#
# Optional: comma-separated authorized tester emails inserted right after enabling allowlist:
#     export STAGING_ALLOWED_EMAILS="player1@example.com,player2@example.com"

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

EXPECTED_REF="hflwlsbqehbvjwfzzesu"
export PATH="$HOME/.local/bin:$PATH"

REMOTE_TARGET=""
PUSH_AUTH_ARGS=()

if [ -n "${SUPABASE_DB_URL:-}" ]; then
  if ! echo "$SUPABASE_DB_URL" | grep -qE "^postgres(ql)?://"; then
    echo "ERROR: SUPABASE_DB_URL must start with postgresql:// or postgres://."
    exit 1
  fi
  if ! echo "$SUPABASE_DB_URL" | grep -qF "$EXPECTED_REF"; then
    echo "CRITICAL: SUPABASE_DB_URL does not contain expected project ref ${EXPECTED_REF}. Aborting."
    exit 1
  fi
  REMOTE_TARGET="$SUPABASE_DB_URL"
  AUTH_MODE="SUPABASE_DB_URL (direct/pooler)"
elif [ -n "${SUPABASE_DB_PASSWORD:-}" ]; then
  if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
    echo "ERROR: Provide SUPABASE_ACCESS_TOKEN (scoped to ${EXPECTED_REF}) alongside SUPABASE_DB_PASSWORD, or use SUPABASE_DB_URL."
    exit 1
  fi
  REMOTE_TARGET="$EXPECTED_REF"
  PUSH_AUTH_ARGS=(--password "$SUPABASE_DB_PASSWORD")
  AUTH_MODE="scoped PAT + SUPABASE_DB_PASSWORD"
else
  echo "ERROR: Missing remote deployment credentials."
  echo "Export either:"
  echo "  Option A: SUPABASE_DB_URL (must include ${EXPECTED_REF})"
  echo "  Option B: SUPABASE_ACCESS_TOKEN + SUPABASE_DB_PASSWORD"
  exit 1
fi

echo "=== 1. Verifying exact target project (${EXPECTED_REF}) ==="
echo "  Project ref: ${EXPECTED_REF}"
echo "  Expected URL: https://${EXPECTED_REF}.supabase.co"
echo "  Auth mode: ${AUTH_MODE}"
echo "  CLI version: $(supabase --version)"
echo "  Migrations to review/deploy:"
ls -1 supabase/migrations/

echo "=== 2. Dry-run migration preview (CLI 3.8+ explicit --remote) ==="
supabase db push --remote="$REMOTE_TARGET" "${PUSH_AUTH_ARGS[@]}" --dry-run

if [ "${CONFIRM_DEPLOY:-0}" != "1" ]; then
  echo ""
  echo "DRY RUN COMPLETE. Nothing was modified on ${EXPECTED_REF}."
  echo "To apply migrations and immediately enable fail-closed staging allowlist, run:"
  echo "  CONFIRM_DEPLOY=1 ./scripts/deploy-staging-supabase.sh"
  exit 0
fi

echo "=== 3. Applying reviewed migrations to Cloud Staging (${EXPECTED_REF}) ==="
supabase db push --remote="$REMOTE_TARGET" "${PUSH_AUTH_ARGS[@]}" --yes

echo "=== 4. Enforcing fail-closed staging allowlist immediately ==="
supabase db query --remote="$REMOTE_TARGET" \
  "UPDATE app_private.staging_access_config SET enforce_allowlist = TRUE, updated_at = now() WHERE id = 1;"

if [ -n "${STAGING_ALLOWED_EMAILS:-}" ]; then
  IFS=',' read -ra RAW_EMAILS <<< "$STAGING_ALLOWED_EMAILS"
  ADDED_COUNT=0
  for raw_email in "${RAW_EMAILS[@]}"; do
    trimmed="$(echo "$raw_email" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
    if [ -z "$trimmed" ]; then
      continue
    fi
    if ! echo "$trimmed" | grep -qE '^[^@\s'"'"';]+@[^@\s'"'"';]+\.[^@\s'"'"';]+$'; then
      echo "WARNING: Skipping malformed email entry (not printed)."
      continue
    fi
    supabase db query --remote="$REMOTE_TARGET" \
      "INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('${trimmed}', 'tester') ON CONFLICT (email) DO NOTHING;"
    ADDED_COUNT=$((ADDED_COUNT + 1))
  done
  echo "  Seeded/verified ${ADDED_COUNT} authorized tester email(s) (values suppressed)."
fi

echo "=== 5. Verifying fail-closed status (no emails printed) ==="
supabase db query --remote="$REMOTE_TARGET" --read-only \
  "SELECT c.enforce_allowlist, (SELECT count(*) FROM app_private.staging_allowed_identities) AS allowlisted_count FROM app_private.staging_access_config c WHERE c.id = 1;"

echo "=== 6. Running remote security advisors ==="
supabase db advisors --remote="$REMOTE_TARGET" --type security || true

echo "=== 7. Remaining manual Dashboard step (zero secrets in repo) ==="
echo "  1) Enable Authentication -> Providers -> Google with your Web OAuth Client ID + Secret."
echo "  2) Keep 'Skip nonce checks' DISABLED (OFF) — Credential Manager sends SHA-256 nonces."
echo "  3) Only after verifying allowlisted_count >= 1 above, test Google Sign-In on Android."
