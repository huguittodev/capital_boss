-- Phase 2.1.2 Migration 1: Multiplayer Foundation Schema
-- Pure Postgres 17 compatible. No remote deployment during Phase 2.1.

CREATE SCHEMA IF NOT EXISTS app_private;

-- Explicit banker's rounding (ROUND_HALF_EVEN) matching Capital Boss solo decimal.js
CREATE OR REPLACE FUNCTION app_private.round_half_even(p_value NUMERIC, p_scale INTEGER DEFAULT 2)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
DECLARE
  v_factor NUMERIC := power(10::numeric, p_scale);
  v_scaled NUMERIC := p_value * v_factor;
  v_floor NUMERIC := floor(v_scaled);
  v_frac NUMERIC := v_scaled - v_floor;
  v_rounded NUMERIC;
BEGIN
  IF v_frac < 0.5 THEN
    v_rounded := v_floor;
  ELSIF v_frac > 0.5 THEN
    v_rounded := v_floor + 1;
  ELSE
    -- Exact halfway: round to even integer
    IF mod(v_floor, 2) = 0 THEN
      v_rounded := v_floor;
    ELSE
      v_rounded := v_floor + 1;
    END IF;
  END IF;
  RETURN round(v_rounded / v_factor, p_scale);
END;
$$;
REVOKE ALL ON FUNCTION app_private.round_half_even(NUMERIC, INTEGER) FROM PUBLIC;

-- Reserved handles table (impersonation & moderation protection)
CREATE TABLE public.reserved_handles (
  normalized_handle TEXT PRIMARY KEY
);
INSERT INTO public.reserved_handles (normalized_handle) VALUES
  ('admin'), ('administrator'), ('support'), ('moderator'), ('mod'),
  ('capitalboss'), ('capital_boss'), ('wildmind'), ('wildmindgames'),
  ('system'), ('official'), ('staff'), ('security'), ('root'), ('help')
ON CONFLICT DO NOTHING;

-- Versioned immutable economic configuration
CREATE TABLE public.game_config_versions (
  version_id INTEGER PRIMARY KEY CHECK (version_id >= 1),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  params JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_game_config_single_active
  ON public.game_config_versions (is_active)
  WHERE is_active = TRUE;

-- Public multiplayer profiles (ZERO emails, ZERO auth tokens, ZERO Play Games raw IDs)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY,
  handle TEXT NOT NULL CHECK (char_length(handle) BETWEEN 3 AND 20 AND handle ~ '^[a-zA-Z0-9_]+$'),
  normalized_handle TEXT NOT NULL UNIQUE CHECK (
    char_length(normalized_handle) BETWEEN 3 AND 20
    AND normalized_handle ~ '^[a-z0-9_]+$'
  ),
  display_name TEXT NOT NULL CHECK (
    char_length(display_name) BETWEEN 2 AND 32
    AND display_name !~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]'
  ),
  avatar_id TEXT NOT NULL DEFAULT 'default_01' CHECK (avatar_id ~ '^[a-z0-9_]{3,32}$'),
  preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'es')),
  lifecycle_status TEXT NOT NULL DEFAULT 'active' CHECK (
    lifecycle_status IN ('active', 'restricted', 'deletion_requested', 'disabled', 'deleted')
  ),
  moderation_status TEXT NOT NULL DEFAULT 'clear' CHECK (
    moderation_status IN ('clear', 'flagged', 'restricted')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

-- Public-name moderation primitives
CREATE TABLE public.player_blocks (
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE public.content_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('profile', 'company')),
  target_id UUID NOT NULL,
  reason_code TEXT NOT NULL CHECK (reason_code IN ('offensive_name', 'impersonation', 'spam', 'other')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'actioned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (reporter_id, target_kind, target_id)
);

-- Minimal company foundation primitives (full social/gameplay lands in Phase 2.2-2.3)
CREATE TABLE public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (
    char_length(name) BETWEEN 3 AND 40
    AND name !~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]'
  ),
  normalized_name TEXT NOT NULL CHECK (char_length(normalized_name) BETWEEN 3 AND 40),
  sector_id TEXT NOT NULL CHECK (sector_id IN ('tech_studio', 'artisan_roastery', 'clean_manufacturing')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  status TEXT NOT NULL DEFAULT 'recruiting' CHECK (
    status IN ('recruiting', 'active', 'expanding', 'hibernating', 'dissolving', 'archived')
  ),
  max_members INTEGER NOT NULL DEFAULT 4 CHECK (max_members BETWEEN 2 AND 4),
  member_count INTEGER NOT NULL DEFAULT 1 CHECK (member_count >= 0 AND member_count <= max_members),
  config_version INTEGER NOT NULL REFERENCES public.game_config_versions(version_id) ON DELETE RESTRICT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.company_members (
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ownership_bps INTEGER NOT NULL CHECK (ownership_bps BETWEEN 1 AND 10000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left', 'removed')),
  lead_desks TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
CREATE INDEX idx_company_members_active_user
  ON public.company_members (user_id, company_id)
  WHERE status = 'active';

-- Authoritative financial account model (ON DELETE RESTRICT protects shared history!)
CREATE TABLE public.financial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  company_id UUID REFERENCES public.companies(id) ON DELETE RESTRICT,
  account_kind TEXT NOT NULL CHECK (account_kind IN (
    'player_wallet',
    'company_operating',
    'company_restricted_capital',
    'system_funding',
    'system_revenue',
    'system_expense'
  )),
  balance NUMERIC(24,2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Spendable & restricted non-system accounts can NEVER go negative or exceed overflow bound
  CHECK (
    account_kind LIKE 'system_%'
    OR (balance >= 0.00 AND balance <= 9999999999999999.99)
  ),
  -- Ownership binding invariants
  CHECK (
    (account_kind = 'player_wallet' AND owner_user_id IS NOT NULL AND company_id IS NULL)
    OR (account_kind IN ('company_operating', 'company_restricted_capital') AND company_id IS NOT NULL AND owner_user_id IS NULL)
    OR (account_kind LIKE 'system_%' AND owner_user_id IS NULL AND company_id IS NULL)
  )
);
CREATE UNIQUE INDEX idx_financial_accounts_wallet_user
  ON public.financial_accounts (owner_user_id)
  WHERE account_kind = 'player_wallet';
CREATE UNIQUE INDEX idx_financial_accounts_company_kind
  ON public.financial_accounts (company_id, account_kind)
  WHERE company_id IS NOT NULL;

-- Immutable financial transaction header
CREATE TABLE public.financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (char_length(category) BETWEEN 3 AND 48),
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  company_id UUID REFERENCES public.companies(id) ON DELETE RESTRICT,
  operation_id UUID,
  config_version INTEGER REFERENCES public.game_config_versions(version_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'committed' CHECK (status = 'committed'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_financial_tx_company_created ON public.financial_transactions (company_id, created_at DESC);
CREATE INDEX idx_financial_tx_actor_op ON public.financial_transactions (actor_user_id, operation_id) WHERE operation_id IS NOT NULL;

-- Append-only double-entry ledger entries
CREATE TABLE public.financial_ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  tx_id UUID NOT NULL REFERENCES public.financial_transactions(id) ON DELETE RESTRICT,
  account_id UUID NOT NULL REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount NUMERIC(24,2) NOT NULL CHECK (amount > 0.00 AND amount <= 9999999999999999.99),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ledger_entries_tx ON public.financial_ledger_entries (tx_id);
CREATE INDEX idx_ledger_entries_account_created ON public.financial_ledger_entries (account_id, created_at DESC);

-- Transactional invariant trigger: EVERY committed financial_transactions row MUST balance!
CREATE OR REPLACE FUNCTION app_private.enforce_balanced_financial_tx()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx_id UUID := NEW.tx_id;
  v_debits NUMERIC(24,2);
  v_credits NUMERIC(24,2);
  v_count INTEGER;
BEGIN
  SELECT
    COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0),
    COUNT(*)::int
  INTO v_debits, v_credits, v_count
  FROM public.financial_ledger_entries
  WHERE tx_id = v_tx_id;

  IF v_count < 2 OR v_debits <> v_credits OR v_debits <= 0 THEN
    RAISE EXCEPTION 'unbalanced_financial_transaction: tx=% count=% debits=% credits=%',
      v_tx_id, v_count, v_debits, v_credits;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION app_private.enforce_balanced_financial_tx() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER trg_enforce_balanced_tx
AFTER INSERT ON public.financial_ledger_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_balanced_financial_tx();

-- Durable financial idempotency records (actor_id + operation_id)
CREATE TABLE public.idempotency_records (
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  operation_id UUID NOT NULL,
  command_name TEXT NOT NULL CHECK (char_length(command_name) BETWEEN 3 AND 64),
  payload_hash TEXT NOT NULL CHECK (char_length(payload_hash) BETWEEN 8 AND 128),
  status TEXT NOT NULL CHECK (status IN ('completed', 'rejected')),
  response_json JSONB NOT NULL,
  tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, operation_id)
);

-- Company economy state with exact fractional-cent remainder for lazy settlement equivalence
CREATE TABLE public.company_economy_state (
  company_id UUID PRIMARY KEY REFERENCES public.companies(id) ON DELETE RESTRICT,
  operating_account_id UUID NOT NULL UNIQUE REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
  restricted_capital_account_id UUID NOT NULL UNIQUE REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
  base_hourly_revenue NUMERIC(24,2) NOT NULL DEFAULT 120.00 CHECK (base_hourly_revenue >= 0),
  base_hourly_opex NUMERIC(24,2) NOT NULL DEFAULT 40.00 CHECK (base_hourly_opex >= 0),
  marketing_bonus_bps INTEGER NOT NULL DEFAULT 0 CHECK (marketing_bonus_bps BETWEEN 0 AND 10000),
  marketing_ends_at TIMESTAMPTZ,
  last_settled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  settlement_remainder NUMERIC(24,8) NOT NULL DEFAULT 0.00000000,
  state_version BIGINT NOT NULL DEFAULT 1 CHECK (state_version >= 1),
  -- Nullable extension hooks for future Phase 3 (Production Chains)
  output_resource_id TEXT,
  inventory_capacity INTEGER
);

-- One-time atomic onboarding funding claim guard (no arbitrary client grants!)
CREATE TABLE public.onboarding_funding_claims (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE RESTRICT,
  tx_id UUID NOT NULL UNIQUE REFERENCES public.financial_transactions(id) ON DELETE RESTRICT,
  amount NUMERIC(24,2) NOT NULL CHECK (amount > 0),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
