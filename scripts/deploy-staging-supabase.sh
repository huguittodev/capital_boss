#!/usr/bin/env bash
set -euo pipefail

# Capital Boss — Safe Cloud Staging Migration Deployment Script (Phase 2.3.3)
#
# Strictly targets project ref: hflwlsbqehbvjwfzzesu (Capital Boss Free tier).
# NEVER resets the remote database, NEVER seeds fake users, NEVER deploys local credentials.
#
# Required shell environment (export in your terminal — NEVER commit to Git!):
#   export SUPABASE_ACCESS_TOKEN="sbp_scoped_token_with_migration_write"
#   export SUPABASE_DB_PASSWORD="your_capital_boss_remote_db_password"

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

EXPECTED_REF="hflwlsbqehbvjwfzzesu"
export PATH="$HOME/.local/bin:$PATH"

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  echo "ERROR: SUPABASE_ACCESS_TOKEN is required (use a scoped PAT limited to Capital Boss project ${EXPECTED_REF})."
  exit 1
fi
if [ -z "${SUPABASE_DB_PASSWORD:-}" ]; then
  echo "ERROR: SUPABASE_DB_PASSWORD is required (set in shell, never commit to files)."
  exit 1
fi

echo "=== 1. Verifying exact target project (${EXPECTED_REF}) ==="
echo "  Project ref: ${EXPECTED_REF}"
echo "  Expected URL: https://${EXPECTED_REF}.supabase.co"
echo "  Migrations to deploy:"
ls -1 supabase/migrations/

echo "=== 2. Linking project (does NOT reset or push yet) ==="
supabase link --project-ref "$EXPECTED_REF"

echo "=== 3. Dry-run migration preview ==="
supabase db push --dry-run

if [ "${CONFIRM_DEPLOY:-0}" != "1" ]; then
  echo ""
  echo "DRY RUN COMPLETE. To actually apply the reviewed migrations to ${EXPECTED_REF}, re-run with:"
  echo "  CONFIRM_DEPLOY=1 ./scripts/deploy-staging-supabase.sh"
  exit 0
fi

echo "=== 4. Applying reviewed migrations to Cloud Staging (${EXPECTED_REF}) ==="
supabase db push

echo "=== 5. Next mandatory dashboard steps (manual, zero secrets in repo) ==="
echo "  1) Enable Authentication -> Providers -> Google using your Web OAuth Client ID + Secret."
echo "  2) Keep 'Skip nonce checks' DISABLED (OFF) — Credential Manager sends SHA-256 nonces."
echo "  3) In SQL Editor, enable staging allowlist and authorize your tester email(s):"
echo "     UPDATE app_private.staging_access_config SET enforce_allowlist = TRUE WHERE id = 1;"
echo "     INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('tu_correo@ejemplo.com', 'owner') ON CONFLICT DO NOTHING;"
echo "  4) Run Security Advisors: supabase db advisors --linked"
