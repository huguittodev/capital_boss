#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH"
export SUPABASE_EXPERIMENTAL_STACK_ENABLED=1

# Load optional local-only Google OAuth credentials without touching remote Supabase
if [ -f ".env.multiplayer.local" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env.multiplayer.local"
  set +a
fi

echo "Starting local Supabase stack (native runtime, ZERO Docker required)..."
supabase --experimental start --runtime native --stack capital-boss-local
supabase --experimental status --stack capital-boss-local
