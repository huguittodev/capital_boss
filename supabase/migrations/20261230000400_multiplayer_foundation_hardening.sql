-- Phase 2.1.1 Migration 4: Foundation Hardening
-- Fixes FINDING-01..FINDING-06 without mutating previously committed Migrations 1-3:
--   * FINDING-01: Permanent compact durable_operation_receipts + unique financial_tx (actor_user_id, operation_id)
--                 + separate temporary response cache expiry on idempotency_records
--   * FINDING-02: Server-computed canonical SHA-256 payload digest (PG17 native sha256)
--   * FINDING-03: Hardened rpc_join_company_slot & shared add_company_member_locked helper
--   * FINDING-04: Deferred balance trigger on financial_transactions header + immutability triggers
--   * FINDING-05: Company lifecycle check in rpc_execute_company_spend
--   * FINDING-06: NFKC Unicode normalization + avatar allowlist on profiles

-- 1. Permanent compact durable replay receipts (NEVER deleted by cache TTL cleanup!)
CREATE TABLE public.durable_operation_receipts (
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  operation_id UUID NOT NULL,
  command_name TEXT NOT NULL CHECK (char_length(command_name) BETWEEN 3 AND 64),
  canonical_payload_sha256 TEXT NOT NULL CHECK (canonical_payload_sha256 ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL CHECK (status IN ('completed', 'rejected')),
  tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, operation_id)
);

-- Separate temporary response cache lifecycle on idempotency_records
ALTER TABLE public.idempotency_records
  ADD COLUMN expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days');

CREATE INDEX idx_idempotency_records_expires_at
  ON public.idempotency_records (expires_at);

-- Deterministic backfill from existing Phase 2.1 idempotency_records rows
INSERT INTO public.durable_operation_receipts (
  actor_id, operation_id, command_name, canonical_payload_sha256, status, tx_id, created_at
)
SELECT
  ir.actor_id,
  ir.operation_id,
  ir.command_name,
  CASE
    WHEN ir.payload_hash ~ '^[a-f0-9]{64}$' THEN ir.payload_hash
    ELSE encode(sha256(convert_to('legacy:' || ir.command_name || ':' || ir.payload_hash, 'UTF8')), 'hex')
  END,
  ir.status,
  ir.tx_id,
  ir.created_at
FROM public.idempotency_records ir
ON CONFLICT (actor_id, operation_id) DO NOTHING;

-- Unique durable financial tx guarantee per actor + operation_id (defense in depth!)
CREATE UNIQUE INDEX idx_financial_tx_unique_actor_op
  ON public.financial_transactions (actor_user_id, operation_id)
  WHERE actor_user_id IS NOT NULL AND operation_id IS NOT NULL;

-- RLS & minimal grants on durable_operation_receipts
REVOKE ALL ON TABLE public.durable_operation_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.durable_operation_receipts TO authenticated;
ALTER TABLE public.durable_operation_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY durable_receipts_select_own ON public.durable_operation_receipts
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = actor_id AND app_private.is_active_account((select auth.uid())));

-- Safe cache-only cleanup (NEVER touches durable_operation_receipts!)
CREATE OR REPLACE FUNCTION app_private.cleanup_expired_response_cache(
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  DELETE FROM public.idempotency_records
  WHERE expires_at <= p_now;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
REVOKE ALL ON FUNCTION app_private.cleanup_expired_response_cache(TIMESTAMPTZ) FROM PUBLIC;

-- 2. Length-prefixed canonical server SHA-256 payload digest (collision-safe, PG17 native)
CREATE OR REPLACE FUNCTION app_private.compute_canonical_payload_hash(
  p_command TEXT,
  p_actor_id UUID,
  p_parts TEXT[]
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_buf TEXT;
  v_part TEXT;
  v_norm TEXT;
BEGIN
  v_buf := 'v1|' || char_length(p_command)::text || ':' || p_command
        || '|' || char_length(p_actor_id::text)::text || ':' || p_actor_id::text;
  IF p_parts IS NOT NULL THEN
    FOREACH v_part IN ARRAY p_parts LOOP
      v_norm := COALESCE(v_part, '<NULL>');
      v_buf := v_buf || '|' || char_length(v_norm)::text || ':' || v_norm;
    END LOOP;
  END IF;
  RETURN encode(sha256(convert_to(v_buf, 'UTF8')), 'hex');
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_canonical_payload_hash(TEXT, UUID, TEXT[]) FROM PUBLIC;

-- Shared durable replay check + advisory lock (returns cached JSON, compact receipt, or NULL)
CREATE OR REPLACE FUNCTION app_private.check_or_replay_operation(
  p_actor_id UUID,
  p_operation_id UUID,
  p_command TEXT,
  p_canonical_sha256 TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_receipt public.durable_operation_receipts%ROWTYPE;
  v_cache public.idempotency_records%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('idem:' || p_actor_id::text || ':' || p_operation_id::text, 0)
  );

  SELECT * INTO v_receipt
  FROM public.durable_operation_receipts
  WHERE actor_id = p_actor_id AND operation_id = p_operation_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_receipt.command_name <> p_command
     OR v_receipt.canonical_payload_sha256 <> p_canonical_sha256 THEN
    RAISE EXCEPTION 'idempotency_payload_mismatch';
  END IF;

  SELECT * INTO v_cache
  FROM public.idempotency_records
  WHERE actor_id = p_actor_id AND operation_id = p_operation_id;

  IF FOUND THEN
    RETURN v_cache.response_json;
  END IF;

  -- Response cache was pruned, durable receipt guarantees NO second execution!
  RETURN jsonb_build_object(
    'ok', (v_receipt.status = 'completed'),
    'already_processed', true,
    'command_name', v_receipt.command_name,
    'status', v_receipt.status,
    'tx_id', v_receipt.tx_id
  );
END;
$$;
REVOKE ALL ON FUNCTION app_private.check_or_replay_operation(UUID, UUID, TEXT, TEXT) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.record_operation_receipt(
  p_actor_id UUID,
  p_operation_id UUID,
  p_command TEXT,
  p_canonical_sha256 TEXT,
  p_status TEXT,
  p_response JSONB,
  p_tx_id UUID DEFAULT NULL,
  p_cache_ttl_seconds INTEGER DEFAULT 604800
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.durable_operation_receipts (
    actor_id, operation_id, command_name, canonical_payload_sha256, status, tx_id
  )
  VALUES (
    p_actor_id, p_operation_id, p_command, p_canonical_sha256, p_status, p_tx_id
  );

  INSERT INTO public.idempotency_records (
    actor_id, operation_id, command_name, payload_hash, status, response_json, tx_id, expires_at
  )
  VALUES (
    p_actor_id,
    p_operation_id,
    p_command,
    p_canonical_sha256,
    p_status,
    p_response,
    p_tx_id,
    now() + make_interval(secs => GREATEST(60, p_cache_ttl_seconds))
  );
END;
$$;
REVOKE ALL ON FUNCTION app_private.record_operation_receipt(UUID, UUID, TEXT, TEXT, TEXT, JSONB, UUID, INTEGER) FROM PUBLIC;

-- 3. Ledger header deferred trigger (catches 0-entry bare inserts) + immutability triggers
CREATE OR REPLACE FUNCTION app_private.enforce_balanced_tx_header()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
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
  WHERE tx_id = NEW.id;

  IF v_count < 2 OR v_debits <> v_credits OR v_debits <= 0 THEN
    RAISE EXCEPTION 'unbalanced_financial_transaction: tx=% count=% debits=% credits=%',
      NEW.id, v_count, v_debits, v_credits;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION app_private.enforce_balanced_tx_header() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER trg_enforce_tx_has_balanced_entries
AFTER INSERT ON public.financial_transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_balanced_tx_header();

CREATE OR REPLACE FUNCTION app_private.forbid_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'ledger_immutable';
END;
$$;
REVOKE ALL ON FUNCTION app_private.forbid_ledger_mutation() FROM PUBLIC;

CREATE TRIGGER trg_forbid_financial_tx_mutation
BEFORE UPDATE OR DELETE ON public.financial_transactions
FOR EACH ROW EXECUTE FUNCTION app_private.forbid_ledger_mutation();

CREATE TRIGGER trg_forbid_ledger_entry_mutation
BEFORE UPDATE OR DELETE ON public.financial_ledger_entries
FOR EACH ROW EXECUTE FUNCTION app_private.forbid_ledger_mutation();

-- 4. Lightweight PostgreSQL fixed-window per-actor rate limiting (Supabase Free friendly)
CREATE TABLE public.rate_limit_buckets (
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action_key TEXT NOT NULL CHECK (char_length(action_key) BETWEEN 3 AND 48),
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1 CHECK (hit_count >= 1),
  PRIMARY KEY (actor_id, action_key, window_start)
);
CREATE INDEX idx_rate_limit_window ON public.rate_limit_buckets (window_start);
REVOKE ALL ON TABLE public.rate_limit_buckets FROM PUBLIC, anon, authenticated;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION app_private.enforce_rate_limit(
  p_actor_id UUID,
  p_action_key TEXT,
  p_max_hits INTEGER,
  p_window_seconds INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_epoch DOUBLE PRECISION := floor(EXTRACT(EPOCH FROM v_now) / p_window_seconds) * p_window_seconds;
  v_window_start TIMESTAMPTZ := to_timestamp(v_epoch);
  v_hits INTEGER;
BEGIN
  -- Lazily prune old buckets for this actor (keeps table tiny without paid cron jobs)
  DELETE FROM public.rate_limit_buckets
  WHERE actor_id = p_actor_id
    AND action_key = p_action_key
    AND window_start < (v_now - interval '24 hours');

  INSERT INTO public.rate_limit_buckets (actor_id, action_key, window_start, hit_count)
  VALUES (p_actor_id, p_action_key, v_window_start, 1)
  ON CONFLICT (actor_id, action_key, window_start)
  DO UPDATE SET hit_count = public.rate_limit_buckets.hit_count + 1
  RETURNING hit_count INTO v_hits;

  IF v_hits > p_max_hits THEN
    RAISE EXCEPTION 'rate_limit_exceeded';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION app_private.enforce_rate_limit(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC;

-- 5. Text normalization & avatar allowlist helpers (FINDING-06)
CREATE OR REPLACE FUNCTION app_private.normalize_display_text(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT btrim(regexp_replace(normalize(COALESCE(p_raw, ''), NFKC), '\s+', ' ', 'g'));
$$;
REVOKE ALL ON FUNCTION app_private.normalize_display_text(TEXT) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.is_valid_avatar_id(p_avatar_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_avatar_id = ANY (ARRAY[
    'default_01', 'founder_01', 'founder_02', 'strategist_01',
    'ops_01', 'finance_01', 'marketing_01', 'builder_01'
  ]);
$$;
REVOKE ALL ON FUNCTION app_private.is_valid_avatar_id(TEXT) FROM PUBLIC;

-- 6. Extend profiles & companies for Phase 2.2 social/matchmaking/lifecycle
ALTER TABLE public.profiles
  ADD COLUMN play_style TEXT NOT NULL DEFAULT 'balanced' CHECK (play_style IN ('casual', 'balanced', 'active')),
  ADD COLUMN preferred_desk TEXT NOT NULL DEFAULT 'any' CHECK (preferred_desk IN ('any', 'ceo', 'operations', 'marketing', 'finance'));

ALTER TABLE public.companies
  ADD COLUMN ownership_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'es')),
  ADD COLUMN play_style TEXT NOT NULL DEFAULT 'balanced' CHECK (play_style IN ('casual', 'balanced', 'active'));

-- Update companies.status CHECK to include 'ready' and 'closed'
ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_status_check;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_status_check CHECK (
    status IN ('recruiting', 'ready', 'active', 'expanding', 'hibernating', 'dissolving', 'closed', 'archived')
  );

-- 7. Harden rpc_provision_profile & rpc_update_profile with NFKC normalization + avatar allowlist
CREATE OR REPLACE FUNCTION public.rpc_provision_profile(
  p_handle TEXT,
  p_display_name TEXT,
  p_preferred_lang TEXT DEFAULT 'en'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_handle TEXT := btrim(normalize(COALESCE(p_handle, ''), NFKC));
  v_norm TEXT := lower(btrim(normalize(COALESCE(p_handle, ''), NFKC)));
  v_display TEXT := app_private.normalize_display_text(p_display_name);
  v_lang TEXT := CASE WHEN p_preferred_lang IN ('en', 'es') THEN p_preferred_lang ELSE 'en' END;
  v_existing public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('profile_prov:' || v_uid::text, 0));

  SELECT * INTO v_existing FROM public.profiles WHERE id = v_uid;
  IF FOUND THEN
    IF v_existing.lifecycle_status <> 'active' THEN
      RAISE EXCEPTION 'account_restricted';
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'created', false,
      'id', v_existing.id,
      'handle', v_existing.handle,
      'display_name', v_existing.display_name,
      'avatar_id', v_existing.avatar_id,
      'preferred_lang', v_existing.preferred_lang,
      'play_style', v_existing.play_style,
      'preferred_desk', v_existing.preferred_desk,
      'lifecycle_status', v_existing.lifecycle_status,
      'moderation_status', v_existing.moderation_status
    );
  END IF;

  IF char_length(v_norm) < 3 OR char_length(v_norm) > 20 OR v_norm !~ '^[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'invalid_handle';
  END IF;

  IF EXISTS (SELECT 1 FROM public.reserved_handles r WHERE r.normalized_handle = v_norm) THEN
    RAISE EXCEPTION 'reserved_handle';
  END IF;

  IF char_length(v_display) < 2 OR char_length(v_display) > 32
     OR v_display ~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]' THEN
    RAISE EXCEPTION 'invalid_display_name';
  END IF;

  INSERT INTO public.profiles (id, handle, normalized_handle, display_name, preferred_lang)
  VALUES (v_uid, v_handle, v_norm, v_display, v_lang)
  RETURNING * INTO v_existing;

  INSERT INTO public.financial_accounts (owner_user_id, company_id, account_kind, balance)
  VALUES (v_uid, NULL, 'player_wallet', 0.00);

  RETURN jsonb_build_object(
    'ok', true,
    'created', true,
    'id', v_existing.id,
    'handle', v_existing.handle,
    'display_name', v_existing.display_name,
    'avatar_id', v_existing.avatar_id,
    'preferred_lang', v_existing.preferred_lang,
    'play_style', v_existing.play_style,
    'preferred_desk', v_existing.preferred_desk,
    'lifecycle_status', v_existing.lifecycle_status,
    'moderation_status', v_existing.moderation_status
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'handle_unavailable';
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_profile(
  p_display_name TEXT,
  p_avatar_id TEXT DEFAULT 'default_01',
  p_preferred_lang TEXT DEFAULT 'en'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_display TEXT := app_private.normalize_display_text(p_display_name);
  v_updated public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'profile_update', 10, 60);

  IF char_length(v_display) < 2 OR char_length(v_display) > 32
     OR v_display ~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]' THEN
    RAISE EXCEPTION 'invalid_display_name';
  END IF;
  IF NOT app_private.is_valid_avatar_id(p_avatar_id) THEN
    RAISE EXCEPTION 'invalid_avatar_id';
  END IF;

  UPDATE public.profiles
  SET display_name = v_display,
      avatar_id = p_avatar_id,
      preferred_lang = CASE WHEN p_preferred_lang IN ('en', 'es') THEN p_preferred_lang ELSE preferred_lang END,
      updated_at = now()
  WHERE id = v_uid
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_updated.id,
    'handle', v_updated.handle,
    'display_name', v_updated.display_name,
    'avatar_id', v_updated.avatar_id,
    'preferred_lang', v_updated.preferred_lang,
    'play_style', v_updated.play_style,
    'preferred_desk', v_updated.preferred_desk,
    'lifecycle_status', v_updated.lifecycle_status,
    'moderation_status', v_updated.moderation_status
  );
END;
$$;

-- 8. Harden rpc_execute_company_spend (server canonical hash + durable receipt + company status check)
CREATE OR REPLACE FUNCTION public.rpc_execute_company_spend(
  p_company_id UUID,
  p_action_code TEXT,
  p_operation_id UUID,
  p_payload_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_params JSONB;
  v_action JSONB;
  v_cost NUMERIC(24,2);
  v_rev_mult NUMERIC;
  v_opex_mult NUMERIC;
  v_cap_hours NUMERIC;
  v_settled NUMERIC(24,2);
  v_tx_id UUID;
  v_bal NUMERIC(24,2);
  v_result JSONB;
  v_replay JSONB;
  v_canonical_sha TEXT;
  v_cmd_name TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF p_company_id IS NULL THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF p_action_code IS NULL OR char_length(btrim(p_action_code)) < 1 OR char_length(p_action_code) > 48 THEN
    RAISE EXCEPTION 'unknown_action_code';
  END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  -- Authoritative server-derived canonical payload hash (client p_payload_hash is NEVER trusted!)
  v_cmd_name := 'company_spend';
  v_canonical_sha := app_private.compute_canonical_payload_hash(
    v_cmd_name,
    v_uid,
    ARRAY[p_company_id::text, p_action_code]
  );

  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, v_cmd_name, v_canonical_sha);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  -- Lock company row first (global lock order: idem advisory -> company -> economy -> accounts)
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'company_not_found';
  END IF;
  IF v_comp.status NOT IN ('recruiting', 'ready', 'active', 'expanding') THEN
    RAISE EXCEPTION 'company_not_active';
  END IF;

  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT g.params INTO v_params
  FROM public.game_config_versions g
  WHERE g.version_id = v_comp.config_version;

  v_action := v_params -> 'actions' -> p_action_code;
  IF v_action IS NULL THEN
    RAISE EXCEPTION 'unknown_action_code';
  END IF;

  v_cost := app_private.round_half_even((v_action ->> 'cost')::numeric, 2);
  v_rev_mult := COALESCE((v_action ->> 'rev_mult')::numeric, 1.0);
  v_opex_mult := COALESCE((v_action ->> 'opex_mult')::numeric, 1.0);
  v_cap_hours := COALESCE((v_params ->> 'settlement_cap_hours')::numeric, 72);

  SELECT * INTO v_econ
  FROM public.company_economy_state
  WHERE company_id = p_company_id
  FOR UPDATE;

  v_settled := app_private.settle_company_locked(p_company_id, clock_timestamp(), v_cap_hours);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'company_spend_' || p_action_code,
    v_uid,
    p_company_id,
    p_operation_id,
    v_comp.config_version,
    v_econ.operating_account_id,
    '00000000-0000-4000-a000-000000000003', -- system_expense
    v_cost
  );

  UPDATE public.company_economy_state
  SET base_hourly_revenue = app_private.round_half_even(base_hourly_revenue * v_rev_mult, 2),
      base_hourly_opex = app_private.round_half_even(base_hourly_opex * v_opex_mult, 2),
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  SELECT balance INTO v_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;

  v_result := jsonb_build_object(
    'ok', true,
    'tx_id', v_tx_id,
    'action_code', p_action_code,
    'config_version', v_comp.config_version,
    'cost_charged', to_char(v_cost, 'FM9999999999999999999990.00'),
    'settled_before_spend', to_char(v_settled, 'FM9999999999999999999990.00'),
    'operating_balance', to_char(v_bal, 'FM9999999999999999999990.00')
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, v_cmd_name, v_canonical_sha, 'completed', v_result, v_tx_id
  );

  RETURN v_result;
END;
$$;

-- 9. Harden rpc_get_operation_result (uses permanent durable_operation_receipts!)
CREATE OR REPLACE FUNCTION public.rpc_get_operation_result(p_operation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_receipt public.durable_operation_receipts%ROWTYPE;
  v_cache public.idempotency_records%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_receipt
  FROM public.durable_operation_receipts
  WHERE actor_id = v_uid AND operation_id = p_operation_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT * INTO v_cache
  FROM public.idempotency_records
  WHERE actor_id = v_uid AND operation_id = p_operation_id;

  RETURN jsonb_build_object(
    'found', true,
    'command_name', v_receipt.command_name,
    'status', v_receipt.status,
    'tx_id', v_receipt.tx_id,
    'cache_available', (v_cache.operation_id IS NOT NULL),
    'response_json', CASE WHEN v_cache.operation_id IS NOT NULL THEN v_cache.response_json ELSE NULL END
  );
END;
$$;

-- 10. Centralized locked company member join helper (reused by slot join, invite, code, matchmaking)
CREATE OR REPLACE FUNCTION app_private.add_company_member_locked(
  p_company_id UUID,
  p_user_id UUID,
  p_initial_desks TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_expected_member_count INTEGER DEFAULT NULL,
  p_expected_ownership_bps INTEGER DEFAULT NULL,
  p_require_public_recruiting BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.companies%ROWTYPE;
  v_active_companies INTEGER;
  v_max_companies INTEGER := 3;
  v_new_count INTEGER;
  v_base_bps INTEGER;
  v_rem INTEGER;
  v_idx INTEGER := 0;
  v_rec RECORD;
  v_member_bps INTEGER := 0;
BEGIN
  IF NOT app_private.is_active_account(p_user_id) THEN
    RAISE EXCEPTION 'account_restricted';
  END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  IF v_comp.status NOT IN ('recruiting', 'ready') THEN
    RAISE EXCEPTION 'company_not_joinable';
  END IF;

  IF p_require_public_recruiting AND v_comp.visibility <> 'public' THEN
    RAISE EXCEPTION 'company_private';
  END IF;

  IF v_comp.ownership_finalized THEN
    RAISE EXCEPTION 'ownership_finalized_cannot_dilute';
  END IF;

  -- Block check against any existing active member in the company
  IF EXISTS (
    SELECT 1
    FROM public.company_members cm
    JOIN public.player_blocks pb
      ON (pb.blocker_id = cm.user_id AND pb.blocked_id = p_user_id)
      OR (pb.blocker_id = p_user_id AND pb.blocked_id = cm.user_id)
    WHERE cm.company_id = p_company_id AND cm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'blocked_user';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.company_members
    WHERE company_id = p_company_id AND user_id = p_user_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'already_member';
  END IF;

  -- Serialize per-user active company count limit
  PERFORM pg_advisory_xact_lock(hashtextextended('user_comp_limit:' || p_user_id::text, 0));

  SELECT COALESCE((g.params ->> 'max_active_companies_per_player')::int, 3)
  INTO v_max_companies
  FROM public.game_config_versions g
  WHERE g.version_id = v_comp.config_version;

  SELECT COUNT(*)::int INTO v_active_companies
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = p_user_id
    AND cm.status = 'active'
    AND c.status NOT IN ('closed', 'archived');

  IF v_active_companies >= v_max_companies THEN
    RAISE EXCEPTION 'company_limit_reached';
  END IF;

  IF v_comp.member_count >= v_comp.max_members THEN
    RAISE EXCEPTION 'company_full';
  END IF;

  IF p_expected_member_count IS NOT NULL AND v_comp.member_count <> p_expected_member_count THEN
    RAISE EXCEPTION 'stale_offer';
  END IF;

  v_new_count := v_comp.member_count + 1;
  v_base_bps := 10000 / v_new_count;
  v_rem := 10000 - (v_base_bps * v_new_count);

  IF p_expected_ownership_bps IS NOT NULL AND v_base_bps <> p_expected_ownership_bps THEN
    RAISE EXCEPTION 'stale_offer';
  END IF;

  -- Upsert handles re-joining after having left during recruiting
  INSERT INTO public.company_members (company_id, user_id, ownership_bps, status, lead_desks, joined_at, last_active_at)
  VALUES (p_company_id, p_user_id, 1, 'active', COALESCE(p_initial_desks, ARRAY[]::TEXT[]), now(), now())
  ON CONFLICT (company_id, user_id)
  DO UPDATE SET status = 'active',
                ownership_bps = 1,
                lead_desks = COALESCE(p_initial_desks, ARRAY[]::TEXT[]),
                joined_at = now(),
                last_active_at = now();

  -- Deterministic equal basis-point allocation during pre-activation recruiting (sum = 10,000)
  FOR v_rec IN
    SELECT user_id FROM public.company_members
    WHERE company_id = p_company_id AND status = 'active'
    ORDER BY joined_at ASC, user_id ASC
  LOOP
    v_idx := v_idx + 1;
    UPDATE public.company_members
    SET ownership_bps = v_base_bps + CASE WHEN v_idx <= v_rem THEN 1 ELSE 0 END
    WHERE company_id = p_company_id AND user_id = v_rec.user_id;

    IF v_rec.user_id = p_user_id THEN
      v_member_bps := v_base_bps + CASE WHEN v_idx <= v_rem THEN 1 ELSE 0 END;
    END IF;
  END LOOP;

  UPDATE public.companies
  SET member_count = v_new_count,
      status = CASE WHEN v_new_count >= 2 THEN 'ready' ELSE 'recruiting' END,
      updated_at = now()
  WHERE id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'company_id', p_company_id,
    'member_count', v_new_count,
    'max_members', v_comp.max_members,
    'ownership_bps', v_member_bps,
    'company_status', CASE WHEN v_new_count >= 2 THEN 'ready' ELSE 'recruiting' END
  );
END;
$$;
REVOKE ALL ON FUNCTION app_private.add_company_member_locked(UUID, UUID, TEXT[], INTEGER, INTEGER, BOOLEAN) FROM PUBLIC;

-- Hardened rpc_join_company_slot (public recruiting only, durable receipt, canonical hash!)
CREATE OR REPLACE FUNCTION public.rpc_join_company_slot(
  p_company_id UUID,
  p_operation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'join_company_slot',
    v_uid,
    ARRAY[p_company_id::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'join_company_slot', v_canonical_sha);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'join_company', 10, 300);

  v_result := app_private.add_company_member_locked(
    p_company_id,
    v_uid,
    ARRAY[]::TEXT[],
    NULL,
    NULL,
    TRUE -- public recruiting ONLY (fixes FINDING-03!)
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'join_company_slot', v_canonical_sha, 'completed', v_result, NULL
  );

  RETURN v_result;
END;
$$;
