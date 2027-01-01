-- Phase 2.3.7 Migration 18: Two Cooperative Businesses (Café & Roastery / Tech Studio),
-- Launch Costs, Pre-Business Starter Work Order, Sector-Specific Contracts & Grandfathered 2-Company Cap.
-- Forward-only migration preserving Migrations 1-17 and all existing legacy companies/balances/histories.

-- 1. Seed version 3 authoritative configuration (keeps v1 & v2 completely intact for legacy compatibility!)
UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE AND version_id <> 3;
INSERT INTO public.game_config_versions (version_id, is_active, params)
VALUES (
  3,
  TRUE,
  '{
    "settlement_cap_hours": 72,
    "company_creation_fee": "0.00",
    "max_company_members": 4,
    "max_active_companies_per_player": 2,
    "enforce_distinct_sectors_for_new": true,
    "allowed_new_sectors": ["artisan_roastery", "tech_studio"],
    "default_auto_payout_bps": 5000,
    "auto_payout_interval_minutes": 15,
    "launch_costs": {
      "artisan_roastery": "1000.00",
      "tech_studio": "10000.00",
      "clean_manufacturing": "10000.00"
    },
    "launch_working_capital_bps": 4000,
    "launch_restricted_reserve_bps": 2000,
    "starter_work_order_reward": "500.00",
    "starter_work_order_duration_seconds": 15,
    "invitation_expiry_hours": 72,
    "invite_code_expiry_hours": 72,
    "matchmaking_expiry_hours": 48,
    "starter_founder_operating": "0.00",
    "starter_founder_restricted": "0.00",
    "reserve_min_amount": "200.00",
    "reserve_fixed_opex_hours": 6,
    "contract_daily_cap": 3,
    "contract_cancel_cooldown_hours": 2,
    "sectors": {
      "artisan_roastery": {
        "base_rev": "120.00", "base_opex": "40.00",
        "base_cap": 32, "base_demand": 26, "unit_price": "8.50", "var_cost": "3.20", "fixed_opex": "22.00"
      },
      "tech_studio": {
        "base_rev": "140.00", "base_opex": "45.00",
        "base_cap": 24, "base_demand": 18, "unit_price": "16.00", "var_cost": "3.00", "fixed_opex": "28.00"
      },
      "clean_manufacturing": {
        "base_rev": "160.00", "base_opex": "60.00",
        "base_cap": 40, "base_demand": 30, "unit_price": "10.50", "var_cost": "4.80", "fixed_opex": "48.00"
      }
    },
    "actions": {
      "capacity_upgrade_lv2": { "cost": "500.00", "rev_mult": 1.30, "opex_mult": 1.18 }
    },
    "executive_actions": {
      "ops_expand_capacity": { "desk": "operations", "budget": "ops", "base_cost": "450.00", "cost_mult": 1.55, "max_level": 10, "min_level": 1, "cap_add": 6, "xp": 25 },
      "ops_boost_efficiency": { "desk": "operations", "budget": "ops", "base_cost": "400.00", "cost_mult": 1.50, "max_level": 10, "min_level": 1, "eff_add": 7, "xp": 25 },
      "ops_improve_quality": { "desk": "operations", "budget": "ops", "base_cost": "420.00", "cost_mult": 1.50, "max_level": 10, "min_level": 1, "qual_add": 7, "xp": 25 },
      "mkt_local_campaign": { "desk": "marketing", "budget": "mkt", "cost": "220.00", "duration_hours": 6, "cooldown_hours": 4, "demand_bps": 2800, "rep_add": 2, "min_level": 1, "xp": 20 },
      "mkt_brand_campaign": { "desk": "marketing", "budget": "mkt", "cost": "520.00", "duration_hours": 12, "cooldown_hours": 8, "demand_bps": 4500, "rep_add": 5, "min_level": 2, "xp": 35 },
      "mkt_reputation_pr": { "desk": "marketing", "budget": "mkt", "base_cost": "380.00", "cost_mult": 1.50, "max_level": 10, "min_level": 1, "rep_add": 8, "xp": 25 },
      "fin_optimize_overhead": { "desk": "finance", "budget": "ceo", "base_cost": "360.00", "cost_mult": 1.55, "max_level": 8, "min_level": 1, "cost_opt_bps_add": 400, "xp": 25 },
      "fin_cost_restructure": { "desk": "finance", "budget": "ceo", "cost": "100.00", "cooldown_hours": 12, "min_level": 1, "xp": 15 },
      "ceo_focus_growth": { "desk": "ceo", "budget": "ceo", "cost": "120.00", "duration_hours": 12, "min_level": 1, "focus": "growth", "xp": 15 },
      "ceo_focus_efficiency": { "desk": "ceo", "budget": "ceo", "cost": "120.00", "duration_hours": 12, "min_level": 1, "focus": "efficiency", "xp": 15 },
      "ceo_focus_quality": { "desk": "ceo", "budget": "ceo", "cost": "120.00", "duration_hours": 12, "min_level": 1, "focus": "quality", "xp": 15 },
      "ceo_company_expansion": { "desk": "ceo", "budget": "ceo", "base_cost": "1800.00", "cost_mult": 1.90, "max_level": 5, "min_level": 2, "xp": 80 }
    }
  }'::jsonb
)
ON CONFLICT (version_id) DO UPDATE
SET is_active = TRUE, params = EXCLUDED.params;

-- 2. Pre-business paid starter work order (earns initial $500 once, linked to onboarding_funding_claims!)
CREATE TABLE IF NOT EXISTS public.player_starter_orders (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'claimed')),
  reward_amount NUMERIC(24,2) NOT NULL CHECK (reward_amount > 0),
  started_at TIMESTAMPTZ NOT NULL,
  completes_at TIMESTAMPTZ NOT NULL,
  claimed_at TIMESTAMPTZ,
  tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT
);
REVOKE ALL ON TABLE public.player_starter_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.player_starter_orders TO authenticated;
ALTER TABLE public.player_starter_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS starter_orders_select_own ON public.player_starter_orders;
CREATE POLICY starter_orders_select_own ON public.player_starter_orders
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id AND app_private.is_active_account((select auth.uid())));

CREATE OR REPLACE FUNCTION public.rpc_get_starter_work_order()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_cfg JSONB;
  v_already_claimed BOOLEAN;
  v_ord public.player_starter_orders%ROWTYPE;
  v_reward NUMERIC(24,2);
  v_dur_sec INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.is_active = TRUE LIMIT 1;
  v_reward := app_private.round_half_even(COALESCE((v_cfg ->> 'starter_work_order_reward')::numeric, 500.00), 2);
  v_dur_sec := COALESCE((v_cfg ->> 'starter_work_order_duration_seconds')::int, 15);

  SELECT EXISTS (SELECT 1 FROM public.onboarding_funding_claims WHERE user_id = v_uid)
  INTO v_already_claimed;

  SELECT * INTO v_ord FROM public.player_starter_orders WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', v_now,
    'eligible', (NOT v_already_claimed),
    'already_claimed_lifetime', v_already_claimed,
    'reward_amount', to_char(v_reward, 'FM9999999999999999999990.00'),
    'duration_seconds', v_dur_sec,
    'order', CASE WHEN v_ord.user_id IS NOT NULL THEN jsonb_build_object(
      'status', v_ord.status,
      'reward_amount', to_char(v_ord.reward_amount, 'FM9999999999999999999990.00'),
      'started_at', v_ord.started_at,
      'completes_at', v_ord.completes_at,
      'claimed_at', v_ord.claimed_at,
      'is_ready', (v_ord.status = 'in_progress' AND v_now >= v_ord.completes_at AND NOT v_already_claimed)
    ) ELSE NULL END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_start_starter_work_order()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_cfg JSONB;
  v_reward NUMERIC(24,2);
  v_dur_sec INTEGER;
  v_ord public.player_starter_orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('starter_order:' || v_uid::text, 0));

  IF EXISTS (SELECT 1 FROM public.onboarding_funding_claims WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'starter_order_already_claimed';
  END IF;

  SELECT * INTO v_ord FROM public.player_starter_orders WHERE user_id = v_uid FOR UPDATE;
  IF FOUND THEN
    IF v_ord.status = 'claimed' THEN
      RAISE EXCEPTION 'starter_order_already_claimed';
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'server_now', v_now,
      'status', v_ord.status,
      'reward_amount', to_char(v_ord.reward_amount, 'FM9999999999999999999990.00'),
      'started_at', v_ord.started_at,
      'completes_at', v_ord.completes_at,
      'is_ready', (v_now >= v_ord.completes_at)
    );
  END IF;

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.is_active = TRUE LIMIT 1;
  v_reward := app_private.round_half_even(COALESCE((v_cfg ->> 'starter_work_order_reward')::numeric, 500.00), 2);
  v_dur_sec := GREATEST(1, COALESCE((v_cfg ->> 'starter_work_order_duration_seconds')::int, 15));

  INSERT INTO public.player_starter_orders (user_id, status, reward_amount, started_at, completes_at)
  VALUES (v_uid, 'in_progress', v_reward, v_now, v_now + make_interval(secs => v_dur_sec))
  RETURNING * INTO v_ord;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', v_now,
    'status', v_ord.status,
    'reward_amount', to_char(v_ord.reward_amount, 'FM9999999999999999999990.00'),
    'started_at', v_ord.started_at,
    'completes_at', v_ord.completes_at,
    'is_ready', FALSE
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_claim_starter_work_order(p_operation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_ord public.player_starter_orders%ROWTYPE;
  v_wallet_id UUID;
  v_cfg_ver INTEGER;
  v_tx_id UUID;
  v_bal NUMERIC(24,2);
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'claim_starter_order', v_uid, ARRAY[v_uid::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'claim_starter_order', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('starter_order:' || v_uid::text, 0));

  IF EXISTS (SELECT 1 FROM public.onboarding_funding_claims WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'starter_order_already_claimed';
  END IF;

  SELECT * INTO v_ord FROM public.player_starter_orders WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_ord.status <> 'in_progress' THEN
    RAISE EXCEPTION 'starter_order_not_ready';
  END IF;
  IF v_now < v_ord.completes_at THEN
    RAISE EXCEPTION 'starter_order_not_ready';
  END IF;

  SELECT version_id INTO v_cfg_ver FROM public.game_config_versions WHERE is_active = TRUE LIMIT 1;
  SELECT id INTO v_wallet_id FROM public.financial_accounts
  WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;

  v_tx_id := app_private.post_balanced_ledger_tx(
    'starter_work_order', v_uid, NULL, p_operation_id, v_cfg_ver,
    '00000000-0000-4000-a000-000000000001', v_wallet_id, v_ord.reward_amount
  );

  INSERT INTO public.onboarding_funding_claims (user_id, tx_id, amount)
  VALUES (v_uid, v_tx_id, v_ord.reward_amount);

  UPDATE public.player_starter_orders
  SET status = 'claimed', claimed_at = v_now, tx_id = v_tx_id
  WHERE user_id = v_uid;

  SELECT balance INTO v_bal FROM public.financial_accounts WHERE id = v_wallet_id;

  v_result := jsonb_build_object(
    'ok', true,
    'tx_id', v_tx_id,
    'reward_amount', to_char(v_ord.reward_amount, 'FM9999999999999999999990.00'),
    'wallet_balance', to_char(v_bal, 'FM9999999999999999999990.00')
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'claim_starter_order', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 3. Helper: exact-cent launch cost split across active members (largest remainder -> deterministic tie-break)
CREATE OR REPLACE FUNCTION app_private.compute_launch_cost_shares(
  p_company_id UUID,
  p_total_cost NUMERIC
)
RETURNS TABLE (
  user_id UUID,
  wallet_id UUID,
  wallet_balance NUMERIC(24,2),
  ownership_bps INTEGER,
  share_cents BIGINT,
  share_amount NUMERIC(24,2),
  ready BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total_cents BIGINT := (app_private.round_half_even(GREATEST(0, COALESCE(p_total_cost, 0)), 2) * 100)::bigint;
  v_allocated_cents BIGINT := 0;
  v_rem_cents BIGINT := 0;
  v_row RECORD;
  v_idx INTEGER := 0;
  v_final_cents BIGINT;
BEGIN
  IF v_total_cents <= 0 THEN
    FOR v_row IN
      SELECT cm.user_id, fa.id AS wallet_id, fa.balance, cm.ownership_bps
      FROM public.company_members cm
      JOIN public.financial_accounts fa ON fa.owner_user_id = cm.user_id AND fa.account_kind = 'player_wallet'
      WHERE cm.company_id = p_company_id AND cm.status = 'active'
      ORDER BY cm.joined_at ASC, cm.user_id ASC
    LOOP
      user_id := v_row.user_id;
      wallet_id := v_row.wallet_id;
      wallet_balance := v_row.balance;
      ownership_bps := v_row.ownership_bps;
      share_cents := 0;
      share_amount := 0.00;
      ready := TRUE;
      RETURN NEXT;
    END LOOP;
    RETURN;
  END IF;

  SELECT COALESCE(SUM(floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)::bigint), 0)::bigint
  INTO v_allocated_cents
  FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.status = 'active';
  v_rem_cents := v_total_cents - v_allocated_cents;

  FOR v_row IN
    WITH base AS (
      SELECT
        cm.user_id,
        fa.id AS wallet_id,
        fa.balance,
        cm.ownership_bps,
        cm.joined_at,
        floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)::bigint AS base_cents,
        ((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)
          - floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0) AS frac
      FROM public.company_members cm
      JOIN public.financial_accounts fa ON fa.owner_user_id = cm.user_id AND fa.account_kind = 'player_wallet'
      WHERE cm.company_id = p_company_id AND cm.status = 'active'
    )
    SELECT * FROM base
    ORDER BY frac DESC, ownership_bps DESC, joined_at ASC, user_id ASC
  LOOP
    v_idx := v_idx + 1;
    v_final_cents := v_row.base_cents + CASE WHEN v_idx <= v_rem_cents THEN 1 ELSE 0 END;
    user_id := v_row.user_id;
    wallet_id := v_row.wallet_id;
    wallet_balance := v_row.balance;
    ownership_bps := v_row.ownership_bps;
    share_cents := v_final_cents;
    share_amount := round(v_final_cents::numeric / 100.0, 2);
    ready := (v_row.balance >= round(v_final_cents::numeric / 100.0, 2));
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_launch_cost_shares(UUID, NUMERIC) FROM PUBLIC;

-- 4. Update activation fingerprint so changing launch cost or default payout policy invalidates consents!
CREATE OR REPLACE FUNCTION app_private.compute_activation_fingerprint(p_company_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.companies%ROWTYPE;
  v_cfg JSONB;
  v_members_text TEXT;
  v_launch_cost NUMERIC(24,2) := 0.00;
  v_default_payout_bps INTEGER := 0;
BEGIN
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  SELECT COALESCE(string_agg(
    cm.user_id::text || ':' || cm.ownership_bps::text || ':' ||
    COALESCE((SELECT string_agg(d, ',' ORDER BY d) FROM unnest(cm.lead_desks) AS d), ''),
    '|' ORDER BY cm.user_id ASC
  ), '')
  INTO v_members_text
  FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.status = 'active';

  -- Preserve exact v1/v2 fingerprint format for legacy drafts
  IF v_comp.config_version < 3 THEN
    RETURN encode(sha256(convert_to(
      'act_v1|' || v_comp.id::text || '|' || v_comp.sector_id || '|' || v_comp.visibility
      || '|' || v_comp.max_members::text || '|' || v_comp.member_count::text
      || '|' || v_comp.config_version::text || '|' || v_members_text,
      'UTF8'
    )), 'hex');
  END IF;

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_launch_cost := app_private.round_half_even(COALESCE((v_cfg -> 'launch_costs' ->> v_comp.sector_id)::numeric, 0.00), 2);
  v_default_payout_bps := COALESCE((v_cfg ->> 'default_auto_payout_bps')::int, 5000);

  RETURN encode(sha256(convert_to(
    'act_v2|' || v_comp.id::text || '|' || v_comp.sector_id || '|' || v_comp.visibility
    || '|' || v_comp.max_members::text || '|' || v_comp.member_count::text
    || '|' || v_comp.config_version::text
    || '|' || to_char(v_launch_cost, 'FM9999999999999999999990.00')
    || '|' || v_default_payout_bps::text
    || '|' || v_members_text,
    'UTF8'
  )), 'hex');
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_activation_fingerprint(UUID) FROM PUBLIC;

-- 5. Enforce catalog restriction & grandfathered 2-company cap on new creations/joins/discovery/matchmaking
CREATE OR REPLACE FUNCTION public.rpc_create_company(
  p_name TEXT,
  p_sector_id TEXT,
  p_visibility TEXT DEFAULT 'private',
  p_max_members INTEGER DEFAULT 4,
  p_preferred_lang TEXT DEFAULT 'en',
  p_play_style TEXT DEFAULT 'balanced',
  p_operation_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := app_private.normalize_display_text(p_name);
  v_norm_name TEXT := lower(app_private.normalize_display_text(p_name));
  v_vis TEXT := CASE WHEN p_visibility = 'public' THEN 'public' ELSE 'private' END;
  v_lang TEXT := CASE WHEN p_preferred_lang = 'es' THEN 'es' ELSE 'en' END;
  v_style TEXT := CASE WHEN p_play_style IN ('casual', 'balanced', 'active') THEN p_play_style ELSE 'balanced' END;
  v_cfg public.game_config_versions%ROWTYPE;
  v_max_companies INTEGER;
  v_active_companies INTEGER;
  v_fee NUMERIC(24,2);
  v_base_rev NUMERIC(24,2);
  v_base_opex NUMERIC(24,2);
  v_comp_id UUID := gen_random_uuid();
  v_op_acc_id UUID := gen_random_uuid();
  v_res_acc_id UUID := gen_random_uuid();
  v_wallet_id UUID;
  v_tx_id UUID := NULL;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  IF p_sector_id NOT IN ('tech_studio', 'artisan_roastery', 'clean_manufacturing') THEN
    RAISE EXCEPTION 'invalid_sector';
  END IF;
  IF p_max_members IS NULL OR p_max_members < 2 OR p_max_members > 4 THEN
    RAISE EXCEPTION 'invalid_capacity';
  END IF;
  IF char_length(v_name) < 3 OR char_length(v_name) > 40
     OR v_name ~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]'
     OR v_name ~ '[<>]' THEN
    RAISE EXCEPTION 'invalid_company_name';
  END IF;
  IF EXISTS (SELECT 1 FROM public.reserved_handles r WHERE r.normalized_handle = replace(v_norm_name, ' ', '_')) THEN
    RAISE EXCEPTION 'reserved_company_name';
  END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'create_company', v_uid,
    ARRAY[v_norm_name, p_sector_id, v_vis, p_max_members::text, v_lang, v_style]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'create_company', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'create_company', 5, 300);
  PERFORM pg_advisory_xact_lock(hashtextextended('user_comp_limit:' || v_uid::text, 0));

  SELECT * INTO v_cfg FROM public.game_config_versions WHERE is_active = TRUE LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'config_unavailable'; END IF;

  -- Catalog restriction for new creations (legacy existing companies remain completely intact!)
  IF v_cfg.params ? 'allowed_new_sectors' AND NOT (v_cfg.params -> 'allowed_new_sectors' ? p_sector_id) THEN
    RAISE EXCEPTION 'sector_not_available_for_new';
  END IF;

  v_max_companies := COALESCE((v_cfg.params ->> 'max_active_companies_per_player')::int, 2);
  SELECT COUNT(*)::int INTO v_active_companies
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.status = 'active'
    AND c.status NOT IN ('closed', 'archived');

  IF v_active_companies >= v_max_companies THEN
    RAISE EXCEPTION 'company_limit_reached';
  END IF;

  IF COALESCE((v_cfg.params ->> 'enforce_distinct_sectors_for_new')::boolean, FALSE) THEN
    IF EXISTS (
      SELECT 1 FROM public.company_members cm
      JOIN public.companies c ON c.id = cm.company_id
      WHERE cm.user_id = v_uid
        AND cm.status = 'active'
        AND c.status NOT IN ('closed', 'archived')
        AND c.sector_id = p_sector_id
    ) THEN
      RAISE EXCEPTION 'duplicate_sector_not_allowed';
    END IF;
  END IF;

  v_fee := app_private.round_half_even(COALESCE((v_cfg.params ->> 'company_creation_fee')::numeric, 0.00), 2);
  v_base_rev := app_private.round_half_even(COALESCE((v_cfg.params -> 'sectors' -> p_sector_id ->> 'base_rev')::numeric, 120.00), 2);
  v_base_opex := app_private.round_half_even(COALESCE((v_cfg.params -> 'sectors' -> p_sector_id ->> 'base_opex')::numeric, 40.00), 2);

  INSERT INTO public.companies (
    id, name, normalized_name, sector_id, visibility, status, max_members, member_count,
    config_version, created_by, ownership_finalized, preferred_lang, play_style
  ) VALUES (
    v_comp_id, v_name, v_norm_name, p_sector_id, v_vis, 'recruiting', p_max_members, 1,
    v_cfg.version_id, v_uid, FALSE, v_lang, v_style
  );

  INSERT INTO public.company_members (company_id, user_id, ownership_bps, status, lead_desks)
  VALUES (v_comp_id, v_uid, 10000, 'active', ARRAY['ceo']::TEXT[]);

  INSERT INTO public.financial_accounts (id, owner_user_id, company_id, account_kind, balance)
  VALUES
    (v_op_acc_id, NULL, v_comp_id, 'company_operating', 0.00),
    (v_res_acc_id, NULL, v_comp_id, 'company_restricted_capital', 0.00);

  INSERT INTO public.company_economy_state (
    company_id, operating_account_id, restricted_capital_account_id,
    base_hourly_revenue, base_hourly_opex
  ) VALUES (v_comp_id, v_op_acc_id, v_res_acc_id, v_base_rev, v_base_opex);

  IF v_fee > 0 THEN
    SELECT id INTO v_wallet_id FROM public.financial_accounts
    WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';
    v_tx_id := app_private.post_balanced_ledger_tx(
      'company_creation_fee', v_uid, v_comp_id, p_operation_id, v_cfg.version_id,
      v_wallet_id, '00000000-0000-4000-a000-000000000003', v_fee
    );
  END IF;

  PERFORM app_private.log_company_activity(
    v_comp_id, v_uid, 'company_created',
    jsonb_build_object('sector_id', p_sector_id, 'max_members', p_max_members)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', v_comp_id,
    'name', v_name,
    'sector_id', p_sector_id,
    'visibility', v_vis,
    'status', 'recruiting',
    'member_count', 1,
    'max_members', p_max_members,
    'ownership_bps', 10000,
    'creation_fee_charged', to_char(v_fee, 'FM9999999999999999999990.00'),
    'tx_id', v_tx_id
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'create_company', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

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
  v_active_cfg JSONB;
  v_active_companies INTEGER;
  v_max_companies INTEGER := 2;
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
  IF v_comp.status NOT IN ('recruiting', 'ready') THEN RAISE EXCEPTION 'company_not_joinable'; END IF;
  IF p_require_public_recruiting AND v_comp.visibility <> 'public' THEN RAISE EXCEPTION 'company_private'; END IF;
  IF v_comp.ownership_finalized THEN RAISE EXCEPTION 'ownership_finalized_cannot_dilute'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.company_members cm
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

  PERFORM pg_advisory_xact_lock(hashtextextended('user_comp_limit:' || p_user_id::text, 0));

  -- Check active global config for new joins (grandfathers existing memberships!)
  SELECT g.params INTO v_active_cfg FROM public.game_config_versions g WHERE g.is_active = TRUE LIMIT 1;
  v_max_companies := COALESCE((v_active_cfg ->> 'max_active_companies_per_player')::int, 2);

  SELECT COUNT(*)::int INTO v_active_companies
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = p_user_id
    AND cm.status = 'active'
    AND c.status NOT IN ('closed', 'archived');

  IF v_active_companies >= v_max_companies THEN
    RAISE EXCEPTION 'company_limit_reached';
  END IF;

  IF COALESCE((v_active_cfg ->> 'enforce_distinct_sectors_for_new')::boolean, FALSE) THEN
    IF EXISTS (
      SELECT 1 FROM public.company_members cm
      JOIN public.companies c ON c.id = cm.company_id
      WHERE cm.user_id = p_user_id
        AND cm.status = 'active'
        AND c.status NOT IN ('closed', 'archived')
        AND c.sector_id = v_comp.sector_id
    ) THEN
      RAISE EXCEPTION 'duplicate_sector_not_allowed';
    END IF;
  END IF;

  IF v_comp.member_count >= v_comp.max_members THEN RAISE EXCEPTION 'company_full'; END IF;
  IF p_expected_member_count IS NOT NULL AND v_comp.member_count <> p_expected_member_count THEN
    RAISE EXCEPTION 'stale_offer';
  END IF;

  v_new_count := v_comp.member_count + 1;
  v_base_bps := 10000 / v_new_count;
  v_rem := 10000 - (v_base_bps * v_new_count);

  IF p_expected_ownership_bps IS NOT NULL AND v_base_bps <> p_expected_ownership_bps THEN
    RAISE EXCEPTION 'stale_offer';
  END IF;

  INSERT INTO public.company_members (company_id, user_id, ownership_bps, status, lead_desks, joined_at, last_active_at)
  VALUES (p_company_id, p_user_id, 1, 'active', COALESCE(p_initial_desks, ARRAY[]::TEXT[]), now(), now())
  ON CONFLICT (company_id, user_id)
  DO UPDATE SET status = 'active',
                ownership_bps = 1,
                lead_desks = COALESCE(p_initial_desks, ARRAY[]::TEXT[]),
                joined_at = now(),
                last_active_at = now();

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

CREATE OR REPLACE FUNCTION public.rpc_discover_companies(
  p_sector_id TEXT DEFAULT 'any',
  p_preferred_lang TEXT DEFAULT 'any',
  p_play_style TEXT DEFAULT 'any',
  p_limit INTEGER DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 15), 1), 20);
  v_cfg JSONB;
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.is_active = TRUE LIMIT 1;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'sector_id', c.sector_id,
      'status', c.status,
      'member_count', c.member_count,
      'max_members', c.max_members,
      'preferred_lang', c.preferred_lang,
      'play_style', c.play_style,
      'created_at', c.created_at
    ) AS item
    FROM public.companies c
    WHERE c.visibility = 'public'
      AND c.status IN ('recruiting', 'ready')
      AND c.member_count < c.max_members
      AND NOT c.ownership_finalized
      AND (NOT (v_cfg ? 'allowed_new_sectors') OR (v_cfg -> 'allowed_new_sectors' ? c.sector_id))
      AND (p_sector_id = 'any' OR c.sector_id = p_sector_id)
      AND (p_preferred_lang = 'any' OR c.preferred_lang = p_preferred_lang)
      AND (p_play_style = 'any' OR c.play_style = p_play_style)
      AND NOT EXISTS (
        SELECT 1 FROM public.company_members cm
        WHERE cm.company_id = c.id AND cm.user_id = v_uid AND cm.status = 'active'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.company_members cm
        WHERE cm.company_id = c.id AND cm.status = 'active'
          AND app_private.are_blocked(v_uid, cm.user_id)
      )
    ORDER BY (c.max_members - c.member_count) ASC, c.created_at DESC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object('ok', true, 'companies', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_start_matchmaking(
  p_preferred_sector TEXT DEFAULT 'any',
  p_preferred_desk TEXT DEFAULT 'any',
  p_preferred_size INTEGER DEFAULT 4,
  p_preferred_lang TEXT DEFAULT 'en',
  p_play_style TEXT DEFAULT 'balanced'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg JSONB;
  v_sector TEXT := CASE WHEN p_preferred_sector IN ('any', 'tech_studio', 'artisan_roastery') THEN p_preferred_sector ELSE 'any' END;
  v_desk TEXT := CASE WHEN p_preferred_desk IN ('any', 'ceo', 'operations', 'marketing', 'finance') THEN p_preferred_desk ELSE 'any' END;
  v_size INTEGER := LEAST(GREATEST(COALESCE(p_preferred_size, 4), 2), 4);
  v_lang TEXT := CASE WHEN p_preferred_lang IN ('en', 'es', 'any') THEN p_preferred_lang ELSE 'en' END;
  v_style TEXT := CASE WHEN p_play_style IN ('casual', 'balanced', 'active') THEN p_play_style ELSE 'balanced' END;
  v_match RECORD;
  v_req public.matchmaking_requests%ROWTYPE;
  v_exp_hours INTEGER := 48;
  v_found BOOLEAN := FALSE;
  v_bps INTEGER := NULL;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  PERFORM app_private.enforce_rate_limit(v_uid, 'matchmaking', 10, 300);

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.is_active = TRUE LIMIT 1;

  UPDATE public.matchmaking_requests
  SET status = 'expired', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available') AND expires_at <= now();

  UPDATE public.matchmaking_requests
  SET status = 'cancelled', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available');

  SELECT
    c.id AS company_id,
    c.name AS company_name,
    c.sector_id,
    c.member_count,
    c.max_members,
    (
      CASE WHEN v_sector = 'any' OR c.sector_id = v_sector THEN 35 ELSE 0 END +
      CASE WHEN v_lang = 'any' OR c.preferred_lang = v_lang THEN 30 ELSE 0 END +
      CASE WHEN c.play_style = v_style THEN 20 ELSE 5 END +
      CASE WHEN c.max_members = v_size THEN 15 ELSE 5 END
    )::int AS score
  INTO v_match
  FROM public.companies c
  WHERE c.visibility = 'public'
    AND c.status IN ('recruiting', 'ready')
    AND c.member_count < c.max_members
    AND NOT c.ownership_finalized
    AND (NOT (v_cfg ? 'allowed_new_sectors') OR (v_cfg -> 'allowed_new_sectors' ? c.sector_id))
    AND NOT EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = c.id AND cm.user_id = v_uid AND cm.status = 'active'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = c.id AND cm.status = 'active'
        AND app_private.are_blocked(v_uid, cm.user_id)
    )
  ORDER BY score DESC, (c.max_members - c.member_count) ASC, c.created_at ASC, c.id ASC
  LIMIT 1;

  IF FOUND THEN
    v_found := TRUE;
    v_bps := 10000 / (v_match.member_count + 1);
  END IF;

  INSERT INTO public.matchmaking_requests (
    user_id, preferred_sector, preferred_desk, preferred_size, preferred_lang, play_style,
    status, proposed_company_id, proposed_member_count, proposed_ownership_bps, compatibility_score,
    expires_at
  ) VALUES (
    v_uid, v_sector, v_desk, v_size, v_lang, v_style,
    CASE WHEN v_found THEN 'proposal_available' ELSE 'searching' END,
    CASE WHEN v_found THEN v_match.company_id ELSE NULL END,
    CASE WHEN v_found THEN v_match.member_count ELSE NULL END,
    v_bps,
    CASE WHEN v_found THEN v_match.score ELSE NULL END,
    now() + make_interval(hours => v_exp_hours)
  )
  RETURNING * INTO v_req;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'status', v_req.status,
    'expires_at', v_req.expires_at,
    'proposal', CASE WHEN v_found THEN jsonb_build_object(
      'company_id', v_match.company_id,
      'company_name', v_match.company_name,
      'sector_id', v_match.sector_id,
      'member_count', v_match.member_count,
      'max_members', v_match.max_members,
      'offered_ownership_bps', v_bps,
      'compatibility_score', v_match.score
    ) ELSE NULL END
  );
END;
$$;

-- 6. Atomic activation charging agreed launch costs once (v3+) while preserving legacy v2 behavior!
CREATE OR REPLACE FUNCTION public.rpc_activate_company(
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
  v_now TIMESTAMPTZ := clock_timestamp();
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_fp TEXT;
  v_bps_sum INTEGER;
  v_accepted_count INTEGER;
  v_member RECORD;
  v_grant_op NUMERIC(24,2);
  v_grant_res NUMERIC(24,2);
  v_funded_op NUMERIC(24,2) := 0.00;
  v_funded_res NUMERIC(24,2) := 0.00;
  v_launch_cost NUMERIC(24,2) := 0.00;
  v_wc_bps INTEGER;
  v_res_bps INTEGER;
  v_setup_cost NUMERIC(24,2) := 0.00;
  v_default_payout_bps INTEGER := 5000;
  v_auto_interval_min INTEGER := 15;
  v_entries JSONB := '[]'::jsonb;
  v_tx_id UUID := NULL;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'activate_company', v_uid, ARRAY[p_company_id::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'activate_company', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_comp.status <> 'ready' THEN RAISE EXCEPTION 'company_not_ready'; END IF;
  IF v_comp.member_count < 2 OR v_comp.member_count > v_comp.max_members THEN
    RAISE EXCEPTION 'invalid_capacity';
  END IF;

  SELECT COALESCE(SUM(ownership_bps), 0)::int INTO v_bps_sum
  FROM public.company_members WHERE company_id = p_company_id AND status = 'active';
  IF v_bps_sum <> 10000 THEN RAISE EXCEPTION 'ownership_invariant_violation'; END IF;

  v_fp := app_private.compute_activation_fingerprint(p_company_id);
  SELECT COUNT(*)::int INTO v_accepted_count
  FROM public.company_activation_consents c
  JOIN public.company_members cm ON cm.company_id = c.company_id AND cm.user_id = c.user_id
  WHERE c.company_id = p_company_id AND cm.status = 'active' AND c.config_fingerprint = v_fp;
  IF v_accepted_count < v_comp.member_count THEN
    RAISE EXCEPTION 'activation_consent_incomplete';
  END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;

  IF v_comp.config_version >= 3 THEN
    v_launch_cost := app_private.round_half_even(COALESCE((v_cfg -> 'launch_costs' ->> v_comp.sector_id)::numeric, 1000.00), 2);
    v_wc_bps := COALESCE((v_cfg ->> 'launch_working_capital_bps')::int, 4000);
    v_res_bps := COALESCE((v_cfg ->> 'launch_restricted_reserve_bps')::int, 2000);
    v_default_payout_bps := COALESCE((v_cfg ->> 'default_auto_payout_bps')::int, 5000);
    v_auto_interval_min := COALESCE((v_cfg ->> 'auto_payout_interval_minutes')::int, 15);

    v_funded_op := app_private.round_half_even(v_launch_cost * (v_wc_bps::numeric / 10000.0), 2);
    v_funded_res := app_private.round_half_even(v_launch_cost * (v_res_bps::numeric / 10000.0), 2);
    v_setup_cost := GREATEST(0.00, v_launch_cost - v_funded_op - v_funded_res);

    -- Check all founders can pay WITHOUT leaking individual partner balances!
    FOR v_member IN
      SELECT * FROM app_private.compute_launch_cost_shares(p_company_id, v_launch_cost)
    LOOP
      IF NOT v_member.ready THEN
        RAISE EXCEPTION 'partner_insufficient_funds';
      END IF;
      IF v_member.share_cents > 0 THEN
        v_entries := v_entries || jsonb_build_array(
          jsonb_build_object(
            'account_id', v_member.wallet_id,
            'direction', 'debit',
            'amount', to_char(v_member.share_amount, 'FM9999999999999999999990.00')
          )
        );
      END IF;
    END LOOP;

    IF v_funded_op > 0 THEN
      v_entries := v_entries || jsonb_build_array(
        jsonb_build_object('account_id', v_econ.operating_account_id, 'direction', 'credit', 'amount', to_char(v_funded_op, 'FM9999999999999999999990.00'))
      );
    END IF;
    IF v_funded_res > 0 THEN
      v_entries := v_entries || jsonb_build_array(
        jsonb_build_object('account_id', v_econ.restricted_capital_account_id, 'direction', 'credit', 'amount', to_char(v_funded_res, 'FM9999999999999999999990.00'))
      );
    END IF;
    IF v_setup_cost > 0 THEN
      v_entries := v_entries || jsonb_build_array(
        jsonb_build_object('account_id', '00000000-0000-4000-a000-000000000003', 'direction', 'credit', 'amount', to_char(v_setup_cost, 'FM9999999999999999999990.00'))
      );
    END IF;

    v_tx_id := app_private.post_multi_entry_ledger_tx(
      'company_launch_capital', v_uid, p_company_id, p_operation_id, v_comp.config_version, v_entries
    );
  ELSE
    -- Legacy v2 one-time lifetime starter grant path (preserved untouched for backward compatibility)
    v_grant_op := app_private.round_half_even(COALESCE((v_cfg ->> 'starter_founder_operating')::numeric, 1000.00), 2);
    v_grant_res := app_private.round_half_even(COALESCE((v_cfg ->> 'starter_founder_restricted')::numeric, 1500.00), 2);
    v_default_payout_bps := 0;

    FOR v_member IN
      SELECT user_id FROM public.company_members
      WHERE company_id = p_company_id AND status = 'active'
      ORDER BY user_id ASC
    LOOP
      IF NOT EXISTS (SELECT 1 FROM public.onboarding_funding_claims WHERE user_id = v_member.user_id) THEN
        v_tx_id := app_private.post_multi_entry_ledger_tx(
          'activation_starter_capital',
          v_member.user_id,
          p_company_id,
          NULL,
          v_comp.config_version,
          jsonb_build_array(
            jsonb_build_object('account_id', '00000000-0000-4000-a000-000000000001', 'direction', 'debit', 'amount', (v_grant_op + v_grant_res)::text),
            jsonb_build_object('account_id', v_econ.operating_account_id, 'direction', 'credit', 'amount', v_grant_op::text),
            jsonb_build_object('account_id', v_econ.restricted_capital_account_id, 'direction', 'credit', 'amount', v_grant_res::text)
          )
        );
        INSERT INTO public.onboarding_funding_claims (user_id, tx_id, amount)
        VALUES (v_member.user_id, v_tx_id, v_grant_op + v_grant_res);
        v_funded_op := v_funded_op + v_grant_op;
        v_funded_res := v_funded_res + v_grant_res;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.companies
  SET status = 'active',
      ownership_finalized = TRUE,
      updated_at = v_now
  WHERE id = p_company_id;

  UPDATE public.company_economy_state
  SET sim_version = 2,
      capacity_units = COALESCE((v_sector_cfg ->> 'base_cap')::numeric, 24.00),
      base_demand_units = COALESCE((v_sector_cfg ->> 'base_demand')::numeric, 18.00),
      last_settled_at = v_now,
      settlement_remainder = 0,
      auto_payout_bps = v_default_payout_bps,
      auto_payout_interval_minutes = v_auto_interval_min,
      last_auto_payout_at = CASE WHEN v_default_payout_bps > 0 THEN v_now ELSE NULL END,
      auto_payout_profit_watermark = 0.00,
      auto_payout_carry = 0,
      auto_payout_cycle_count = 0,
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  UPDATE public.company_invitations SET status = 'cancelled', responded_at = v_now
  WHERE company_id = p_company_id AND status = 'pending';
  UPDATE public.company_invite_codes SET status = 'revoked'
  WHERE company_id = p_company_id AND status = 'active';

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'company_activated',
    jsonb_build_object(
      'launch_cost_total', to_char(v_launch_cost, 'FM9999999999999999999990.00'),
      'operating_funded', to_char(v_funded_op, 'FM9999999999999999999990.00'),
      'restricted_funded', to_char(v_funded_res, 'FM9999999999999999999990.00'),
      'auto_payout_bps', v_default_payout_bps
    )
  );

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', p_company_id,
    'status', 'active',
    'ownership_finalized', true,
    'launch_cost_total', to_char(v_launch_cost, 'FM9999999999999999999990.00'),
    'operating_funded', to_char(v_funded_op, 'FM9999999999999999999990.00'),
    'restricted_funded', to_char(v_funded_res, 'FM9999999999999999999990.00'),
    'auto_payout_bps', v_default_payout_bps,
    'tx_id', v_tx_id
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'activate_company', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 7. Enrich rpc_get_company_business_overview with launch cost consent info (ZERO partner balance exposure!)
CREATE OR REPLACE FUNCTION public.rpc_get_company_business_overview(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_proj JSONB;
  v_fp TEXT;
  v_accepted_ids JSONB;
  v_proposals JSONB;
  v_action_states JSONB;
  v_my_bps INTEGER := 0;
  v_eff_dist NUMERIC(24,2);
  v_eff_cash NUMERIC(24,2);
  v_previews JSONB := '[]'::jsonb;
  v_pct INTEGER;
  v_p_amt NUMERIC(24,2);
  v_my_amt NUMERIC(24,2);
  v_launch_cost NUMERIC(24,2) := 0.00;
  v_my_launch_share NUMERIC(24,2) := 0.00;
  v_default_payout_bps INTEGER := 0;
  v_wc_funded NUMERIC(24,2) := 0.00;
  v_res_funded NUMERIC(24,2) := 0.00;
  v_funding_ready JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  SELECT ownership_bps INTO v_my_bps FROM public.company_members
  WHERE company_id = p_company_id AND user_id = v_uid AND status = 'active';

  v_proj := app_private.project_company_state_at(p_company_id, v_now);
  v_action_states := app_private.compute_company_action_states(p_company_id, v_uid, v_now, v_proj);

  v_eff_dist := (v_proj ->> 'effective_distributable_earnings')::numeric;
  v_eff_cash := (v_proj ->> 'effective_operating_balance')::numeric;

  FOREACH v_pct IN ARRAY ARRAY[25, 50, 100] LOOP
    v_p_amt := app_private.round_half_even(v_eff_dist * (v_pct::numeric / 100.0), 2);
    SELECT COALESCE(share_amount, 0.00) INTO v_my_amt
    FROM app_private.compute_dividend_allocation(p_company_id, v_p_amt, 0)
    WHERE user_id = v_uid;
    v_previews := v_previews || jsonb_build_array(jsonb_build_object(
      'pct', v_pct,
      'total_amount', to_char(v_p_amt, 'FM9999999999999999999990.00'),
      'my_amount', to_char(COALESCE(v_my_amt, 0.00), 'FM9999999999999999999990.00'),
      'remaining_cash', to_char(GREATEST(0.00, v_eff_cash - v_p_amt), 'FM9999999999999999999990.00')
    ));
  END LOOP;

  IF v_comp.config_version >= 3 THEN
    v_launch_cost := app_private.round_half_even(COALESCE((v_cfg -> 'launch_costs' ->> v_comp.sector_id)::numeric, 0.00), 2);
    v_default_payout_bps := COALESCE((v_cfg ->> 'default_auto_payout_bps')::int, 5000);
    v_wc_funded := app_private.round_half_even(v_launch_cost * (COALESCE((v_cfg ->> 'launch_working_capital_bps')::int, 4000)::numeric / 10000.0), 2);
    v_res_funded := app_private.round_half_even(v_launch_cost * (COALESCE((v_cfg ->> 'launch_restricted_reserve_bps')::int, 2000)::numeric / 10000.0), 2);
    SELECT COALESCE(share_amount, 0.00) INTO v_my_launch_share
    FROM app_private.compute_launch_cost_shares(p_company_id, v_launch_cost)
    WHERE user_id = v_uid;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'ready', s.ready)), '[]'::jsonb)
    INTO v_funding_ready
    FROM app_private.compute_launch_cost_shares(p_company_id, v_launch_cost) s;
  ELSE
    SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', cm.user_id, 'ready', TRUE)), '[]'::jsonb)
    INTO v_funding_ready
    FROM public.company_members cm
    WHERE cm.company_id = p_company_id AND cm.status = 'active';
  END IF;

  v_fp := app_private.compute_activation_fingerprint(p_company_id);
  SELECT COALESCE(jsonb_agg(c.user_id), '[]'::jsonb) INTO v_accepted_ids
  FROM public.company_activation_consents c
  JOIN public.company_members cm ON cm.company_id = c.company_id AND cm.user_id = c.user_id
  WHERE c.company_id = p_company_id AND cm.status = 'active' AND c.config_fingerprint = v_fp;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_proposals
  FROM (
    SELECT jsonb_build_object(
      'id', p.id,
      'proposal_type', p.proposal_type,
      'payload', p.payload,
      'status', p.status,
      'required_bps', p.required_bps,
      'required_voters', p.required_voters,
      'expires_at', p.expires_at,
      'executed_at', p.executed_at,
      'yes_bps', COALESCE((SELECT SUM(v.ownership_bps_snapshot) FROM public.company_proposal_votes v WHERE v.proposal_id = p.id AND v.vote), 0),
      'yes_voters', COALESCE((SELECT COUNT(*) FROM public.company_proposal_votes v WHERE v.proposal_id = p.id AND v.vote), 0),
      'my_vote', (SELECT v.vote FROM public.company_proposal_votes v WHERE v.proposal_id = p.id AND v.voter_id = v_uid)
    ) AS item
    FROM public.company_proposals p
    WHERE p.company_id = p_company_id
    ORDER BY p.created_at DESC LIMIT 20
  ) s;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', v_proj -> 'server_now',
    'state_version', v_proj -> 'state_version',
    'last_settled_at', v_proj -> 'last_settled_at',
    'next_rate_change_at', v_proj -> 'next_rate_change_at',
    'cap_ends_at', v_proj -> 'cap_ends_at',
    'config_version', v_comp.config_version,
    'sim_version', v_econ.sim_version,
    'company_level', v_econ.company_level,
    'company_xp', v_econ.company_xp,
    'expansion_tier', v_econ.expansion_tier,
    'distress_mode', COALESCE((v_proj ->> 'effective_distress')::boolean, v_econ.distress_mode),
    'strategic_focus', CASE WHEN COALESCE((v_proj ->> 'focus_active_now')::boolean, FALSE) THEN v_econ.strategic_focus ELSE 'balanced' END,
    'strategic_focus_ends_at', CASE WHEN COALESCE((v_proj ->> 'focus_active_now')::boolean, FALSE) THEN v_econ.strategic_focus_ends_at ELSE NULL END,
    'active_campaign_code', CASE WHEN COALESCE((v_proj ->> 'mkt_active_now')::boolean, FALSE) THEN v_econ.active_campaign_code ELSE NULL END,
    'marketing_ends_at', CASE WHEN COALESCE((v_proj ->> 'mkt_active_now')::boolean, FALSE) THEN v_econ.marketing_ends_at ELSE NULL END,
    'campaign_cooldown_until', CASE WHEN v_econ.campaign_cooldown_until IS NOT NULL AND v_econ.campaign_cooldown_until > v_now THEN v_econ.campaign_cooldown_until ELSE NULL END,
    'base_capacity_units', v_proj -> 'base_capacity_units',
    'permanent_capacity_units', v_proj -> 'permanent_capacity_units',
    'capacity_units', v_proj -> 'effective_capacity',
    'effective_demand', v_proj -> 'effective_demand',
    'fulfilled_units', v_proj -> 'fulfilled_units',
    'utilization_bps', v_proj -> 'utilization_bps',
    'quality_score', v_econ.quality_score,
    'efficiency_score', v_econ.efficiency_score,
    'reputation_score', v_econ.reputation_score,
    'cost_opt_bps', v_econ.cost_opt_bps,
    'hourly_revenue', v_proj -> 'hourly_revenue',
    'hourly_var_cost', v_proj -> 'hourly_var_cost',
    'hourly_fixed_cost', v_proj -> 'hourly_fixed_cost',
    'hourly_net', v_proj -> 'hourly_net',
    'settled_operating_balance', v_proj -> 'settled_operating_balance',
    'pending_net_credit', v_proj -> 'pending_net_credit',
    'operating_balance', v_proj -> 'effective_operating_balance',
    'restricted_balance', v_proj -> 'restricted_balance',
    'required_reserve', v_proj -> 'required_reserve',
    'distributable_earnings', v_proj -> 'effective_distributable_earnings',
    'cumulative_operating_profit', v_proj -> 'effective_cumulative_operating_profit',
    'cumulative_dividends_paid', v_proj -> 'effective_cumulative_dividends_paid',
    'contracts_completed_count', v_econ.contracts_completed_count
  ) || jsonb_build_object(
    'auto_payout_bps', v_econ.auto_payout_bps,
    'auto_payout_interval_minutes', v_econ.auto_payout_interval_minutes,
    'last_auto_payout_at', v_econ.last_auto_payout_at,
    'last_auto_payout_amount', to_char(v_econ.last_auto_payout_amount, 'FM9999999999999999999990.00'),
    'next_auto_payout_at', v_proj -> 'next_auto_payout_at',
    'pending_auto_payout_total', v_proj -> 'pending_auto_payout_total',
    'my_expected_hourly_payout', to_char(
      app_private.round_half_even(
        ((v_proj ->> 'hourly_net')::numeric * (v_econ.auto_payout_bps::numeric / 10000.0)) * (v_my_bps::numeric / 10000.0),
        2
      ),
      'FM9999999999999999999990.00'
    ),
    'levels', jsonb_build_object(
      'ops_cap', v_econ.ops_cap_level,
      'ops_eff', v_econ.ops_eff_level,
      'ops_qual', v_econ.ops_qual_level,
      'mkt_pr', v_econ.mkt_pr_level,
      'fin_opt', v_econ.fin_opt_level
    ),
    'budgets', jsonb_build_object(
      'ops', to_char(v_econ.budget_ops, 'FM9999999999999999999990.00'),
      'mkt', to_char(v_econ.budget_mkt, 'FM9999999999999999999990.00'),
      'ceo', to_char(v_econ.budget_ceo, 'FM9999999999999999999990.00'),
      'spent_ops', to_char(v_econ.budget_spent_ops, 'FM9999999999999999999990.00'),
      'spent_mkt', to_char(v_econ.budget_spent_mkt, 'FM9999999999999999999990.00'),
      'spent_ceo', to_char(v_econ.budget_spent_ceo, 'FM9999999999999999999990.00')
    ),
    'activation', jsonb_build_object(
      'fingerprint', v_fp,
      'accepted_user_ids', v_accepted_ids,
      'unanimous_ready', (jsonb_array_length(v_accepted_ids) >= v_comp.member_count AND v_comp.member_count >= 2),
      'launch_cost_total', to_char(v_launch_cost, 'FM9999999999999999999990.00'),
      'my_launch_share', to_char(COALESCE(v_my_launch_share, 0.00), 'FM9999999999999999999990.00'),
      'working_capital_funded', to_char(v_wc_funded, 'FM9999999999999999999990.00'),
      'restricted_reserve_funded', to_char(v_res_funded, 'FM9999999999999999999990.00'),
      'default_auto_payout_bps', v_default_payout_bps,
      'members_funding_ready', v_funding_ready
    ),
    'action_states', v_action_states,
    'dividend_previews', v_previews,
    'proposals', v_proposals
  );
END;
$$;

-- 8. Sector-specific live-projected contracts RPC (Café Rush & Tech Studio Client Projects + impossible-offer guards!)
CREATE OR REPLACE FUNCTION public.rpc_get_company_contracts(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_proj JSONB;
  v_ct_proj JSONB;
  v_avail_cnt INTEGER;
  v_daily_done INTEGER;
  v_daily_cap INTEGER := 3;
  v_max_qual_lvl INTEGER;
  v_max_cap_lvl INTEGER;
  v_max_reach_qual NUMERIC;
  v_max_reach_cap NUMERIC;
  v_next_qual NUMERIC;
  v_next_cap NUMERIC;
  v_perm_cap NUMERIC;
  v_available JSONB;
  v_active JSONB;
  v_completed JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;

  v_daily_cap := COALESCE((v_cfg ->> 'contract_daily_cap')::int, 3);
  v_max_qual_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_improve_quality' ->> 'max_level')::int, 10);
  v_max_cap_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_expand_capacity' ->> 'max_level')::int, 10);
  v_max_reach_qual := LEAST(150, v_econ.quality_score + GREATEST(0, v_max_qual_lvl - v_econ.ops_qual_level) * 7);
  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * 0.25), 2);
  v_max_reach_cap := (v_econ.capacity_units + GREATEST(0, v_max_cap_lvl - v_econ.ops_cap_level) * 6) * (1.0 + (5 - 1) * 0.25);
  v_next_qual := LEAST(v_max_reach_qual, v_econ.quality_score + 7);
  v_next_cap := LEAST(v_max_reach_cap, v_perm_cap + 6);

  -- Project current state FIRST so offline completions before deadline are preserved before expiration!
  v_proj := app_private.project_company_state_at(p_company_id, v_now);
  v_ct_proj := v_proj -> 'active_contract';
  IF v_ct_proj IS NOT NULL AND jsonb_typeof(v_ct_proj) = 'object' THEN
    IF COALESCE((v_ct_proj ->> 'completed_before_expiry')::boolean, FALSE) THEN
      UPDATE public.company_contracts
      SET met_deadline_at = COALESCE(met_deadline_at, LEAST(v_now, COALESCE(expires_at, v_now)))
      WHERE id = (v_ct_proj ->> 'id')::uuid AND status = 'accepted';
    ELSIF COALESCE((v_ct_proj ->> 'expired_unmet')::boolean, FALSE) THEN
      UPDATE public.company_contracts
      SET status = 'expired'
      WHERE id = (v_ct_proj ->> 'id')::uuid AND status = 'accepted';
      v_ct_proj := NULL;
    END IF;
  END IF;

  -- Generate sector-specific offers without ever exceeding upgrade caps!
  IF v_comp.status IN ('active', 'expanding') THEN
    SELECT COUNT(*)::int INTO v_avail_cnt
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'available';

    IF v_avail_cnt < 2 THEN
      IF v_comp.sector_id = 'artisan_roastery' AND v_comp.config_version >= 3 THEN
        IF v_econ.contracts_completed_count = 0
           AND NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status IN ('available', 'accepted') AND template_code = 'cafe_starter_office_3') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, target_units, reward_amount, xp_reward, duration_hours, meta
          ) VALUES (
            p_company_id, 'cafe_starter_office_3', 'order_fulfillment', v_comp.config_version,
            3, 120.00, 40, 4, '{"starter": true, "sector": "artisan_roastery"}'::jsonb
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'cafe_steady_%') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, target_units, reward_amount, xp_reward, duration_hours, meta
          ) VALUES (
            p_company_id, 'cafe_steady_office_lv' || v_econ.company_level, 'order_fulfillment', v_comp.config_version,
            round(GREATEST(12, v_econ.base_demand_units * 1.5), 0),
            app_private.round_half_even(240.00 * (1 + (v_econ.company_level - 1) * 0.30), 2),
            55 + (v_econ.company_level - 1) * 15,
            12,
            '{"tier": "steady", "sector": "artisan_roastery"}'::jsonb
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'cafe_rush_%') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, min_capacity, target_units, reward_amount, xp_reward, duration_hours, meta
          ) VALUES (
            p_company_id, 'cafe_rush_catering_lv' || v_econ.company_level, 'capacity_milestone', v_comp.config_version,
            CASE WHEN v_next_cap > v_perm_cap THEN v_next_cap ELSE 0 END,
            round(GREATEST(20, v_perm_cap * 1.6), 0),
            app_private.round_half_even(420.00 * (1 + (v_econ.company_level - 1) * 0.35), 2),
            80 + (v_econ.company_level - 1) * 15,
            24,
            '{"tier": "rush", "sector": "artisan_roastery"}'::jsonb
          );
        END IF;
      ELSIF v_comp.sector_id = 'tech_studio' AND v_comp.config_version >= 3 THEN
        IF v_econ.contracts_completed_count = 0
           AND NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status IN ('available', 'accepted') AND template_code = 'tech_starter_gym_booking') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, target_revenue, min_quality, reward_amount, xp_reward, duration_hours, meta
          ) VALUES (
            p_company_id, 'tech_starter_gym_booking', 'quality_standard', v_comp.config_version,
            40.00, 50, 180.00, 50, 12, '{"starter": true, "sector": "tech_studio"}'::jsonb
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'tech_quick_%') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, target_revenue, min_quality, reward_amount, xp_reward, duration_hours, meta
          ) VALUES (
            p_company_id, 'tech_quick_restaurant_lv' || v_econ.company_level, 'order_fulfillment', v_comp.config_version,
            app_private.round_half_even(220.00 * v_econ.company_level, 2),
            LEAST(v_max_reach_qual, 50),
            app_private.round_half_even(300.00 * (1 + (v_econ.company_level - 1) * 0.30), 2),
            60 + (v_econ.company_level - 1) * 15,
            24,
            '{"tier": "quick", "sector": "tech_studio"}'::jsonb
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'tech_premium_%') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, target_revenue, min_quality, reward_amount, xp_reward, duration_hours, meta
          ) VALUES (
            p_company_id, 'tech_premium_store_lv' || v_econ.company_level, 'quality_standard', v_comp.config_version,
            app_private.round_half_even(400.00 * v_econ.company_level, 2),
            v_next_qual,
            app_private.round_half_even(520.00 * (1 + (v_econ.company_level - 1) * 0.35), 2),
            85 + (v_econ.company_level - 1) * 15,
            48,
            '{"tier": "premium", "sector": "tech_studio"}'::jsonb
          );
        END IF;
      ELSE
        -- Legacy v2 companies preserve existing 3 archetypes with impossible-offer guards!
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND archetype = 'order_fulfillment') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, target_units, reward_amount, xp_reward, duration_hours
          ) VALUES (
            p_company_id, 'order_lv' || v_econ.company_level, 'order_fulfillment', v_comp.config_version,
            round(v_econ.capacity_units * (2 + v_econ.company_level * 0.5), 0),
            app_private.round_half_even(350.00 * (1 + (v_econ.company_level - 1) * 0.35), 2),
            60 + (v_econ.company_level - 1) * 15,
            24
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND archetype = 'capacity_milestone') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, min_capacity, target_units, reward_amount, xp_reward, duration_hours
          ) VALUES (
            p_company_id, 'cap_lv' || v_econ.company_level, 'capacity_milestone', v_comp.config_version,
            CASE WHEN v_next_cap > v_perm_cap THEN v_next_cap ELSE 0 END,
            round(v_econ.capacity_units * 1.5, 0),
            app_private.round_half_even(420.00 * (1 + (v_econ.company_level - 1) * 0.35), 2),
            75 + (v_econ.company_level - 1) * 15,
            48
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND archetype = 'quality_standard') THEN
          INSERT INTO public.company_contracts (
            company_id, template_code, archetype, config_version, min_quality, target_revenue, reward_amount, xp_reward, duration_hours
          ) VALUES (
            p_company_id, 'qual_lv' || v_econ.company_level, 'quality_standard', v_comp.config_version,
            v_next_qual,
            app_private.round_half_even(400.00 * v_econ.company_level, 2),
            app_private.round_half_even(480.00 * (1 + (v_econ.company_level - 1) * 0.35), 2),
            80 + (v_econ.company_level - 1) * 15,
            48
          );
        END IF;
      END IF;
    END IF;
  END IF;

  SELECT COUNT(*)::int INTO v_daily_done
  FROM public.company_contracts
  WHERE company_id = p_company_id
    AND status = 'completed'
    AND completed_at > (v_now - interval '24 hours');

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_available
  FROM (
    SELECT id, template_code, archetype, status, target_units, target_revenue::text,
           min_quality, min_capacity, min_efficiency, progress_units, progress_revenue::text,
           reward_amount::text, xp_reward, duration_hours, expires_at, meta,
           FALSE AS is_claimable, FALSE AS completed_before_expiry
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'available'
    ORDER BY COALESCE((meta ->> 'starter')::boolean, FALSE) DESC, created_at ASC
    LIMIT 6
  ) t;

  SELECT row_to_json(t)::jsonb INTO v_active
  FROM (
    SELECT c.id, c.template_code, c.archetype, c.status, c.target_units, c.target_revenue::text,
           c.min_quality, c.min_capacity, c.min_efficiency,
           COALESCE((v_ct_proj ->> 'effective_progress_units')::numeric, c.progress_units) AS progress_units,
           COALESCE(v_ct_proj ->> 'effective_progress_revenue', c.progress_revenue::text) AS progress_revenue,
           c.reward_amount::text, c.xp_reward, c.duration_hours, c.accepted_at, c.expires_at, c.meta,
           COALESCE((v_ct_proj ->> 'is_claimable')::boolean, FALSE) AS is_claimable,
           COALESCE((v_ct_proj ->> 'completed_before_expiry')::boolean, FALSE) AS completed_before_expiry
    FROM public.company_contracts c
    WHERE c.company_id = p_company_id AND c.status = 'accepted'
    LIMIT 1
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_completed
  FROM (
    SELECT id, template_code, archetype, status, reward_amount::text, xp_reward, completed_at, meta
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'completed'
    ORDER BY completed_at DESC LIMIT 10
  ) t;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', v_now,
    'daily_completed_count', v_daily_done,
    'daily_cap', v_daily_cap,
    'contract_cooldown_until', CASE WHEN v_econ.contract_cooldown_until IS NOT NULL AND v_econ.contract_cooldown_until > v_now THEN v_econ.contract_cooldown_until ELSE NULL END,
    'available', v_available,
    'active', v_active,
    'completed', v_completed
  );
END;
$$;

-- Minimal explicit grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_get_starter_work_order()',
    'public.rpc_start_starter_work_order()',
    'public.rpc_claim_starter_work_order(uuid)',
    'public.rpc_create_company(text, text, text, integer, text, text, uuid)',
    'public.rpc_discover_companies(text, text, text, integer)',
    'public.rpc_start_matchmaking(text, text, integer, text, text)',
    'public.rpc_activate_company(uuid, uuid)',
    'public.rpc_get_company_business_overview(uuid)',
    'public.rpc_get_company_contracts(uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
