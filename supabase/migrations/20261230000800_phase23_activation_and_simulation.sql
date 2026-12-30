-- Phase 2.3.1 + 2.3.2 Migration 8: Company Activation, Shared Economy & Business Simulation Engine
-- Incremental migration preserving Migrations 1-7 and sim_version=1 backward compatibility.

-- 1. Seed version 2 authoritative configuration (retains v1 intact for historical/legacy tests)
UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE AND version_id <> 2;
INSERT INTO public.game_config_versions (version_id, is_active, params)
VALUES (
  2,
  TRUE,
  '{
    "settlement_cap_hours": 72,
    "company_creation_fee": "0.00",
    "max_company_members": 4,
    "max_active_companies_per_player": 3,
    "invitation_expiry_hours": 72,
    "invite_code_expiry_hours": 72,
    "matchmaking_expiry_hours": 48,
    "starter_founder_operating": "1000.00",
    "starter_founder_restricted": "1500.00",
    "reserve_min_amount": "200.00",
    "reserve_fixed_opex_hours": 6,
    "contract_daily_cap": 3,
    "contract_cancel_cooldown_hours": 2,
    "sectors": {
      "tech_studio": {
        "base_rev": "140.00", "base_opex": "45.00",
        "base_cap": 24, "base_demand": 18, "unit_price": "16.00", "var_cost": "3.00", "fixed_opex": "28.00"
      },
      "artisan_roastery": {
        "base_rev": "120.00", "base_opex": "40.00",
        "base_cap": 32, "base_demand": 26, "unit_price": "8.50", "var_cost": "3.20", "fixed_opex": "22.00"
      },
      "clean_manufacturing": {
        "base_rev": "160.00", "base_opex": "60.00",
        "base_cap": 40, "base_demand": 30, "unit_price": "10.50", "var_cost": "4.80", "fixed_opex": "48.00"
      }
    },
    "actions": {
      "capacity_upgrade_lv2": { "cost": "500.00", "rev_mult": 1.30, "opex_mult": 1.18 },
      "test_spend_7000": { "cost": "7000.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_6000": { "cost": "6000.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_10000": { "cost": "10000.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_1500": { "cost": "1500.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_2000": { "cost": "2000.00", "rev_mult": 1.00, "opex_mult": 1.00 }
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

-- 2. Extend company_economy_state for Phase 2.3 analytical business simulation & department budgets
ALTER TABLE public.company_economy_state
  ADD COLUMN sim_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN company_level INTEGER NOT NULL DEFAULT 1 CHECK (company_level BETWEEN 1 AND 20),
  ADD COLUMN company_xp INTEGER NOT NULL DEFAULT 0 CHECK (company_xp >= 0),
  ADD COLUMN capacity_units NUMERIC(14,2) NOT NULL DEFAULT 24.00 CHECK (capacity_units >= 1),
  ADD COLUMN base_demand_units NUMERIC(14,2) NOT NULL DEFAULT 18.00 CHECK (base_demand_units >= 0),
  ADD COLUMN quality_score NUMERIC(8,2) NOT NULL DEFAULT 50.00 CHECK (quality_score BETWEEN 10 AND 150),
  ADD COLUMN efficiency_score NUMERIC(8,2) NOT NULL DEFAULT 50.00 CHECK (efficiency_score BETWEEN 10 AND 150),
  ADD COLUMN reputation_score NUMERIC(8,2) NOT NULL DEFAULT 50.00 CHECK (reputation_score BETWEEN 10 AND 150),
  ADD COLUMN cost_opt_bps INTEGER NOT NULL DEFAULT 0 CHECK (cost_opt_bps BETWEEN 0 AND 3500),
  ADD COLUMN expansion_tier INTEGER NOT NULL DEFAULT 1 CHECK (expansion_tier BETWEEN 1 AND 5),
  ADD COLUMN strategic_focus TEXT NOT NULL DEFAULT 'balanced' CHECK (strategic_focus IN ('balanced', 'growth', 'efficiency', 'quality')),
  ADD COLUMN strategic_focus_ends_at TIMESTAMPTZ,
  ADD COLUMN active_campaign_code TEXT,
  ADD COLUMN campaign_cooldown_until TIMESTAMPTZ,
  ADD COLUMN distress_mode BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN last_restructure_at TIMESTAMPTZ,
  ADD COLUMN cumulative_operating_profit NUMERIC(24,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN cumulative_dividends_paid NUMERIC(24,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN contracts_completed_count INTEGER NOT NULL DEFAULT 0 CHECK (contracts_completed_count >= 0),
  ADD COLUMN ops_cap_level INTEGER NOT NULL DEFAULT 0 CHECK (ops_cap_level >= 0),
  ADD COLUMN ops_eff_level INTEGER NOT NULL DEFAULT 0 CHECK (ops_eff_level >= 0),
  ADD COLUMN ops_qual_level INTEGER NOT NULL DEFAULT 0 CHECK (ops_qual_level >= 0),
  ADD COLUMN mkt_pr_level INTEGER NOT NULL DEFAULT 0 CHECK (mkt_pr_level >= 0),
  ADD COLUMN fin_opt_level INTEGER NOT NULL DEFAULT 0 CHECK (fin_opt_level >= 0),
  ADD COLUMN budget_ops NUMERIC(24,2) NOT NULL DEFAULT 0.00 CHECK (budget_ops >= 0),
  ADD COLUMN budget_mkt NUMERIC(24,2) NOT NULL DEFAULT 0.00 CHECK (budget_mkt >= 0),
  ADD COLUMN budget_ceo NUMERIC(24,2) NOT NULL DEFAULT 0.00 CHECK (budget_ceo >= 0),
  ADD COLUMN budget_spent_ops NUMERIC(24,2) NOT NULL DEFAULT 0.00 CHECK (budget_spent_ops >= 0),
  ADD COLUMN budget_spent_mkt NUMERIC(24,2) NOT NULL DEFAULT 0.00 CHECK (budget_spent_mkt >= 0),
  ADD COLUMN budget_spent_ceo NUMERIC(24,2) NOT NULL DEFAULT 0.00 CHECK (budget_spent_ceo >= 0),
  ADD COLUMN budget_period_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN contract_cooldown_until TIMESTAMPTZ;

-- 3. Extend activity event & structured message allowlists for Phase 2.3
ALTER TABLE public.company_activity_events DROP CONSTRAINT IF EXISTS company_activity_events_event_code_check;
ALTER TABLE public.company_activity_events
  ADD CONSTRAINT company_activity_events_event_code_check CHECK (event_code IN (
    'company_created', 'member_joined', 'member_left', 'invitation_sent',
    'invitation_accepted', 'invite_code_redeemed', 'matchmaking_joined',
    'desks_updated', 'recruiting_updated', 'company_closed', 'structured_message',
    'activation_consent', 'company_activated', 'executive_action', 'budget_updated',
    'contract_accepted', 'contract_completed', 'contract_cancelled',
    'proposal_created', 'proposal_voted', 'proposal_executed', 'dividend_paid',
    'distress_entered', 'distress_recovered'
  ));

ALTER TABLE public.company_structured_messages DROP CONSTRAINT IF EXISTS company_structured_messages_message_code_check;
ALTER TABLE public.company_structured_messages
  ADD CONSTRAINT company_structured_messages_message_code_check CHECK (message_code IN (
    'ready_to_start', 'lets_expand', 'need_more_capital', 'focus_production',
    'focus_sales', 'review_finances', 'good_work', 'away_temporarily',
    'check_contract', 'review_proposal', 'reinvest_profits', 'increase_capacity'
  ));

-- 4. Explicit unanimous activation consent table
CREATE TABLE public.company_activation_consents (
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  config_fingerprint TEXT NOT NULL CHECK (config_fingerprint ~ '^[a-f0-9]{64}$'),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
REVOKE ALL ON TABLE public.company_activation_consents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.company_activation_consents TO authenticated;
ALTER TABLE public.company_activation_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY activation_consents_select_member ON public.company_activation_consents
  FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

-- 5. Deterministic activation configuration fingerprint
CREATE OR REPLACE FUNCTION app_private.compute_activation_fingerprint(p_company_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.companies%ROWTYPE;
  v_members_text TEXT;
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

  RETURN encode(sha256(convert_to(
    'act_v1|' || v_comp.id::text || '|' || v_comp.sector_id || '|' || v_comp.visibility
    || '|' || v_comp.max_members::text || '|' || v_comp.member_count::text
    || '|' || v_comp.config_version::text || '|' || v_members_text,
    'UTF8'
  )), 'hex');
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_activation_fingerprint(UUID) FROM PUBLIC;

-- 6. Multi-entry balanced double-entry ledger poster (deterministic ASC account UUID lock order!)
CREATE OR REPLACE FUNCTION app_private.post_multi_entry_ledger_tx(
  p_category TEXT,
  p_actor_user_id UUID,
  p_company_id UUID,
  p_operation_id UUID,
  p_config_version INTEGER,
  p_entries JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx_id UUID := gen_random_uuid();
  v_entry JSONB;
  v_acc_id UUID;
  v_dir TEXT;
  v_amt NUMERIC(24,2);
  v_debits NUMERIC(24,2) := 0;
  v_credits NUMERIC(24,2) := 0;
  v_count INTEGER := 0;
  v_acc public.financial_accounts%ROWTYPE;
  v_net_debit NUMERIC(24,2);
  v_lock_id UUID;
BEGIN
  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'invalid_ledger_entries';
  END IF;

  -- First pass: validate structure & sum equality
  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    v_acc_id := (v_entry ->> 'account_id')::uuid;
    v_dir := v_entry ->> 'direction';
    v_amt := app_private.round_half_even((v_entry ->> 'amount')::numeric, 2);
    IF v_acc_id IS NULL OR v_dir NOT IN ('debit', 'credit') OR v_amt <= 0 OR v_amt > 9999999999999999.99 THEN
      RAISE EXCEPTION 'invalid_amount';
    END IF;
    IF v_dir = 'debit' THEN v_debits := v_debits + v_amt; ELSE v_credits := v_credits + v_amt; END IF;
    v_count := v_count + 1;
  END LOOP;

  IF v_count < 2 OR v_debits <> v_credits OR v_debits <= 0 THEN
    RAISE EXCEPTION 'unbalanced_financial_transaction';
  END IF;

  -- Lock ALL distinct referenced accounts in deterministic ASC UUID order
  FOR v_lock_id IN
    SELECT DISTINCT (e ->> 'account_id')::uuid AS aid
    FROM jsonb_array_elements(p_entries) AS e
    ORDER BY aid ASC
  LOOP
    PERFORM 1 FROM public.financial_accounts WHERE id = v_lock_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'account_not_found'; END IF;
  END LOOP;

  -- Verify non-system accounts never go negative after net effect
  FOR v_lock_id IN
    SELECT DISTINCT (e ->> 'account_id')::uuid AS aid
    FROM jsonb_array_elements(p_entries) AS e
    ORDER BY aid ASC
  LOOP
    SELECT * INTO v_acc FROM public.financial_accounts WHERE id = v_lock_id;
    SELECT COALESCE(SUM(
      CASE WHEN (e ->> 'direction') = 'debit' THEN app_private.round_half_even((e ->> 'amount')::numeric, 2)
           ELSE -app_private.round_half_even((e ->> 'amount')::numeric, 2) END
    ), 0)
    INTO v_net_debit
    FROM jsonb_array_elements(p_entries) AS e
    WHERE (e ->> 'account_id')::uuid = v_lock_id;

    IF v_acc.account_kind NOT LIKE 'system_%' AND (v_acc.balance - v_net_debit) < 0 THEN
      RAISE EXCEPTION 'insufficient_funds';
    END IF;
  END LOOP;

  INSERT INTO public.financial_transactions (id, category, actor_user_id, company_id, operation_id, config_version)
  VALUES (v_tx_id, p_category, p_actor_user_id, p_company_id, p_operation_id, p_config_version);

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    v_acc_id := (v_entry ->> 'account_id')::uuid;
    v_dir := v_entry ->> 'direction';
    v_amt := app_private.round_half_even((v_entry ->> 'amount')::numeric, 2);

    INSERT INTO public.financial_ledger_entries (tx_id, account_id, direction, amount)
    VALUES (v_tx_id, v_acc_id, v_dir, v_amt);

    UPDATE public.financial_accounts
    SET balance = CASE
      WHEN account_kind LIKE 'system_%' THEN
        CASE WHEN v_dir = 'debit' THEN balance + v_amt ELSE balance - v_amt END
      ELSE
        CASE WHEN v_dir = 'debit' THEN balance - v_amt ELSE balance + v_amt END
    END,
    updated_at = now()
    WHERE id = v_acc_id;
  END LOOP;

  RETURN v_tx_id;
END;
$$;
REVOKE ALL ON FUNCTION app_private.post_multi_entry_ledger_tx(TEXT, UUID, UUID, UUID, INTEGER, JSONB) FROM PUBLIC;

-- 7. Analytical business simulation rate calculator (exact NUMERIC math, zero floats!)
CREATE OR REPLACE FUNCTION app_private.compute_company_rates(
  p_econ public.company_economy_state,
  p_sector_cfg JSONB,
  p_mkt_active BOOLEAN,
  p_focus_active BOOLEAN
)
RETURNS TABLE (
  effective_capacity NUMERIC(16,4),
  effective_demand NUMERIC(16,4),
  fulfilled_units NUMERIC(16,4),
  utilization_bps INTEGER,
  hourly_revenue NUMERIC(24,6),
  hourly_var_cost NUMERIC(24,6),
  hourly_fixed_cost NUMERIC(24,6),
  hourly_net NUMERIC(24,6)
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_unit_price NUMERIC := COALESCE((p_sector_cfg ->> 'unit_price')::numeric, 10.00);
  v_var_cost NUMERIC := COALESCE((p_sector_cfg ->> 'var_cost')::numeric, 3.00);
  v_fixed_base NUMERIC := COALESCE((p_sector_cfg ->> 'fixed_opex')::numeric, 25.00);
  v_mkt_mult NUMERIC := CASE WHEN p_mkt_active AND NOT p_econ.distress_mode THEN 1.0 + (p_econ.marketing_bonus_bps / 10000.0) ELSE 1.0 END;
  v_focus_cap NUMERIC := CASE WHEN p_focus_active AND p_econ.strategic_focus = 'growth' THEN 1.10 ELSE 1.0 END;
  v_focus_dem NUMERIC := CASE WHEN p_focus_active AND p_econ.strategic_focus = 'growth' THEN 1.12 ELSE 1.0 END;
  v_focus_eff NUMERIC := CASE WHEN p_focus_active AND p_econ.strategic_focus = 'efficiency' THEN 0.88 ELSE 1.0 END;
  v_focus_qual NUMERIC := CASE WHEN p_focus_active AND p_econ.strategic_focus = 'quality' THEN 1.10 ELSE 1.0 END;
  v_opt_mult NUMERIC := 1.0 - LEAST(0.35, p_econ.cost_opt_bps / 10000.0);
  v_eff_cap NUMERIC;
  v_eff_dem NUMERIC;
  v_ful NUMERIC;
  v_util INTEGER;
  v_rev NUMERIC;
  v_vcost NUMERIC;
  v_fcost NUMERIC;
BEGIN
  v_eff_cap := p_econ.capacity_units * (1.0 + (p_econ.expansion_tier - 1) * 0.25) * v_focus_cap;
  v_eff_dem := p_econ.base_demand_units * v_mkt_mult
    * (1.0 + (p_econ.quality_score - 50.0) / 250.0)
    * (1.0 + (p_econ.reputation_score - 50.0) / 300.0)
    * v_focus_dem;
  v_ful := LEAST(v_eff_cap, GREATEST(0, v_eff_dem));
  v_util := CASE WHEN v_eff_cap > 0 THEN LEAST(10000, GREATEST(0, floor((v_ful / v_eff_cap) * 10000)::int)) ELSE 0 END;

  v_rev := v_ful * v_unit_price * (1.0 + (p_econ.quality_score - 50.0) / 500.0) * v_focus_qual;
  v_vcost := v_ful * v_var_cost * v_opt_mult * v_focus_eff / GREATEST(0.5, 1.0 + (p_econ.efficiency_score - 50.0) / 200.0);
  v_fcost := v_fixed_base * (1.0 + (p_econ.expansion_tier - 1) * 0.20) * v_opt_mult * v_focus_eff
    * (CASE WHEN p_econ.distress_mode THEN 0.60 ELSE 1.0 END);

  RETURN QUERY SELECT
    round(v_eff_cap, 4),
    round(v_eff_dem, 4),
    round(v_ful, 4),
    v_util,
    round(v_rev, 6),
    round(v_vcost, 6),
    round(v_fcost, 6),
    round(v_rev - v_vcost - v_fcost, 6);
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_company_rates(public.company_economy_state, JSONB, BOOLEAN, BOOLEAN) FROM PUBLIC;

-- 8. Extend settle_company_locked (preserves exact sim_version=1 behavior + adds analytical sim_version=2!)
CREATE OR REPLACE FUNCTION app_private.settle_company_locked(
  p_company_id UUID,
  p_now TIMESTAMPTZ,
  p_cap_hours NUMERIC DEFAULT 72
)
RETURNS NUMERIC(24,2)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_econ public.company_economy_state%ROWTYPE;
  v_comp public.companies%ROWTYPE;
  v_sector_cfg JSONB;
  v_raw_elapsed NUMERIC;
  v_capped_elapsed NUMERIC;
  v_cap_sec NUMERIC := GREATEST(0, p_cap_hours * 3600.0);
  v_mkt_sec NUMERIC := 0;
  v_base_sec NUMERIC;
  v_gross_exact NUMERIC(24,8);
  v_opex_exact NUMERIC(24,8);
  v_net_exact NUMERIC(24,8);
  v_credit NUMERIC(24,2) := 0.00;
  v_new_rem NUMERIC(24,8);
  -- sim_version=2 variables
  v_end_ts TIMESTAMPTZ;
  v_t_cursor TIMESTAMPTZ;
  v_t_next TIMESTAMPTZ;
  v_seg_sec NUMERIC;
  v_rates RECORD;
  v_acc_net NUMERIC(24,8) := 0;
  v_acc_units NUMERIC(24,6) := 0;
  v_acc_rev NUMERIC(24,6) := 0;
  v_cur_bal NUMERIC(24,2);
  v_debit NUMERIC(24,2);
  v_entered_distress BOOLEAN := FALSE;
  v_recovered_distress BOOLEAN := FALSE;
  v_delta_profit NUMERIC(24,2) := 0.00;
BEGIN
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  v_raw_elapsed := EXTRACT(EPOCH FROM (p_now - v_econ.last_settled_at));
  IF v_raw_elapsed <= 0 THEN
    RETURN 0.00;
  END IF;

  v_capped_elapsed := LEAST(v_cap_sec, v_raw_elapsed);

  -- Legacy Phase 2.1 exact compatibility path
  IF v_econ.sim_version < 2 THEN
    IF v_econ.marketing_bonus_bps > 0
       AND v_econ.marketing_ends_at IS NOT NULL
       AND v_econ.marketing_ends_at > v_econ.last_settled_at THEN
      v_mkt_sec := LEAST(
        v_capped_elapsed,
        GREATEST(0, EXTRACT(EPOCH FROM (v_econ.marketing_ends_at - v_econ.last_settled_at)))
      );
    END IF;
    v_base_sec := v_capped_elapsed - v_mkt_sec;

    v_gross_exact :=
      (v_econ.base_hourly_revenue * (v_base_sec / 3600.0)) +
      (v_econ.base_hourly_revenue * (1.0 + v_econ.marketing_bonus_bps / 10000.0) * (v_mkt_sec / 3600.0));
    v_opex_exact := v_econ.base_hourly_opex * (v_capped_elapsed / 3600.0);
    v_net_exact := GREATEST(0, v_gross_exact - v_opex_exact) + v_econ.settlement_remainder;

    v_credit := floor(v_net_exact * 100.0) / 100.0;
    v_new_rem := v_net_exact - v_credit;

    IF v_credit > 0 THEN
      PERFORM app_private.post_balanced_ledger_tx(
        'lazy_settlement_net', NULL, p_company_id, NULL, v_comp.config_version,
        '00000000-0000-4000-a000-000000000002', v_econ.operating_account_id, v_credit
      );
    END IF;

    UPDATE public.company_economy_state
    SET last_settled_at = p_now,
        settlement_remainder = v_new_rem,
        marketing_bonus_bps = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN 0 ELSE marketing_bonus_bps END,
        marketing_ends_at = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN NULL ELSE marketing_ends_at END,
        state_version = state_version + 1
    WHERE company_id = p_company_id;

    RETURN v_credit;
  END IF;

  -- Recruiting/closed companies do not accrue operational earnings
  IF v_comp.status <> 'active' AND v_comp.status <> 'expanding' THEN
    UPDATE public.company_economy_state SET last_settled_at = p_now WHERE company_id = p_company_id;
    RETURN 0.00;
  END IF;

  SELECT g.params -> 'sectors' -> v_comp.sector_id
  INTO v_sector_cfg
  FROM public.game_config_versions g
  WHERE g.version_id = v_comp.config_version;

  -- Split interval across marketing_ends_at and strategic_focus_ends_at boundaries (exact analytical integration!)
  v_t_cursor := v_econ.last_settled_at;
  v_end_ts := v_econ.last_settled_at + make_interval(secs => v_capped_elapsed);

  WHILE v_t_cursor < v_end_ts LOOP
    v_t_next := v_end_ts;
    IF v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_t_cursor AND v_econ.marketing_ends_at < v_t_next THEN
      v_t_next := v_econ.marketing_ends_at;
    END IF;
    IF v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > v_t_cursor AND v_econ.strategic_focus_ends_at < v_t_next THEN
      v_t_next := v_econ.strategic_focus_ends_at;
    END IF;

    v_seg_sec := EXTRACT(EPOCH FROM (v_t_next - v_t_cursor));
    IF v_seg_sec > 0 THEN
      SELECT * INTO v_rates FROM app_private.compute_company_rates(
        v_econ,
        v_sector_cfg,
        (v_econ.marketing_bonus_bps > 0 AND v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_t_cursor),
        (v_econ.strategic_focus <> 'balanced' AND v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > v_t_cursor)
      );
      v_acc_net := v_acc_net + (v_rates.hourly_net * (v_seg_sec / 3600.0));
      v_acc_units := v_acc_units + (v_rates.fulfilled_units * (v_seg_sec / 3600.0));
      v_acc_rev := v_acc_rev + (v_rates.hourly_revenue * (v_seg_sec / 3600.0));
    END IF;

    v_t_cursor := v_t_next;
  END LOOP;

  v_net_exact := v_acc_net + v_econ.settlement_remainder;
  IF v_net_exact >= 0 THEN
    v_credit := floor(v_net_exact * 100.0) / 100.0;
    v_new_rem := v_net_exact - v_credit;
    IF v_credit > 0 THEN
      PERFORM app_private.post_balanced_ledger_tx(
        'lazy_settlement_net', NULL, p_company_id, NULL, v_comp.config_version,
        '00000000-0000-4000-a000-000000000002', v_econ.operating_account_id, v_credit
      );
      v_delta_profit := v_credit;
      IF v_econ.distress_mode THEN
        v_recovered_distress := TRUE;
      END IF;
    END IF;
  ELSE
    -- Operating loss: debit capped at current balance (NEVER negative spendable balance!)
    SELECT balance INTO v_cur_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;
    v_debit := LEAST(v_cur_bal, floor(abs(v_net_exact) * 100.0) / 100.0);
    IF v_debit > 0 THEN
      PERFORM app_private.post_balanced_ledger_tx(
        'lazy_settlement_loss', NULL, p_company_id, NULL, v_comp.config_version,
        v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_debit
      );
      v_delta_profit := -v_debit;
    END IF;
    IF (v_cur_bal - v_debit) <= 0.00 THEN
      v_new_rem := 0;
      IF NOT v_econ.distress_mode THEN
        v_entered_distress := TRUE;
      END IF;
    ELSE
      v_new_rem := v_net_exact + v_debit;
    END IF;
    v_credit := -v_debit;
  END IF;

  -- Accrue units & revenue into any accepted contract (Migration 9 creates company_contracts)
  IF to_regclass('public.company_contracts') IS NOT NULL AND (v_acc_units > 0 OR v_acc_rev > 0) THEN
    EXECUTE
      'UPDATE public.company_contracts
       SET progress_units = progress_units + $2,
           progress_revenue = progress_revenue + $3
       WHERE company_id = $1 AND status = ''accepted'' AND expires_at > $4'
    USING p_company_id, round(v_acc_units, 2), round(v_acc_rev, 2), p_now;
  END IF;

  UPDATE public.company_economy_state
  SET last_settled_at = p_now,
      settlement_remainder = v_new_rem,
      cumulative_operating_profit = cumulative_operating_profit + v_delta_profit,
      marketing_bonus_bps = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN 0 ELSE marketing_bonus_bps END,
      active_campaign_code = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN NULL ELSE active_campaign_code END,
      marketing_ends_at = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN NULL ELSE marketing_ends_at END,
      strategic_focus = CASE WHEN strategic_focus_ends_at IS NOT NULL AND strategic_focus_ends_at <= p_now THEN 'balanced' ELSE strategic_focus END,
      strategic_focus_ends_at = CASE WHEN strategic_focus_ends_at IS NOT NULL AND strategic_focus_ends_at <= p_now THEN NULL ELSE strategic_focus_ends_at END,
      distress_mode = CASE
        WHEN v_entered_distress THEN TRUE
        WHEN v_recovered_distress THEN FALSE
        ELSE distress_mode
      END,
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  IF v_entered_distress THEN
    PERFORM app_private.log_company_activity(p_company_id, NULL, 'distress_entered', '{}'::jsonb);
  ELSIF v_recovered_distress THEN
    PERFORM app_private.log_company_activity(p_company_id, NULL, 'distress_recovered', '{}'::jsonb);
  END IF;

  RETURN v_credit;
END;
$$;

-- 9. Phase 2.3.1 Activation Consent & Atomic Company Activation RPCs
CREATE OR REPLACE FUNCTION public.rpc_accept_activation_consent(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_comp public.companies%ROWTYPE;
  v_fp TEXT;
  v_accepted_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.status <> 'ready' THEN RAISE EXCEPTION 'company_not_ready'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_fp := app_private.compute_activation_fingerprint(p_company_id);

  -- Clear stale consents from any previous fingerprint automatically
  DELETE FROM public.company_activation_consents
  WHERE company_id = p_company_id AND config_fingerprint <> v_fp;

  INSERT INTO public.company_activation_consents (company_id, user_id, config_fingerprint, accepted_at)
  VALUES (p_company_id, v_uid, v_fp, now())
  ON CONFLICT (company_id, user_id)
  DO UPDATE SET config_fingerprint = v_fp, accepted_at = now();

  SELECT COUNT(*)::int INTO v_accepted_count
  FROM public.company_activation_consents c
  JOIN public.company_members cm ON cm.company_id = c.company_id AND cm.user_id = c.user_id
  WHERE c.company_id = p_company_id AND cm.status = 'active' AND c.config_fingerprint = v_fp;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'activation_consent',
    jsonb_build_object('accepted', v_accepted_count, 'required', v_comp.member_count)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'fingerprint', v_fp,
    'accepted_count', v_accepted_count,
    'required_count', v_comp.member_count,
    'unanimous_ready', (v_accepted_count >= v_comp.member_count AND v_comp.member_count >= 2)
  );
END;
$$;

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

  -- Lock economy row and load authoritative sector configuration
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
  v_grant_op := app_private.round_half_even(COALESCE((v_cfg ->> 'starter_founder_operating')::numeric, 1000.00), 2);
  v_grant_res := app_private.round_half_even(COALESCE((v_cfg ->> 'starter_founder_restricted')::numeric, 1500.00), 2);

  -- Grant one-time lifetime starter capital per eligible founding member (anti-farming!)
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

  -- Finalize ownership permanently & initialize analytical sim_version = 2 baseline!
  UPDATE public.companies
  SET status = 'active',
      ownership_finalized = TRUE,
      updated_at = now()
  WHERE id = p_company_id;

  UPDATE public.company_economy_state
  SET sim_version = 2,
      capacity_units = COALESCE((v_sector_cfg ->> 'base_cap')::numeric, 24.00),
      base_demand_units = COALESCE((v_sector_cfg ->> 'base_demand')::numeric, 18.00),
      last_settled_at = clock_timestamp(),
      settlement_remainder = 0,
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  -- Invalidate pending invitations/invite codes once ownership is finalized
  UPDATE public.company_invitations SET status = 'cancelled', responded_at = now()
  WHERE company_id = p_company_id AND status = 'pending';
  UPDATE public.company_invite_codes SET status = 'revoked'
  WHERE company_id = p_company_id AND status = 'active';

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'company_activated',
    jsonb_build_object('operating_funded', v_funded_op::text, 'restricted_funded', v_funded_res::text)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', p_company_id,
    'status', 'active',
    'ownership_finalized', true,
    'operating_funded', to_char(v_funded_op, 'FM9999999999999999999990.00'),
    'restricted_funded', to_char(v_funded_res, 'FM9999999999999999999990.00'),
    'tx_id', v_tx_id
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'activate_company', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- Minimal explicit grants
REVOKE ALL ON FUNCTION public.rpc_accept_activation_consent(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_activate_company(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_accept_activation_consent(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_activate_company(UUID, UUID) TO authenticated;
