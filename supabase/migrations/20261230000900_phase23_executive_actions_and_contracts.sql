-- Phase 2.3.3 + 2.3.4 Migration 9: Executive Role Gameplay, Budgets, Shared Contracts & Progression
-- Incremental migration preserving Migrations 1-8.

-- 1. Shared commercial contracts table
CREATE TABLE public.company_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  template_code TEXT NOT NULL CHECK (char_length(template_code) BETWEEN 3 AND 48),
  archetype TEXT NOT NULL CHECK (archetype IN ('order_fulfillment', 'capacity_milestone', 'quality_standard', 'revenue_target', 'efficiency_drive')),
  config_version INTEGER NOT NULL REFERENCES public.game_config_versions(version_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'accepted', 'completed', 'expired', 'cancelled')),
  target_units NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (target_units >= 0),
  target_revenue NUMERIC(24,2) NOT NULL DEFAULT 0 CHECK (target_revenue >= 0),
  min_quality NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (min_quality >= 0),
  min_capacity NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (min_capacity >= 0),
  min_efficiency NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (min_efficiency >= 0),
  progress_units NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (progress_units >= 0),
  progress_revenue NUMERIC(24,2) NOT NULL DEFAULT 0 CHECK (progress_revenue >= 0),
  reward_amount NUMERIC(24,2) NOT NULL CHECK (reward_amount > 0),
  xp_reward INTEGER NOT NULL CHECK (xp_reward > 0),
  duration_hours INTEGER NOT NULL DEFAULT 24 CHECK (duration_hours BETWEEN 1 AND 168),
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  reward_tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_company_one_active_contract
  ON public.company_contracts (company_id)
  WHERE status = 'accepted';
CREATE INDEX idx_company_contracts_lookup
  ON public.company_contracts (company_id, status, created_at DESC);

REVOKE ALL ON TABLE public.company_contracts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.company_contracts TO authenticated;
ALTER TABLE public.company_contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_contracts_select_member ON public.company_contracts
  FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

-- 2. Deterministic company progression ladder (Lv 1..10)
CREATE OR REPLACE FUNCTION app_private.recalculate_company_level(p_xp INTEGER)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_xp >= 4000 THEN 10
    WHEN p_xp >= 3000 THEN 9
    WHEN p_xp >= 2200 THEN 8
    WHEN p_xp >= 1550 THEN 7
    WHEN p_xp >= 1050 THEN 6
    WHEN p_xp >= 700 THEN 5
    WHEN p_xp >= 420 THEN 4
    WHEN p_xp >= 220 THEN 3
    WHEN p_xp >= 90 THEN 2
    ELSE 1
  END;
$$;
REVOKE ALL ON FUNCTION app_private.recalculate_company_level(INTEGER) FROM PUBLIC;

-- 3. Flexible executive desk authorization (deadlock-free fallback when desk unassigned or sole holder inactive >= 72h)
CREATE OR REPLACE FUNCTION app_private.can_act_for_desk(
  p_company_id UUID,
  p_user_id UUID,
  p_desk TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.companies%ROWTYPE;
  v_member public.company_members%ROWTYPE;
  v_has_active_holder BOOLEAN;
BEGIN
  IF NOT app_private.is_active_account(p_user_id) THEN RETURN FALSE; END IF;
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN RETURN FALSE; END IF;

  SELECT * INTO v_member FROM public.company_members
  WHERE company_id = p_company_id AND user_id = p_user_id AND status = 'active';
  IF NOT FOUND THEN RETURN FALSE; END IF;

  -- Direct desk assignment always authorizes
  IF p_desk = ANY(v_member.lead_desks) THEN
    RETURN TRUE;
  END IF;

  -- Fallback: if no active holder has been active in the last 72h, founder or CEO can cover routine actions
  SELECT EXISTS (
    SELECT 1 FROM public.company_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    WHERE cm.company_id = p_company_id
      AND cm.status = 'active'
      AND p.lifecycle_status = 'active'
      AND p_desk = ANY(cm.lead_desks)
      AND cm.last_active_at > (now() - interval '72 hours')
  ) INTO v_has_active_holder;

  IF NOT v_has_active_holder AND (v_comp.created_by = p_user_id OR 'ceo' = ANY(v_member.lead_desks)) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;
REVOKE ALL ON FUNCTION app_private.can_act_for_desk(UUID, UUID, TEXT) FROM PUBLIC;

-- 4. Authoritative executive role action RPC (settles FIRST to prevent retroactive earnings!)
CREATE OR REPLACE FUNCTION public.rpc_execute_executive_action(
  p_company_id UUID,
  p_action_code TEXT,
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
  v_action JSONB;
  v_desk TEXT;
  v_budget_key TEXT;
  v_min_level INTEGER;
  v_max_level INTEGER;
  v_cur_level INTEGER := 0;
  v_cost NUMERIC(24,2);
  v_xp_gain INTEGER;
  v_cap_hours NUMERIC;
  v_settled NUMERIC(24,2);
  v_tx_id UUID;
  v_bal NUMERIC(24,2);
  v_new_xp INTEGER;
  v_new_lvl INTEGER;
  v_dur_h NUMERIC;
  v_cd_h NUMERIC;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'exec_action', v_uid, ARRAY[p_company_id::text, COALESCE(p_action_code, '')]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'exec_action', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.status <> 'active' AND v_comp.status <> 'expanding' THEN
    RAISE EXCEPTION 'company_not_active';
  END IF;

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_action := v_cfg -> 'executive_actions' -> p_action_code;
  IF v_action IS NULL THEN RAISE EXCEPTION 'unknown_action_code'; END IF;

  v_desk := v_action ->> 'desk';
  IF NOT app_private.can_act_for_desk(p_company_id, v_uid, v_desk) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  v_min_level := COALESCE((v_action ->> 'min_level')::int, 1);
  IF v_econ.company_level < v_min_level THEN
    RAISE EXCEPTION 'level_too_low';
  END IF;

  -- Settle company FIRST under previous configuration (zero retroactive benefits!)
  v_cap_hours := COALESCE((v_cfg ->> 'settlement_cap_hours')::numeric, 72);
  v_settled := app_private.settle_company_locked(p_company_id, v_now, v_cap_hours);
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;

  -- Compute level/cost & validate cooldowns / max levels
  v_max_level := COALESCE((v_action ->> 'max_level')::int, 0);
  IF p_action_code = 'ops_expand_capacity' THEN v_cur_level := v_econ.ops_cap_level;
  ELSIF p_action_code = 'ops_boost_efficiency' THEN v_cur_level := v_econ.ops_eff_level;
  ELSIF p_action_code = 'ops_improve_quality' THEN v_cur_level := v_econ.ops_qual_level;
  ELSIF p_action_code = 'mkt_reputation_pr' THEN v_cur_level := v_econ.mkt_pr_level;
  ELSIF p_action_code = 'fin_optimize_overhead' THEN v_cur_level := v_econ.fin_opt_level;
  ELSIF p_action_code = 'ceo_company_expansion' THEN v_cur_level := v_econ.expansion_tier;
  END IF;

  IF v_max_level > 0 AND v_cur_level >= v_max_level THEN
    RAISE EXCEPTION 'max_level_reached';
  END IF;

  IF v_action ? 'base_cost' THEN
    v_cost := app_private.round_half_even(
      (v_action ->> 'base_cost')::numeric * power(COALESCE((v_action ->> 'cost_mult')::numeric, 1.5),
        CASE WHEN p_action_code = 'ceo_company_expansion' THEN GREATEST(0, v_cur_level - 1) ELSE v_cur_level END
      ), 2
    );
  ELSE
    v_cost := app_private.round_half_even((v_action ->> 'cost')::numeric, 2);
  END IF;

  -- Check campaign/restructure cooldowns
  IF p_action_code IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN
    IF v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_now THEN
      RAISE EXCEPTION 'campaign_already_active';
    END IF;
    IF v_econ.campaign_cooldown_until IS NOT NULL AND v_econ.campaign_cooldown_until > v_now THEN
      RAISE EXCEPTION 'action_on_cooldown';
    END IF;
  END IF;
  IF p_action_code = 'fin_cost_restructure' THEN
    IF v_econ.last_restructure_at IS NOT NULL AND v_econ.last_restructure_at + interval '12 hours' > v_now THEN
      RAISE EXCEPTION 'action_on_cooldown';
    END IF;
  END IF;

  -- Enforce department budgets when configured (> 0)
  v_budget_key := COALESCE(v_action ->> 'budget', 'ceo');
  IF v_budget_key = 'ops' AND v_econ.budget_ops > 0 AND (v_econ.budget_spent_ops + v_cost) > v_econ.budget_ops THEN
    RAISE EXCEPTION 'department_budget_exceeded';
  ELSIF v_budget_key = 'mkt' AND v_econ.budget_mkt > 0 AND (v_econ.budget_spent_mkt + v_cost) > v_econ.budget_mkt THEN
    RAISE EXCEPTION 'department_budget_exceeded';
  ELSIF v_budget_key = 'ceo' AND v_econ.budget_ceo > 0 AND (v_econ.budget_spent_ceo + v_cost) > v_econ.budget_ceo THEN
    RAISE EXCEPTION 'department_budget_exceeded';
  END IF;

  -- Debit operating cash atomically (NEVER restricted capital!)
  v_tx_id := app_private.post_balanced_ledger_tx(
    'exec_' || p_action_code, v_uid, p_company_id, p_operation_id, v_comp.config_version,
    v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_cost
  );

  v_xp_gain := COALESCE((v_action ->> 'xp')::int, 15);
  v_new_xp := v_econ.company_xp + v_xp_gain;
  v_new_lvl := app_private.recalculate_company_level(v_new_xp);
  v_dur_h := COALESCE((v_action ->> 'duration_hours')::numeric, 0);
  v_cd_h := COALESCE((v_action ->> 'cooldown_hours')::numeric, 0);

  UPDATE public.company_economy_state
  SET capacity_units = CASE WHEN p_action_code = 'ops_expand_capacity' THEN capacity_units + COALESCE((v_action ->> 'cap_add')::numeric, 6) ELSE capacity_units END,
      efficiency_score = CASE WHEN p_action_code = 'ops_boost_efficiency' THEN LEAST(150, efficiency_score + COALESCE((v_action ->> 'eff_add')::numeric, 7)) ELSE efficiency_score END,
      quality_score = CASE WHEN p_action_code = 'ops_improve_quality' THEN LEAST(150, quality_score + COALESCE((v_action ->> 'qual_add')::numeric, 7)) ELSE quality_score END,
      reputation_score = CASE
        WHEN p_action_code = 'mkt_reputation_pr' THEN LEAST(150, reputation_score + COALESCE((v_action ->> 'rep_add')::numeric, 8))
        WHEN p_action_code IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN LEAST(150, reputation_score + COALESCE((v_action ->> 'rep_add')::numeric, 2))
        ELSE reputation_score
      END,
      cost_opt_bps = CASE WHEN p_action_code = 'fin_optimize_overhead' THEN LEAST(3500, cost_opt_bps + COALESCE((v_action ->> 'cost_opt_bps_add')::int, 400)) ELSE cost_opt_bps END,
      ops_cap_level = CASE WHEN p_action_code = 'ops_expand_capacity' THEN ops_cap_level + 1 ELSE ops_cap_level END,
      ops_eff_level = CASE WHEN p_action_code = 'ops_boost_efficiency' THEN ops_eff_level + 1 ELSE ops_eff_level END,
      ops_qual_level = CASE WHEN p_action_code = 'ops_improve_quality' THEN ops_qual_level + 1 ELSE ops_qual_level END,
      mkt_pr_level = CASE WHEN p_action_code = 'mkt_reputation_pr' THEN mkt_pr_level + 1 ELSE mkt_pr_level END,
      fin_opt_level = CASE WHEN p_action_code = 'fin_optimize_overhead' THEN fin_opt_level + 1 ELSE fin_opt_level END,
      expansion_tier = CASE WHEN p_action_code = 'ceo_company_expansion' THEN LEAST(5, expansion_tier + 1) ELSE expansion_tier END,
      marketing_bonus_bps = CASE WHEN p_action_code IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN COALESCE((v_action ->> 'demand_bps')::int, 2800) ELSE marketing_bonus_bps END,
      active_campaign_code = CASE WHEN p_action_code IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN p_action_code ELSE active_campaign_code END,
      marketing_ends_at = CASE WHEN p_action_code IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN v_now + make_interval(hours => v_dur_h::int) ELSE marketing_ends_at END,
      campaign_cooldown_until = CASE WHEN p_action_code IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN v_now + make_interval(hours => (v_dur_h + v_cd_h)::int) ELSE campaign_cooldown_until END,
      strategic_focus = CASE WHEN p_action_code IN ('ceo_focus_growth', 'ceo_focus_efficiency', 'ceo_focus_quality') THEN (v_action ->> 'focus') ELSE strategic_focus END,
      strategic_focus_ends_at = CASE WHEN p_action_code IN ('ceo_focus_growth', 'ceo_focus_efficiency', 'ceo_focus_quality') THEN v_now + make_interval(hours => v_dur_h::int) ELSE strategic_focus_ends_at END,
      distress_mode = CASE WHEN p_action_code = 'fin_cost_restructure' THEN FALSE ELSE distress_mode END,
      last_restructure_at = CASE WHEN p_action_code = 'fin_cost_restructure' THEN v_now ELSE last_restructure_at END,
      budget_spent_ops = CASE WHEN v_budget_key = 'ops' THEN budget_spent_ops + v_cost ELSE budget_spent_ops END,
      budget_spent_mkt = CASE WHEN v_budget_key = 'mkt' THEN budget_spent_mkt + v_cost ELSE budget_spent_mkt END,
      budget_spent_ceo = CASE WHEN v_budget_key = 'ceo' THEN budget_spent_ceo + v_cost ELSE budget_spent_ceo END,
      company_xp = v_new_xp,
      company_level = v_new_lvl,
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  UPDATE public.company_members SET last_active_at = v_now WHERE company_id = p_company_id AND user_id = v_uid;

  SELECT balance INTO v_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;

  IF p_action_code = 'fin_cost_restructure' AND v_econ.distress_mode THEN
    PERFORM app_private.log_company_activity(p_company_id, v_uid, 'distress_recovered', '{}'::jsonb);
  END IF;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'executive_action',
    jsonb_build_object('action_code', p_action_code, 'desk', v_desk, 'cost', v_cost::text)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'tx_id', v_tx_id,
    'action_code', p_action_code,
    'cost_charged', to_char(v_cost, 'FM9999999999999999999990.00'),
    'settled_before_action', to_char(v_settled, 'FM9999999999999999999990.00'),
    'operating_balance', to_char(v_bal, 'FM9999999999999999999990.00'),
    'company_xp', v_new_xp,
    'company_level', v_new_lvl
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'exec_action', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 5. Department budgets setter (Finance desk or fallback — never mints money!)
CREATE OR REPLACE FUNCTION public.rpc_set_department_budgets(
  p_company_id UUID,
  p_ops_budget NUMERIC,
  p_mkt_budget NUMERIC,
  p_ceo_budget NUMERIC,
  p_operation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ops NUMERIC(24,2) := app_private.round_half_even(COALESCE(p_ops_budget, 0), 2);
  v_mkt NUMERIC(24,2) := app_private.round_half_even(COALESCE(p_mkt_budget, 0), 2);
  v_ceo NUMERIC(24,2) := app_private.round_half_even(COALESCE(p_ceo_budget, 0), 2);
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF v_ops < 0 OR v_mkt < 0 OR v_ceo < 0 OR v_ops > 999999999 OR v_mkt > 999999999 OR v_ceo > 999999999 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;
  IF NOT app_private.can_act_for_desk(p_company_id, v_uid, 'finance') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'set_budgets', v_uid, ARRAY[p_company_id::text, v_ops::text, v_mkt::text, v_ceo::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'set_budgets', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM 1 FROM public.companies WHERE id = p_company_id FOR UPDATE;
  UPDATE public.company_economy_state
  SET budget_ops = v_ops,
      budget_mkt = v_mkt,
      budget_ceo = v_ceo,
      budget_spent_ops = 0.00,
      budget_spent_mkt = 0.00,
      budget_spent_ceo = 0.00,
      budget_period_started_at = clock_timestamp(),
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'budget_updated',
    jsonb_build_object('ops', v_ops::text, 'mkt', v_mkt::text, 'ceo', v_ceo::text)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'budget_ops', to_char(v_ops, 'FM9999999999999999999990.00'),
    'budget_mkt', to_char(v_mkt, 'FM9999999999999999999990.00'),
    'budget_ceo', to_char(v_ceo, 'FM9999999999999999999990.00')
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'set_budgets', v_canonical_sha, 'completed', v_result, NULL
  );
  RETURN v_result;
END;
$$;

-- 6. Shared Commercial Contracts RPCs (deterministic generation, anti-farming, exactly-once rewards!)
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
  v_avail_cnt INTEGER;
  v_available JSONB;
  v_active JSONB;
  v_completed JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;

  -- Lazily expire overdue accepted contracts
  UPDATE public.company_contracts
  SET status = 'expired'
  WHERE company_id = p_company_id AND status = 'accepted' AND expires_at <= v_now;

  -- Keep up to 3 deterministic available contracts when company is active
  IF v_comp.status IN ('active', 'expanding') THEN
    SELECT COUNT(*)::int INTO v_avail_cnt
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'available';

    IF v_avail_cnt < 3 THEN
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
          v_econ.capacity_units + 6,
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
          LEAST(140, v_econ.quality_score + 7),
          app_private.round_half_even(400.00 * v_econ.company_level, 2),
          app_private.round_half_even(480.00 * (1 + (v_econ.company_level - 1) * 0.35), 2),
          80 + (v_econ.company_level - 1) * 15,
          48
        );
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_available
  FROM (
    SELECT id, template_code, archetype, status, target_units, target_revenue::text,
           min_quality, min_capacity, min_efficiency, progress_units, progress_revenue::text,
           reward_amount::text, xp_reward, duration_hours, expires_at
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'available'
    ORDER BY created_at ASC LIMIT 6
  ) t;

  SELECT row_to_json(t)::jsonb INTO v_active
  FROM (
    SELECT id, template_code, archetype, status, target_units, target_revenue::text,
           min_quality, min_capacity, min_efficiency, progress_units, progress_revenue::text,
           reward_amount::text, xp_reward, duration_hours, accepted_at, expires_at
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'accepted'
    LIMIT 1
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_completed
  FROM (
    SELECT id, template_code, archetype, status, reward_amount::text, xp_reward, completed_at
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'completed'
    ORDER BY completed_at DESC LIMIT 10
  ) t;

  RETURN jsonb_build_object(
    'ok', true,
    'available', v_available,
    'active', v_active,
    'completed', v_completed
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_accept_contract(
  p_company_id UUID,
  p_contract_id UUID,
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
  v_ct public.company_contracts%ROWTYPE;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'accept_contract', v_uid, ARRAY[p_company_id::text, p_contract_id::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'accept_contract', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  IF v_econ.contract_cooldown_until IS NOT NULL AND v_econ.contract_cooldown_until > v_now THEN
    RAISE EXCEPTION 'contract_cooldown_active';
  END IF;

  IF EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'accepted' AND expires_at > v_now) THEN
    RAISE EXCEPTION 'contract_already_active';
  END IF;

  SELECT * INTO v_ct FROM public.company_contracts WHERE id = p_contract_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract_not_found'; END IF;
  IF v_ct.status <> 'available' THEN RAISE EXCEPTION 'contract_not_available'; END IF;

  -- Settle before starting contract so pre-acceptance output cannot count!
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);

  UPDATE public.company_contracts
  SET status = 'accepted',
      progress_units = 0,
      progress_revenue = 0,
      accepted_at = v_now,
      expires_at = v_now + make_interval(hours => v_ct.duration_hours)
  WHERE id = v_ct.id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'contract_accepted',
    jsonb_build_object('archetype', v_ct.archetype, 'reward', v_ct.reward_amount::text)
  );

  v_result := jsonb_build_object('ok', true, 'contract_id', v_ct.id, 'status', 'accepted');
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'accept_contract', v_canonical_sha, 'completed', v_result, NULL
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_claim_contract_reward(
  p_company_id UUID,
  p_contract_id UUID,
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
  v_ct public.company_contracts%ROWTYPE;
  v_daily_done INTEGER;
  v_daily_cap INTEGER := 3;
  v_tx_id UUID;
  v_new_xp INTEGER;
  v_new_lvl INTEGER;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'claim_contract', v_uid, ARRAY[p_company_id::text, p_contract_id::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'claim_contract', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;

  -- Settle FIRST so contract progress reflects exact server-authoritative output!
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;

  SELECT * INTO v_ct FROM public.company_contracts WHERE id = p_contract_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract_not_found'; END IF;
  IF v_ct.status <> 'accepted' THEN RAISE EXCEPTION 'contract_not_active'; END IF;
  IF v_ct.expires_at <= v_now THEN
    UPDATE public.company_contracts SET status = 'expired' WHERE id = v_ct.id;
    RAISE EXCEPTION 'contract_expired';
  END IF;

  -- Anti-farming: daily cap of completed contracts per company
  SELECT COALESCE((g.params ->> 'contract_daily_cap')::int, 3)
  INTO v_daily_cap FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;

  SELECT COUNT(*)::int INTO v_daily_done
  FROM public.company_contracts
  WHERE company_id = p_company_id
    AND status = 'completed'
    AND completed_at > (v_now - interval '24 hours');
  IF v_daily_done >= v_daily_cap THEN
    RAISE EXCEPTION 'contract_daily_cap_reached';
  END IF;

  -- Authoritative server requirement verification
  IF v_ct.progress_units < v_ct.target_units
     OR v_ct.progress_revenue < v_ct.target_revenue
     OR v_econ.quality_score < v_ct.min_quality
     OR v_econ.capacity_units < v_ct.min_capacity
     OR v_econ.efficiency_score < v_ct.min_efficiency THEN
    RAISE EXCEPTION 'contract_requirements_not_met';
  END IF;

  v_tx_id := app_private.post_balanced_ledger_tx(
    'contract_reward', v_uid, p_company_id, p_operation_id, v_comp.config_version,
    '00000000-0000-4000-a000-000000000002', v_econ.operating_account_id, v_ct.reward_amount
  );

  v_new_xp := v_econ.company_xp + v_ct.xp_reward;
  v_new_lvl := app_private.recalculate_company_level(v_new_xp);

  UPDATE public.company_contracts
  SET status = 'completed', completed_at = v_now, reward_tx_id = v_tx_id
  WHERE id = v_ct.id;

  UPDATE public.company_economy_state
  SET company_xp = v_new_xp,
      company_level = v_new_lvl,
      contracts_completed_count = contracts_completed_count + 1,
      cumulative_operating_profit = cumulative_operating_profit + v_ct.reward_amount,
      reputation_score = LEAST(150, reputation_score + 2),
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'contract_completed',
    jsonb_build_object('archetype', v_ct.archetype, 'reward', v_ct.reward_amount::text, 'xp', v_ct.xp_reward)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'contract_id', v_ct.id,
    'tx_id', v_tx_id,
    'reward_amount', to_char(v_ct.reward_amount, 'FM9999999999999999999990.00'),
    'company_xp', v_new_xp,
    'company_level', v_new_lvl
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'claim_contract', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_cancel_contract(
  p_company_id UUID,
  p_contract_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ct public.company_contracts%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_company_manager(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  PERFORM 1 FROM public.companies WHERE id = p_company_id FOR UPDATE;
  PERFORM 1 FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  SELECT * INTO v_ct FROM public.company_contracts WHERE id = p_contract_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract_not_found'; END IF;
  IF v_ct.status <> 'accepted' THEN RAISE EXCEPTION 'contract_not_active'; END IF;

  UPDATE public.company_contracts SET status = 'cancelled' WHERE id = v_ct.id;
  UPDATE public.company_economy_state
  SET contract_cooldown_until = clock_timestamp() + interval '2 hours'
  WHERE company_id = p_company_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'contract_cancelled', jsonb_build_object('archetype', v_ct.archetype)
  );

  RETURN jsonb_build_object('ok', true, 'contract_id', v_ct.id, 'status', 'cancelled');
END;
$$;

-- Update rpc_send_structured_message allowlist for Phase 2.3 messages
CREATE OR REPLACE FUNCTION public.rpc_send_structured_message(
  p_company_id UUID,
  p_message_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_message_code NOT IN (
    'ready_to_start', 'lets_expand', 'need_more_capital', 'focus_production',
    'focus_sales', 'review_finances', 'good_work', 'away_temporarily',
    'check_contract', 'review_proposal', 'reinvest_profits', 'increase_capacity'
  ) THEN
    RAISE EXCEPTION 'invalid_message_code';
  END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'structured_msg', 15, 60);

  INSERT INTO public.company_structured_messages (company_id, sender_id, message_code)
  VALUES (p_company_id, v_uid, p_message_code)
  RETURNING id INTO v_msg_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'structured_message',
    jsonb_build_object('message_code', p_message_code)
  );

  RETURN jsonb_build_object('ok', true, 'message_id', v_msg_id, 'message_code', p_message_code);
END;
$$;

-- Explicit minimal EXECUTE grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_execute_executive_action(uuid, text, uuid)',
    'public.rpc_set_department_budgets(uuid, numeric, numeric, numeric, uuid)',
    'public.rpc_get_company_contracts(uuid)',
    'public.rpc_accept_contract(uuid, uuid, uuid)',
    'public.rpc_claim_contract_reward(uuid, uuid, uuid)',
    'public.rpc_cancel_contract(uuid, uuid)',
    'public.rpc_send_structured_message(uuid, text)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;
