#!/usr/bin/env bash
set -euo pipefail

# Capital Boss — Cloud Staging Deployment Entrypoint (Phase 2.3.4.2)
# Delegates to the direct PostgreSQL (`pg`) orchestrator with verified TLS.
#
# Usage:
#   ./scripts/deploy-staging-supabase.sh                    # read-only preflight + dry-run
#   READ_ONLY_CHECK=1 ./scripts/deploy-staging-supabase.sh  # read-only cloud verification only
#   CONFIRM_DEPLOY=1 ./scripts/deploy-staging-supabase.sh   # full fail-closed deploy (14 migrations)

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
exec node "$REPO_ROOT/scripts/deploy-staging-supabase.js" "$@"
