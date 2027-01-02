-- Phase 2.5A Migration 20: Hybrid Co-op Wallet Bridge & Tier/Level-Scaled Solo Contributions
--
-- Design invariants:
--   1. Forward-only migration: preserves game_config_versions 1..4 and all existing company/wallet state.
--   2. Server-authoritative daily contribution caps scale with BOTH:
--        - Company size / sector tier / company_level / expansion_tier (future-proof for large enterprises)
--        - Server-computed player Partner Level (never client-supplied; excludes solo_capital_contributed!)
--   3. Solo capital injections credit `company_operating` WITHOUT incrementing `cumulative_operating_profit`:
--        - Players can fund growth, upgrades, campaigns, expansions, and operating reserves.
--        - Contributed Solo capital CANNOT be laundered immediately into partner dividends!
--   4. Safe 1:1 Co-op -> Solo withdrawal (`rpc_withdraw_coop_to_solo`) debits `player_wallet` to `system_expense`
--      and creates an immutable, monotonic `financial_ledger_entries` receipt (`coop_to_solo_withdrawal`)
--      credited once to the local Solo balance.
--   5. Advisory transaction locks prevent concurrent double-spend and daily-cap race conditions.
--   6. Every table has RLS enabled and every SECURITY DEFINER RPC revokes PUBLIC/anon execute.

-- 1. Extend activity event codes to log partner Solo capital contributions
ALTER TABLE public.company_activity_events DROP CONSTRAINT IF EXISTS company_activity_events_event_code_check;
ALTER TABLE public.company_activity_events
  ADD CONSTRAINT company_activity_events_event_code_check CHECK (event_code IN (
    'company_created', 'member_joined', 'member_left', 'invitation_sent',
    'invitation_accepted', 'invite_code_redeemed', 'matchmaking_joined',
    'desks_updated', 'recruiting_updated', 'company_closed', 'structured_message',
    'activation_consent', 'company_activated', 'executive_action', 'budget_updated',
    'contract_accepted', 'contract_completed', 'contract_cancelled',
    'proposal_created', 'proposal_voted', 'proposal_executed', 'dividend_paid',
    'distress_entered', 'distress_recovered',
    'auto_dividend_paid', 'payout_policy_updated',
    'solo_capital_contributed'
  ));

-- 2. Immutable audit table for Solo -> Co-op daily partner contributions
CREATE TABLE IF NOT EXISTS public.company_solo_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  utc_day DATE NOT NULL,
  amount NUMERIC(24,2) NOT NULL CHECK (amount > 0.00 AND amount <= 9999999999999999.99),
  scale_tier INTEGER NOT NULL CHECK (scale_tier >= 1),
  company_level_snapshot INTEGER NOT NULL CHECK (company_level_snapshot >= 1),
  expansion_tier_snapshot INTEGER NOT NULL CHECK (expansion_tier_snapshot >= 1),
  partner_level_snapshot INTEGER NOT NULL CHECK (partner_level_snapshot >= 1),
  daily_cap_snapshot NUMERIC(24,2) NOT NULL CHECK (daily_cap_snapshot > 0.00),
  tx_id UUID NOT NULL UNIQUE REFERENCES public.financial_transactions(id),
  operation_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_solo_contributions_lookup
  ON public.company_solo_contributions (company_id, user_id, utc_day);

CREATE INDEX IF NOT EXISTS idx_company_solo_contributions_user_day
  ON public.company_solo_contributions (user_id, utc_day);

ALTER TABLE public.company_solo_contributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_solo_contributions_select_member ON public.company_solo_contributions;
CREATE POLICY company_solo_contributions_select_member
  ON public.company_solo_contributions
  FOR SELECT
  TO authenticated
  USING (app_private.is_active_company_member(company_id, (SELECT auth.uid())));

REVOKE ALL ON TABLE public.company_solo_contributions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.company_solo_contributions TO authenticated;

-- Optional realtime invalidation when a partner contributes Solo capital
CREATE OR REPLACE FUNCTION app_private.trg_rt_solo_contribution_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.emit_realtime_invalidation(
    'cb:company:' || NEW.company_id::text,
    'business',
    'solo_capital_contributed',
    NEW.company_id
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.trg_rt_solo_contribution_invalidation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS rt_inval_solo_contributions ON public.company_solo_contributions;
CREATE TRIGGER rt_inval_solo_contributions
  AFTER INSERT ON public.company_solo_contributions
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_solo_contribution_invalidation();

-- 3. Seed game_config_versions v5 by cloning v4 and appending scalable hybrid_capital policy
--    (Future large enterprises only need a new entry under hybrid_capital.sectors!)
UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;

INSERT INTO public.game_config_versions (version_id, is_active, params)
SELECT
  5,
  TRUE,
  v4.params || jsonb_build_object(
    'hybrid_capital',
    jsonb_build_object(
      'enabled', TRUE,
      'min_contribution', '1.00',
      'min_withdrawal', '0.01',
      'company_level_step', 0.35,
      'expansion_tier_step', 0.50,
      'partner_level_step', 0.15,
      'partner_mult_cap', 2.50,
      'partner_max_level', 20,
      'partner_actions_per_level', 5,
      'default_sector', jsonb_build_object(
        'scale_tier', 1,
        'base_daily_cap', '1500.00',
        'hard_daily_cap', '4500.00'
      ),
      'sectors', jsonb_build_object(
        'artisan_roastery', jsonb_build_object(
          'scale_tier', 1,
          'base_daily_cap', '1500.00',
          'hard_daily_cap', '4500.00'
        ),
        'tech_studio', jsonb_build_object(
          'scale_tier', 2,
          'base_daily_cap', '8000.00',
          'hard_daily_cap', '25000.00'
        ),
        'clean_manufacturing', jsonb_build_object(
          'scale_tier', 2,
          'base_daily_cap', '8000.00',
          'hard_daily_cap', '25000.00'
        )
      )
    )
  )
FROM public.game_config_versions v4
WHERE v4.version_id = 4
ON CONFLICT (version_id) DO UPDATE
SET is_active = EXCLUDED.is_active,
    params = EXCLUDED.params;

-- Safety: ensure v5 is active if v4 was already present, and no other version is active.
UPDATE public.game_config_versions SET is_active = (version_id = 5);

-- 4. Pure server helper: fetch global hybrid_capital config from active config version
CREATE OR REPLACE FUNCTION app_private.get_hybrid_capital_config()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(g.params -> 'hybrid_capital', '{}'::jsonb)
  FROM public.game_config_versions g
  WHERE g.is_active = TRUE
  ORDER BY g.version_id DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION app_private.get_hybrid_capital_config() FROM PUBLIC, anon, authenticated;

-- 5. Pure server helper: compute player's Partner Level (1..max) from real co-op progression
--    NEVER includes solo_capital_contributed to prevent self-feeding level exploits.
CREATE OR REPLACE FUNCTION app_private.compute_player_partner_level(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cfg JSONB := app_private.get_hybrid_capital_config();
  v_max_level INTEGER := COALESCE((v_cfg ->> 'partner_max_level')::int, 20);
  v_actions_per_lvl INTEGER := GREATEST(1, COALESCE((v_cfg ->> 'partner_actions_per_level')::int, 5));
  v_max_company_lvl INTEGER := 1;
  v_active_companies INTEGER := 0;
  v_actions_done INTEGER := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 1;
  END IF;

  SELECT
    COALESCE(MAX(ces.company_level), 1)::int,
    COUNT(*) FILTER (WHERE c.status IN ('active', 'expanding'))::int
  INTO v_max_company_lvl, v_active_companies
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  LEFT JOIN public.company_economy_state ces ON ces.company_id = c.id
  WHERE cm.user_id = p_user_id
    AND cm.status = 'active'
    AND c.status NOT IN ('closed', 'archived');

  SELECT COUNT(*)::int INTO v_actions_done
  FROM public.company_activity_events cae
  WHERE cae.actor_id = p_user_id
    AND cae.event_code IN ('executive_action', 'contract_completed');

  RETURN LEAST(
    GREATEST(1, v_max_level),
    GREATEST(1, v_max_company_lvl + FLOOR(v_actions_done::numeric / v_actions_per_lvl)::int + GREATEST(0, v_active_companies - 1))
  );
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_player_partner_level(UUID) FROM PUBLIC, anon, authenticated;

-- 6. Pure server helper: compute scaled daily contribution cap for (company, user)
CREATE OR REPLACE FUNCTION app_private.compute_member_daily_contribution_cap(
  p_company_id UUID,
  p_user_id UUID,
  p_now TIMESTAMPTZ DEFAULT clock_timestamp()
)
RETURNS TABLE (
  enabled BOOLEAN,
  scale_tier INTEGER,
  company_level INTEGER,
  expansion_tier INTEGER,
  partner_level INTEGER,
  company_mult NUMERIC(12,4),
  partner_mult NUMERIC(12,4),
  base_daily_cap NUMERIC(24,2),
  hard_daily_cap NUMERIC(24,2),
  daily_cap NUMERIC(24,2),
  used_today NUMERIC(24,2),
  remaining_today NUMERIC(24,2),
  min_contribution NUMERIC(24,2),
  min_withdrawal NUMERIC(24,2),
  utc_day DATE
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cfg JSONB := app_private.get_hybrid_capital_config();
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_sector_cfg JSONB;
  v_default_cfg JSONB;
  v_comp_lvl_step NUMERIC := COALESCE((v_cfg ->> 'company_level_step')::numeric, 0.35);
  v_exp_tier_step NUMERIC := COALESCE((v_cfg ->> 'expansion_tier_step')::numeric, 0.50);
  v_partner_lvl_step NUMERIC := COALESCE((v_cfg ->> 'partner_level_step')::numeric, 0.15);
  v_partner_mult_cap NUMERIC := COALESCE((v_cfg ->> 'partner_mult_cap')::numeric, 2.50);
  v_base_cap NUMERIC(24,2);
  v_hard_cap NUMERIC(24,2);
  v_tier INTEGER;
  v_clvl INTEGER := 1;
  v_etier INTEGER := 1;
  v_plvl INTEGER;
  v_cmult NUMERIC(12,4);
  v_pmult NUMERIC(12,4);
  v_scaled_cap NUMERIC(24,2);
  v_hard_scaled NUMERIC(24,2);
  v_final_cap NUMERIC(24,2);
  v_day DATE := (p_now AT TIME ZONE 'UTC')::date;
  v_used NUMERIC(24,2) := 0.00;
BEGIN
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'company_not_found';
  END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  IF FOUND THEN
    v_clvl := GREATEST(1, COALESCE(v_econ.company_level, 1));
    v_etier := GREATEST(1, COALESCE(v_econ.expansion_tier, 1));
  END IF;

  v_default_cfg := COALESCE(
    v_cfg -> 'default_sector',
    '{"scale_tier":1,"base_daily_cap":"1500.00","hard_daily_cap":"4500.00"}'::jsonb
  );
  v_sector_cfg := COALESCE(v_cfg -> 'sectors' -> v_comp.sector_id, v_default_cfg);

  v_tier := GREATEST(1, COALESCE((v_sector_cfg ->> 'scale_tier')::int, (v_default_cfg ->> 'scale_tier')::int, 1));
  v_base_cap := app_private.round_half_even(COALESCE((v_sector_cfg ->> 'base_daily_cap')::numeric, (v_default_cfg ->> 'base_daily_cap')::numeric, 1500.00), 2);
  v_hard_cap := app_private.round_half_even(COALESCE((v_sector_cfg ->> 'hard_daily_cap')::numeric, (v_default_cfg ->> 'hard_daily_cap')::numeric, 4500.00), 2);

  v_plvl := app_private.compute_player_partner_level(p_user_id);

  v_cmult := round(
    (1.0 + (v_clvl - 1) * v_comp_lvl_step) * (1.0 + (v_etier - 1) * v_exp_tier_step),
    4
  );
  v_pmult := round(
    LEAST(v_partner_mult_cap, 1.0 + (v_plvl - 1) * v_partner_lvl_step),
    4
  );

  v_scaled_cap := app_private.round_half_even(v_base_cap * v_cmult * v_pmult, 2);
  v_hard_scaled := app_private.round_half_even(v_hard_cap * v_cmult, 2);
  v_final_cap := LEAST(v_scaled_cap, v_hard_scaled);

  SELECT COALESCE(SUM(csc.amount), 0.00)::numeric(24,2)
  INTO v_used
  FROM public.company_solo_contributions csc
  WHERE csc.company_id = p_company_id
    AND csc.user_id = p_user_id
    AND csc.utc_day = v_day;

  RETURN QUERY SELECT
    COALESCE((v_cfg ->> 'enabled')::boolean, FALSE),
    v_tier,
    v_clvl,
    v_etier,
    v_plvl,
    v_cmult,
    v_pmult,
    v_base_cap,
    v_hard_cap,
    v_final_cap,
    v_used,
    GREATEST(0.00, v_final_cap - v_used)::numeric(24,2),
    app_private.round_half_even(COALESCE((v_cfg ->> 'min_contribution')::numeric, 1.00), 2),
    app_private.round_half_even(COALESCE((v_cfg ->> 'min_withdrawal')::numeric, 0.01), 2),
    v_day;
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_member_daily_contribution_cap(UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- 7. Public RPC: read-only capital bridge status for a company member
CREATE OR REPLACE FUNCTION public.rpc_get_company_capital_bridge_status(
  p_company_id UUID
)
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
  v_cap RECORD;
  v_wallet_bal NUMERIC(24,2) := 0.00;
  v_reset_at TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  SELECT * INTO v_cap FROM app_private.compute_member_daily_contribution_cap(p_company_id, v_uid, v_now);

  SELECT COALESCE(fa.balance, 0.00) INTO v_wallet_bal
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id = v_uid AND fa.account_kind = 'player_wallet';

  v_reset_at := ((v_cap.utc_day + 1)::timestamp AT TIME ZONE 'UTC');

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'sector_id', v_comp.sector_id,
    'company_status', v_comp.status,
    'enabled', v_cap.enabled,
    'scale_tier', v_cap.scale_tier,
    'company_level', v_cap.company_level,
    'expansion_tier', v_cap.expansion_tier,
    'partner_level', v_cap.partner_level,
    'company_mult', to_char(v_cap.company_mult, 'FM999999990.0000'),
    'partner_mult', to_char(v_cap.partner_mult, 'FM999999990.0000'),
    'base_daily_cap', to_char(v_cap.base_daily_cap, 'FM9999999999999999999990.00'),
    'hard_daily_cap', to_char(v_cap.hard_daily_cap, 'FM9999999999999999999990.00'),
    'daily_cap', to_char(v_cap.daily_cap, 'FM9999999999999999999990.00'),
    'used_today', to_char(v_cap.used_today, 'FM9999999999999999999990.00'),
    'remaining_today', to_char(v_cap.remaining_today, 'FM9999999999999999999990.00'),
    'min_contribution', to_char(v_cap.min_contribution, 'FM9999999999999999999990.00'),
    'min_withdrawal', to_char(v_cap.min_withdrawal, 'FM9999999999999999999990.00'),
    'wallet_balance', to_char(COALESCE(v_wallet_bal, 0.00), 'FM9999999999999999999990.00'),
    'utc_day', to_char(v_cap.utc_day, 'YYYY-MM-DD'),
    'resets_at', to_char(v_reset_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
END;
$$;

-- 8. Public RPC: capped Solo -> Co-op capital contribution (server-enforced daily cap & equity accounting)
CREATE OR REPLACE FUNCTION public.rpc_contribute_solo_capital(
  p_company_id UUID,
  p_amount NUMERIC,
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
  v_amt NUMERIC(24,2);
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cap RECORD;
  v_tx_id UUID;
  v_new_op_bal NUMERIC(24,2);
  v_new_used NUMERIC(24,2);
  v_new_remaining NUMERIC(24,2);
  v_cfg_version INTEGER;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 9999999999999999.99 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  v_amt := app_private.round_half_even(p_amount, 2);
  IF v_amt <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'contribute_solo_capital',
    v_uid,
    ARRAY[p_company_id::text, to_char(v_amt, 'FM9999999999999999999990.00')]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'contribute_solo_capital', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'solo_contribution', 15, 60);

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN
    RAISE EXCEPTION 'company_not_active';
  END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_active'; END IF;

  -- Serialize daily cap checks per (company, user, utc_day) against concurrent requests
  PERFORM pg_advisory_xact_lock(
    hashtextextended('solo_contrib:' || p_company_id::text || ':' || v_uid::text || ':' || to_char((v_now AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD'), 0)
  );

  SELECT * INTO v_cap FROM app_private.compute_member_daily_contribution_cap(p_company_id, v_uid, v_now);
  IF NOT v_cap.enabled THEN
    RAISE EXCEPTION 'solo_bridge_disabled';
  END IF;
  IF v_amt < v_cap.min_contribution THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;
  IF (v_cap.used_today + v_amt) > v_cap.daily_cap THEN
    RAISE EXCEPTION 'daily_contribution_cap_reached';
  END IF;

  SELECT g.version_id INTO v_cfg_version
  FROM public.game_config_versions g
  WHERE g.is_active = TRUE
  ORDER BY g.version_id DESC
  LIMIT 1;
  v_cfg_version := COALESCE(v_cfg_version, v_comp.config_version);

  -- Owner capital injection: debit system_funding -> credit company_operating.
  -- Deliberately does NOT increment cumulative_operating_profit so contributed capital cannot become instant dividends.
  v_tx_id := app_private.post_balanced_ledger_tx(
    'solo_capital_contribution',
    v_uid,
    p_company_id,
    p_operation_id,
    v_cfg_version,
    '00000000-0000-4000-a000-000000000001',
    v_econ.operating_account_id,
    v_amt
  );

  INSERT INTO public.company_solo_contributions (
    company_id,
    user_id,
    utc_day,
    amount,
    scale_tier,
    company_level_snapshot,
    expansion_tier_snapshot,
    partner_level_snapshot,
    daily_cap_snapshot,
    tx_id,
    operation_id
  )
  VALUES (
    p_company_id,
    v_uid,
    v_cap.utc_day,
    v_amt,
    v_cap.scale_tier,
    v_cap.company_level,
    v_cap.expansion_tier,
    v_cap.partner_level,
    v_cap.daily_cap,
    v_tx_id,
    p_operation_id
  );

  UPDATE public.company_economy_state
  SET state_version = state_version + 1
  WHERE company_id = p_company_id;

  SELECT fa.balance INTO v_new_op_bal
  FROM public.financial_accounts fa
  WHERE fa.id = v_econ.operating_account_id;

  v_new_used := v_cap.used_today + v_amt;
  v_new_remaining := GREATEST(0.00, v_cap.daily_cap - v_new_used);

  PERFORM app_private.log_company_activity(
    p_company_id,
    v_uid,
    'solo_capital_contributed',
    jsonb_build_object(
      'amount', to_char(v_amt, 'FM9999999999999999999990.00'),
      'scale_tier', v_cap.scale_tier,
      'partner_level', v_cap.partner_level
    )
  );

  v_result := jsonb_build_object(
    'ok', true,
    'tx_id', v_tx_id,
    'company_id', p_company_id,
    'amount', to_char(v_amt, 'FM9999999999999999999990.00'),
    'operating_balance', to_char(COALESCE(v_new_op_bal, 0.00), 'FM9999999999999999999990.00'),
    'scale_tier', v_cap.scale_tier,
    'company_level', v_cap.company_level,
    'expansion_tier', v_cap.expansion_tier,
    'partner_level', v_cap.partner_level,
    'daily_cap', to_char(v_cap.daily_cap, 'FM9999999999999999999990.00'),
    'used_today', to_char(v_new_used, 'FM9999999999999999999990.00'),
    'remaining_today', to_char(v_new_remaining, 'FM9999999999999999999990.00'),
    'utc_day', to_char(v_cap.utc_day, 'YYYY-MM-DD')
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'contribute_solo_capital', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 9. Public RPC: safe 1:1 Co-op Wallet -> Solo withdrawal (emits durable monotonic debit receipt)
CREATE OR REPLACE FUNCTION public.rpc_withdraw_coop_to_solo(
  p_amount NUMERIC,
  p_operation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg JSONB := app_private.get_hybrid_capital_config();
  v_min_wd NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'min_withdrawal')::numeric, 0.01), 2);
  v_amt NUMERIC(24,2);
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_wallet_id UUID;
  v_wallet_bal NUMERIC(24,2);
  v_tx_id UUID;
  v_entry_id BIGINT;
  v_cfg_version INTEGER;
  v_new_bal NUMERIC(24,2);
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 9999999999999999.99 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  IF NOT COALESCE((v_cfg ->> 'enabled')::boolean, FALSE) THEN
    RAISE EXCEPTION 'solo_bridge_disabled';
  END IF;

  v_amt := app_private.round_half_even(p_amount, 2);
  IF v_amt < v_min_wd THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'withdraw_coop_to_solo',
    v_uid,
    ARRAY[to_char(v_amt, 'FM9999999999999999999990.00')]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'withdraw_coop_to_solo', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'coop_withdraw', 20, 60);

  SELECT fa.id, fa.balance
  INTO v_wallet_id, v_wallet_bal
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id = v_uid
    AND fa.account_kind = 'player_wallet'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'insufficient_funds';
  END IF;
  IF v_wallet_bal < v_amt THEN
    RAISE EXCEPTION 'insufficient_funds';
  END IF;

  SELECT g.version_id INTO v_cfg_version
  FROM public.game_config_versions g
  WHERE g.is_active = TRUE
  ORDER BY g.version_id DESC
  LIMIT 1;
  v_cfg_version := COALESCE(v_cfg_version, 5);

  -- Safe 1:1 withdrawal: debit player_wallet -> credit system_expense.
  -- Local Solo client reconciles the monotonic debit ledger entry exactly once.
  v_tx_id := app_private.post_balanced_ledger_tx(
    'coop_to_solo_withdrawal',
    v_uid,
    NULL,
    p_operation_id,
    v_cfg_version,
    v_wallet_id,
    '00000000-0000-4000-a000-000000000003',
    v_amt
  );

  SELECT fle.id INTO v_entry_id
  FROM public.financial_ledger_entries fle
  WHERE fle.tx_id = v_tx_id
    AND fle.account_id = v_wallet_id
    AND fle.direction = 'debit';

  SELECT fa.balance INTO v_new_bal
  FROM public.financial_accounts fa
  WHERE fa.id = v_wallet_id;

  PERFORM app_private.emit_realtime_invalidation(
    'cb:user:' || v_uid::text,
    'account',
    'coop_to_solo_withdrawal',
    NULL
  );

  v_result := jsonb_build_object(
    'ok', true,
    'entry_id', v_entry_id,
    'tx_id', v_tx_id,
    'amount', to_char(v_amt, 'FM9999999999999999999990.00'),
    'wallet_balance', to_char(COALESCE(v_new_bal, 0.00), 'FM9999999999999999999990.00'),
    'category', 'coop_to_solo_withdrawal',
    'created_at', to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'withdraw_coop_to_solo', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 10. Minimal explicit grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_get_company_capital_bridge_status(uuid)',
    'public.rpc_contribute_solo_capital(uuid, numeric, uuid)',
    'public.rpc_withdraw_coop_to_solo(numeric, uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
