#!/usr/bin/env bash
set -euo pipefail

# Capital Boss — Fail-Closed Cloud Staging Migration Deployment Script (Phase 2.3.4.1 / CLI 3.8.0+)
#
# Strictly targets project ref: hflwlsbqehbvjwfzzesu (Capital Boss Free tier).
# Security guarantees:
#   1. Parses SUPABASE_DB_URL structurally (direct host OR shared pooler username === postgres.<ref>).
#      Never accepts substring matches in passwords/queries or other projects on the shared pooler.
#   2. Runs a live read-only pre-flight identity check before ANY write (aborts if unrelated populated DB).
#   3. Every `supabase db query` invocation sends STRICTLY ONE SQL command (compatible with CLI 3.8.0
#      extended-query prepared statements — multi-step DDL/DML uses atomic single `DO $$ ... END $$;` blocks).
#   4. Before `db push`, atomically REVOKES USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated
#      AND pre-creates `app_private.staging_access_config` with `enforce_allowlist = TRUE`.
#   5. Installs an ERR trap that re-revokes `public` schema USAGE AND verifies live privileges before
#      reporting containment status (never prints a false success message).
#   6. Re-grants USAGE ON SCHEMA public ONLY after verifying post-push invariants:
#      enforce_allowlist = true, migrations_count >= 14, is_staging_access_allowed(uuid) exists.
#   7. Never prints credentials, URLs, passwords, tokens, or tester emails.

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

EXPECTED_REF="hflwlsbqehbvjwfzzesu"
export PATH="$HOME/.local/bin:$PATH"

# Single-command atomic SQL blocks (safe for Supabase CLI 3.8.0 extended query protocol)
read -r -d '' PRELOCK_SQL <<'SQL' || true
DO $$
BEGIN
  REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated;
  IF has_schema_privilege('anon', 'public', 'USAGE')
     OR has_schema_privilege('authenticated', 'public', 'USAGE')
     OR has_schema_privilege('public', 'public', 'USAGE') THEN
    RAISE EXCEPTION 'PRELOCK_FAILED: public schema USAGE is still granted to PUBLIC, anon, or authenticated';
  END IF;

  CREATE SCHEMA IF NOT EXISTS app_private;
  CREATE TABLE IF NOT EXISTS app_private.staging_access_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    enforce_allowlist BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  INSERT INTO app_private.staging_access_config (id, enforce_allowlist)
  VALUES (1, TRUE)
  ON CONFLICT (id) DO UPDATE SET enforce_allowlist = TRUE, updated_at = now();

  CREATE TABLE IF NOT EXISTS app_private.staging_allowed_identities (
    email TEXT PRIMARY KEY CHECK (email = lower(email) AND position('@' in email) > 1),
    role_label TEXT NOT NULL DEFAULT 'tester',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  REVOKE ALL ON TABLE app_private.staging_access_config FROM PUBLIC, anon, authenticated;
  REVOKE ALL ON TABLE app_private.staging_allowed_identities FROM PUBLIC, anon, authenticated;

  PERFORM pg_notify('pgrst', 'reload schema');
END $$;
SQL

read -r -d '' CONTAINMENT_SQL <<'SQL' || true
DO $$
BEGIN
  REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated;
  PERFORM pg_notify('pgrst', 'reload schema');
END $$;
SQL

read -r -d '' CONTAINMENT_VERIFY_SQL <<'SQL' || true
SELECT
  has_schema_privilege('public', 'public', 'USAGE') AS pub,
  has_schema_privilege('anon', 'public', 'USAGE') AS anon,
  has_schema_privilege('authenticated', 'public', 'USAGE') AS auth
SQL

read -r -d '' RESTORE_SQL <<'SQL' || true
DO $$
BEGIN
  GRANT USAGE ON SCHEMA public TO anon, authenticated;
  IF NOT has_schema_privilege('anon', 'public', 'USAGE')
     OR NOT has_schema_privilege('authenticated', 'public', 'USAGE') THEN
    RAISE EXCEPTION 'RESTORE_FAILED: failed to restore public schema USAGE for anon/authenticated';
  END IF;
  PERFORM pg_notify('pgrst', 'reload schema');
END $$;
SQL

REMOTE_TARGET=""
PUSH_AUTH_ARGS=()
AUTH_MODE=""

if [ -n "${SUPABASE_DB_URL:-}" ]; then
  EXPECTED_REF="$EXPECTED_REF" node -e '
    const ref = process.env.EXPECTED_REF;
    const raw = process.env.SUPABASE_DB_URL || "";
    let u;
    try { u = new URL(raw); } catch {
      console.error("CRITICAL: SUPABASE_DB_URL is not a valid URL.");
      process.exit(1);
    }
    if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") {
      console.error("CRITICAL: SUPABASE_DB_URL must use postgres:// or postgresql://.");
      process.exit(1);
    }
    const host = u.hostname.toLowerCase();
    const user = decodeURIComponent(u.username || "").toLowerCase();
    const isDirect = host === `db.${ref}.supabase.co` && user === "postgres";
    const isPooler = host.endsWith(".pooler.supabase.com") && user === `postgres.${ref}`;
    if (!isDirect && !isPooler) {
      console.error(`CRITICAL: SUPABASE_DB_URL does not belong to project ${ref} (checked direct host and pooler username). Aborting.`);
      process.exit(1);
    }
    console.log(`URL_IDENTITY_CHECK=PASS (mode=${isDirect ? "direct" : "pooler"}, host_valid=true, user_valid=true)`);
  '
  REMOTE_TARGET="$SUPABASE_DB_URL"
  AUTH_MODE="SUPABASE_DB_URL (strictly verified for ${EXPECTED_REF})"
elif [ -n "${SUPABASE_DB_PASSWORD:-}" ]; then
  if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
    echo "ERROR: Provide SUPABASE_ACCESS_TOKEN (scoped to ${EXPECTED_REF}) alongside SUPABASE_DB_PASSWORD, or use SUPABASE_DB_URL (recommended)."
    exit 1
  fi
  REMOTE_TARGET="$EXPECTED_REF"
  PUSH_AUTH_ARGS=(--password "$SUPABASE_DB_PASSWORD")
  AUTH_MODE="scoped PAT + SUPABASE_DB_PASSWORD"
else
  echo "ERROR: Missing remote deployment credentials."
  echo "Export either:"
  echo "  Option A (recommended): SUPABASE_DB_URL (direct host db.${EXPECTED_REF}.supabase.co or pooler user postgres.${EXPECTED_REF})"
  echo "  Option B: SUPABASE_ACCESS_TOKEN + SUPABASE_DB_PASSWORD"
  exit 1
fi

MIG_COUNT="$(ls -1 supabase/migrations/*.sql | wc -l | tr -d ' ')"

echo "=== 1. Verifying exact target project (${EXPECTED_REF}) ==="
echo "  Project ref: ${EXPECTED_REF}"
echo "  Expected URL: https://${EXPECTED_REF}.supabase.co"
echo "  Auth mode: ${AUTH_MODE}"
echo "  CLI version: $(supabase --version)"
echo "  Local migrations count: ${MIG_COUNT}"
ls -1 supabase/migrations/

echo "=== 2. Live read-only pre-flight identity guard ==="
PREFLIGHT_OUT="$(supabase db query --remote="$REMOTE_TARGET" --read-only --output-format json \
  "SELECT
     current_database() AS db,
     to_regclass('auth.users') IS NOT NULL AS has_auth_users,
     (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public') AS public_tables,
     to_regclass('app_private.staging_access_config') IS NOT NULL AS has_staging_config")"

echo "$PREFLIGHT_OUT" | node -e '
  const raw = require("fs").readFileSync(0, "utf8");
  const parsed = JSON.parse(raw.slice(raw.indexOf("{")));
  const pf = parsed && Array.isArray(parsed.rows) ? parsed.rows[0] : null;
  if (!pf) {
    console.error("CRITICAL: Could not parse pre-flight response from target database. Aborting.");
    process.exit(1);
  }
  if (pf.db !== "postgres" || pf.has_auth_users !== true) {
    console.error("CRITICAL: Target database does not look like a Supabase Postgres project. Aborting.");
    process.exit(1);
  }
  if (Number(pf.public_tables) > 0 && pf.has_staging_config !== true) {
    console.error(`CRITICAL: Target DB already has ${pf.public_tables} public tables WITHOUT app_private.staging_access_config. Aborting to protect unrelated data.`);
    process.exit(1);
  }
  console.log(`PREFLIGHT_GUARD=PASS (db=${pf.db}, public_tables=${pf.public_tables}, has_staging_config=${pf.has_staging_config})`);
'

echo "=== 3. Dry-run migration preview (CLI 3.8+ explicit --remote) ==="
supabase db push --remote="$REMOTE_TARGET" "${PUSH_AUTH_ARGS[@]}" --dry-run

if [ "${CONFIRM_DEPLOY:-0}" != "1" ]; then
  echo ""
  echo "DRY RUN COMPLETE. Nothing was modified on ${EXPECTED_REF}."
  echo "To deploy fail-closed (pre-lock public schema -> push ${MIG_COUNT} migrations -> verify -> re-enable), run:"
  echo "  CONFIRM_DEPLOY=1 ./scripts/deploy-staging-supabase.sh"
  exit 0
fi

on_deploy_error() {
  local exit_code=$?
  echo ""
  echo "CRITICAL: Deployment failed (exit ${exit_code}). Re-applying and verifying fail-closed containment..."
  local revoke_ok=0
  if supabase db query --remote="$REMOTE_TARGET" --yes "$CONTAINMENT_SQL" >/dev/null 2>&1; then
    revoke_ok=1
  fi
  local verify_out=""
  local verified=0
  if verify_out="$(supabase db query --remote="$REMOTE_TARGET" --read-only --output-format json "$CONTAINMENT_VERIFY_SQL" 2>/dev/null)"; then
    if echo "$verify_out" | node -e '
      const raw = require("fs").readFileSync(0, "utf8");
      const parsed = JSON.parse(raw.slice(raw.indexOf("{")));
      const c = parsed && Array.isArray(parsed.rows) ? parsed.rows[0] : null;
      if (!c) process.exit(1);
      process.exit(c.pub === false && c.anon === false && c.auth === false ? 0 : 1);
    '; then
      verified=1
    fi
  fi
  if [ "$verified" -eq 1 ]; then
    echo "FAIL-CLOSED CONTAINMENT VERIFIED: PUBLIC, anon, and authenticated do NOT have USAGE on public schema (revoke_exit_ok=${revoke_ok})."
  else
    echo "CRITICAL WARNING: FAIL-CLOSED CONTAINMENT COULD NOT BE VERIFIED (revoke_exit_ok=${revoke_ok}) — CHECK PUBLIC SCHEMA PRIVILEGES MANUALLY!"
  fi
  echo "Inspect the error above before retrying. Never bypass staging allowlist."
  exit "$exit_code"
}
trap on_deploy_error ERR

echo "=== 4. Pre-locking staging fail-closed BEFORE applying migrations ==="
supabase db query --remote="$REMOTE_TARGET" --yes "$PRELOCK_SQL"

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
    supabase db query --remote="$REMOTE_TARGET" --yes \
      "INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('${trimmed}', 'tester') ON CONFLICT (email) DO NOTHING"
    ADDED_COUNT=$((ADDED_COUNT + 1))
  done
  echo "  Seeded/verified ${ADDED_COUNT} authorized tester email(s) (values suppressed)."
fi

echo "=== 5. Applying ${MIG_COUNT} reviewed migrations (public schema remains revoked during push) ==="
supabase db push --remote="$REMOTE_TARGET" "${PUSH_AUTH_ARGS[@]}" --yes

echo "=== 6. Verifying post-push fail-closed invariants BEFORE granting schema usage ==="
VERIFY_OUT="$(supabase db query --remote="$REMOTE_TARGET" --read-only --output-format json \
  "SELECT
     (SELECT c.enforce_allowlist FROM app_private.staging_access_config c WHERE c.id = 1) AS enforce_allowlist,
     (SELECT count(*)::int FROM app_private.staging_allowed_identities) AS allowlisted_count,
     (SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migrations_count,
     to_regprocedure('app_private.is_staging_access_allowed(uuid)') IS NOT NULL AS has_allowlist_fn")"

echo "$VERIFY_OUT" | EXPECTED_MIG_COUNT="$MIG_COUNT" node -e '
  const expectedMigs = Number(process.env.EXPECTED_MIG_COUNT || "14");
  const raw = require("fs").readFileSync(0, "utf8");
  const parsed = JSON.parse(raw.slice(raw.indexOf("{")));
  const v = parsed && Array.isArray(parsed.rows) ? parsed.rows[0] : null;
  if (!v) {
    console.error("CRITICAL: Could not parse post-push verification response. Keeping public schema REVOKED.");
    process.exit(1);
  }
  if (v.enforce_allowlist !== true || v.has_allowlist_fn !== true || Number(v.migrations_count) < expectedMigs) {
    console.error(`CRITICAL: Post-push invariant failed (enforce=${v.enforce_allowlist}, fn=${v.has_allowlist_fn}, migs=${v.migrations_count}/${expectedMigs}). Keeping public schema REVOKED.`);
    process.exit(1);
  }
  console.log(`POST_PUSH_INVARIANTS=PASS (enforce_allowlist=${v.enforce_allowlist}, allowlisted_count=${v.allowlisted_count}, migrations_count=${v.migrations_count})`);
'

echo "=== 7. Restoring PostgREST schema usage (allowlist enforced in DB) ==="
supabase db query --remote="$REMOTE_TARGET" --yes "$RESTORE_SQL"

trap - ERR

echo "=== 8. Running remote security advisors ==="
supabase db advisors --remote="$REMOTE_TARGET" --type security || true

echo "=== 9. Remaining manual Dashboard steps (zero secrets in repo) ==="
echo "  1) Enable Authentication -> Providers -> Google with your Web OAuth Client ID + Secret."
echo "  2) Keep 'Skip nonce checks' DISABLED (OFF) — Credential Manager sends SHA-256 nonces."
echo "  3) Recommended defense-in-depth: disable Email signup (external.email = false) on Staging."
echo "  4) Confirm allowlisted_count >= 1 before testing Google Sign-In on Android."
