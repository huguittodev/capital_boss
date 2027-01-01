-- Phase 2.3.7.1 Migration 19: Cooperative Gameplay Balancing, Tech Studio Differentiation
-- (Recurring Maintenance Retainers), Authoritative Contract Requirements & Provisional 3-Company Cap.
-- Forward-only migration preserving game_config_versions 1, 2, 3 and all legacy companies/histories intact.

-- 1. Add capped recurring maintenance retainer column for Tech Studio delivered projects
ALTER TABLE public.company_economy_state
  ADD COLUMN IF NOT EXISTS maintenance_retainer_hourly NUMERIC(24,2) NOT NULL DEFAULT 0.00
  CHECK (maintenance_retainer_hourly >= 0);

-- 2. Seed version 4 authoritative economic configuration (keeps v1, v2, v3 completely intact!)
UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;
INSERT INTO public.game_config_versions (version_id, is_active, params)
VALUES (
  4,
  TRUE,
  '{
    "settlement_cap_hours": 72,
    "company_creation_fee": "0.00",
    "max_company_members": 4,
    "max_active_companies_per_player": 3,
    "enforce_distinct_sectors_for_new": false,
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
    "contract_daily_cap": 5,
    "contract_cancel_cooldown_hours": 2,
    "maintenance_retainer_cap_hourly": "250.00",
    "sectors": {
      "artisan_roastery": {
        "base_rev": "120.00",
        "base_opex": "40.00",
        "base_cap": 24,
        "base_demand": 22,
        "unit_price": "8.00",
        "var_cost": "3.00",
        "fixed_opex": "20.00",
        "quality_price_div": 120,
        "quality_demand_div": 140,
        "reputation_demand_div": 120,
        "efficiency_var_div": 100,
        "expansion_cap_step": 0.30,
        "expansion_demand_step": 0.25,
        "expansion_opex_step": 0.20,
        "staff_cap_per_level": 8,
        "retainer_enabled": false
      },
      "tech_studio": {
        "base_rev": "380.00",
        "base_opex": "60.00",
        "base_cap": 16,
        "base_demand": 14,
        "unit_price": "34.00",
        "var_cost": "7.00",
        "fixed_opex": "58.00",
        "quality_price_div": 110,
        "quality_demand_div": 130,
        "reputation_demand_div": 120,
        "efficiency_var_div": 100,
        "expansion_cap_step": 0.30,
        "expansion_demand_step": 0.25,
        "expansion_opex_step": 0.20,
        "staff_cap_per_level": 6,
        "retainer_enabled": true
      },
      "clean_manufacturing": {
        "base_rev": "160.00",
        "base_opex": "60.00",
        "base_cap": 40,
        "base_demand": 30,
        "unit_price": "10.50",
        "var_cost": "4.80",
        "fixed_opex": "48.00"
      }
    },
    "actions": {
      "capacity_upgrade_lv2": { "cost": "500.00", "rev_mult": 1.30, "opex_mult": 1.18 }
    },
    "executive_actions": {
      "ops_expand_capacity": { "desk": "operations", "budget": "ops", "base_cost": "260.00", "cost_mult": 1.42, "max_level": 10, "min_level": 1, "cap_add": 8, "xp": 30 },
      "ops_boost_efficiency": { "desk": "operations", "budget": "ops", "base_cost": "240.00", "cost_mult": 1.40, "max_level": 10, "min_level": 1, "eff_add": 10, "xp": 25 },
      "ops_improve_quality": { "desk": "operations", "budget": "ops", "base_cost": "280.00", "cost_mult": 1.42, "max_level": 10, "min_level": 1, "qual_add": 10, "xp": 30 },
      "mkt_local_campaign": { "desk": "marketing", "budget": "mkt", "cost": "120.00", "duration_hours": 6, "cooldown_hours": 2, "demand_bps": 4000, "rep_add": 4, "min_level": 1, "xp": 25 },
      "mkt_brand_campaign": { "desk": "marketing", "budget": "mkt", "cost": "300.00", "duration_hours": 10, "cooldown_hours": 4, "demand_bps": 6500, "rep_add": 8, "min_level": 2, "xp": 45 },
      "mkt_reputation_pr": { "desk": "marketing", "budget": "mkt", "base_cost": "260.00", "cost_mult": 1.40, "max_level": 10, "min_level": 1, "rep_add": 12, "xp": 30 },
      "fin_optimize_overhead": { "desk": "finance", "budget": "ceo", "base_cost": "240.00", "cost_mult": 1.45, "max_level": 8, "min_level": 1, "cost_opt_bps_add": 450, "xp": 25 },
      "fin_cost_restructure": { "desk": "finance", "budget": "ceo", "cost": "100.00", "cooldown_hours": 12, "min_level": 1, "xp": 15 },
      "ceo_focus_growth": { "desk": "ceo", "budget": "ceo", "cost": "100.00", "duration_hours": 12, "min_level": 1, "focus": "growth", "xp": 20 },
      "ceo_focus_efficiency": { "desk": "ceo", "budget": "ceo", "cost": "100.00", "duration_hours": 12, "min_level": 1, "focus": "efficiency", "xp": 20 },
      "ceo_focus_quality": { "desk": "ceo", "budget": "ceo", "cost": "100.00", "duration_hours": 12, "min_level": 1, "focus": "quality", "xp": 20 },
      "ceo_company_expansion": { "desk": "ceo", "budget": "ceo", "base_cost": "900.00", "cost_mult": 1.75, "max_level": 5, "min_level": 2, "xp": 90 }
    },
    "contract_templates": {
      "artisan_roastery": {
        "starter": { "target_units": 3, "reward": "180.00", "xp": 50, "duration_hours": 4 },
        "steady": { "demand_mult": 1.2, "min_units": 12, "base_reward": "320.00", "reward_scale": 0.35, "base_xp": 60, "xp_per_lvl": 15, "duration_hours": 8 },
        "rush": { "cap_mult": 1.25, "min_units": 18, "base_reward": "580.00", "reward_scale": 0.40, "base_xp": 90, "xp_per_lvl": 15, "duration_hours": 16 },
        "artisan": { "demand_mult": 1.3, "min_units": 16, "base_reward": "540.00", "reward_scale": 0.40, "base_xp": 85, "xp_per_lvl": 15, "duration_hours": 16 }
      },
      "tech_studio": {
        "starter": { "target_revenue": "120.00", "min_quality": 50, "reward": "480.00", "retainer_hourly": "12.00", "xp": 60, "duration_hours": 6 },
        "quick": { "rev_per_lvl": "550.00", "min_quality": 50, "base_reward": "900.00", "reward_scale": 0.35, "retainer_hourly": "18.00", "base_xp": 75, "xp_per_lvl": 15, "duration_hours": 12 },
        "premium": { "rev_per_lvl": "1100.00", "base_reward": "1650.00", "reward_scale": 0.40, "retainer_hourly": "30.00", "base_xp": 105, "xp_per_lvl": 15, "duration_hours": 24 },
        "enterprise": { "rev_per_lvl": "1800.00", "min_level": 2, "base_reward": "2400.00", "reward_scale": 0.40, "retainer_hourly": "40.00", "base_xp": 130, "xp_per_lvl": 20, "duration_hours": 36 }
      }
    }
  }'::jsonb
)
ON CONFLICT (version_id) DO UPDATE
SET is_active = TRUE, params = EXCLUDED.params;

-- 3. Config-driven rate calculator (100% backward-compatible defaults for v1/v2/v3 + recurring retainers!)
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
  v_qual_price_div NUMERIC := GREATEST(1, COALESCE((p_sector_cfg ->> 'quality_price_div')::numeric, 500));
  v_qual_dem_div NUMERIC := GREATEST(1, COALESCE((p_sector_cfg ->> 'quality_demand_div')::numeric, 250));
  v_rep_dem_div NUMERIC := GREATEST(1, COALESCE((p_sector_cfg ->> 'reputation_demand_div')::numeric, 300));
  v_eff_var_div NUMERIC := GREATEST(1, COALESCE((p_sector_cfg ->> 'efficiency_var_div')::numeric, 200));
  v_exp_cap_step NUMERIC := COALESCE((p_sector_cfg ->> 'expansion_cap_step')::numeric, 0.25);
  v_exp_dem_step NUMERIC := COALESCE((p_sector_cfg ->> 'expansion_demand_step')::numeric, 0.0);
  v_exp_opex_step NUMERIC := COALESCE((p_sector_cfg ->> 'expansion_opex_step')::numeric, 0.20);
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
  v_retainer NUMERIC := COALESCE(p_econ.maintenance_retainer_hourly, 0.00) * (CASE WHEN p_econ.distress_mode THEN 0.50 ELSE 1.0 END);
  v_vcost NUMERIC;
  v_fcost NUMERIC;
BEGIN
  v_eff_cap := p_econ.capacity_units * (1.0 + (p_econ.expansion_tier - 1) * v_exp_cap_step) * v_focus_cap;
  v_eff_dem := p_econ.base_demand_units * (1.0 + (p_econ.expansion_tier - 1) * v_exp_dem_step) * v_mkt_mult
    * (1.0 + (p_econ.quality_score - 50.0) / v_qual_dem_div)
    * (1.0 + (p_econ.reputation_score - 50.0) / v_rep_dem_div)
    * v_focus_dem;
  v_ful := LEAST(v_eff_cap, GREATEST(0, v_eff_dem));
  v_util := CASE WHEN v_eff_cap > 0 THEN LEAST(10000, GREATEST(0, floor((v_ful / v_eff_cap) * 10000)::int)) ELSE 0 END;

  v_rev := (v_ful * v_unit_price * (1.0 + (p_econ.quality_score - 50.0) / v_qual_price_div) * v_focus_qual) + v_retainer;
  v_vcost := v_ful * v_var_cost * v_opt_mult * v_focus_eff / GREATEST(0.5, 1.0 + (p_econ.efficiency_score - 50.0) / v_eff_var_div);
  v_fcost := v_fixed_base * (1.0 + (p_econ.expansion_tier - 1) * v_exp_opex_step) * v_opt_mult * v_focus_eff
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

-- 4. Update project_company_state_at to use config-driven expansion_cap_step & expose maintenance_retainer_hourly
CREATE OR REPLACE FUNCTION app_private.project_company_state_at(
  p_company_id UUID,
  p_now TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_exp_cap_step NUMERIC := 0.25;
  v_op_bal NUMERIC(24,2);
  v_res_bal NUMERIC(24,2);
  v_cap_hours NUMERIC;
  v_cap_sec NUMERIC;
  v_cap_ends_at TIMESTAMPTZ;
  v_raw_elapsed NUMERIC;
  v_capped_elapsed NUMERIC;
  v_end_ts TIMESTAMPTZ;
  v_t_cursor TIMESTAMPTZ;
  v_t_next TIMESTAMPTZ;
  v_seg_sec NUMERIC;
  v_rates RECORD;
  v_now_rates RECORD;
  v_ct public.company_contracts%ROWTYPE;
  v_has_ct BOOLEAN := FALSE;
  v_acc_net_sec NUMERIC(28,8) := 0;
  v_acc_units_sec NUMERIC(28,8) := 0;
  v_acc_rev_sec NUMERIC(28,8) := 0;
  v_ct_units_pre_sec NUMERIC(28,8) := 0;
  v_ct_rev_pre_sec NUMERIC(28,8) := 0;
  v_net_exact NUMERIC(24,8) := 0;
  v_credit NUMERIC(24,2) := 0.00;
  v_delta_profit NUMERIC(24,2) := 0.00;
  v_new_rem NUMERIC(24,8);
  v_entered_distress BOOLEAN := FALSE;
  v_recovered_distress BOOLEAN := FALSE;
  v_eff_op_bal NUMERIC(24,2);
  v_eff_cum_profit NUMERIC(24,2);
  v_eff_cum_div NUMERIC(24,2);
  v_eff_distress BOOLEAN;
  v_mkt_active_now BOOLEAN;
  v_focus_active_now BOOLEAN;
  v_perm_cap NUMERIC(16,4);
  v_reserve NUMERIC(24,2);
  v_distributable NUMERIC(24,2);
  v_next_rate_change TIMESTAMPTZ := NULL;
  v_interval_sec NUMERIC;
  v_elapsed_batches INTEGER := 0;
  v_new_last_auto_at TIMESTAMPTZ;
  v_next_auto_at TIMESTAMPTZ := NULL;
  v_eligible_surplus NUMERIC(24,2) := 0.00;
  v_raw_payout NUMERIC(24,8) := 0;
  v_payout_candidate NUMERIC(24,2) := 0.00;
  v_pending_payout NUMERIC(24,2) := 0.00;
  v_new_watermark NUMERIC(24,2);
  v_new_carry NUMERIC(24,8);
  v_new_cycle_count INTEGER;
  v_ct_eff_units NUMERIC(14,2) := 0;
  v_ct_eff_rev NUMERIC(24,2) := 0;
  v_ct_met_before_exp BOOLEAN := FALSE;
  v_ct_claimable BOOLEAN := FALSE;
  v_ct_expired_unmet BOOLEAN := FALSE;
  v_ct_json JSONB := NULL;
BEGIN
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
  v_exp_cap_step := COALESCE((v_sector_cfg ->> 'expansion_cap_step')::numeric, 0.25);

  SELECT balance INTO v_op_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;
  SELECT balance INTO v_res_bal FROM public.financial_accounts WHERE id = v_econ.restricted_capital_account_id;

  v_cap_hours := COALESCE((v_cfg ->> 'settlement_cap_hours')::numeric, 72);
  v_cap_sec := GREATEST(0, v_cap_hours * 3600.0);
  v_cap_ends_at := v_econ.last_settled_at + make_interval(secs => v_cap_sec);
  v_new_rem := v_econ.settlement_remainder;
  v_new_watermark := v_econ.auto_payout_profit_watermark;
  v_new_carry := v_econ.auto_payout_carry;
  v_new_cycle_count := v_econ.auto_payout_cycle_count;
  v_new_last_auto_at := v_econ.last_auto_payout_at;

  SELECT * INTO v_ct
  FROM public.company_contracts
  WHERE company_id = p_company_id AND status = 'accepted'
  LIMIT 1;
  v_has_ct := FOUND;

  v_raw_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (p_now - v_econ.last_settled_at)));
  v_capped_elapsed := LEAST(v_cap_sec, v_raw_elapsed);
  v_end_ts := v_econ.last_settled_at + make_interval(secs => v_capped_elapsed);

  IF v_econ.sim_version >= 2 AND v_comp.status IN ('active', 'expanding') AND v_capped_elapsed > 0 THEN
    v_t_cursor := v_econ.last_settled_at;
    WHILE v_t_cursor < v_end_ts LOOP
      v_t_next := v_end_ts;
      IF v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_t_cursor AND v_econ.marketing_ends_at < v_t_next THEN
        v_t_next := v_econ.marketing_ends_at;
      END IF;
      IF v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > v_t_cursor AND v_econ.strategic_focus_ends_at < v_t_next THEN
        v_t_next := v_econ.strategic_focus_ends_at;
      END IF;
      IF v_has_ct AND v_ct.expires_at IS NOT NULL AND v_ct.expires_at > v_t_cursor AND v_ct.expires_at < v_t_next THEN
        v_t_next := v_ct.expires_at;
      END IF;

      v_seg_sec := EXTRACT(EPOCH FROM (v_t_next - v_t_cursor));
      IF v_seg_sec > 0 THEN
        SELECT * INTO v_rates FROM app_private.compute_company_rates(
          v_econ,
          v_sector_cfg,
          (v_econ.marketing_bonus_bps > 0 AND v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_t_cursor),
          (v_econ.strategic_focus <> 'balanced' AND v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > v_t_cursor)
        );
        v_acc_net_sec := v_acc_net_sec + (v_rates.hourly_net * v_seg_sec);
        v_acc_units_sec := v_acc_units_sec + (v_rates.fulfilled_units * v_seg_sec);
        v_acc_rev_sec := v_acc_rev_sec + (v_rates.hourly_revenue * v_seg_sec);

        IF v_has_ct AND v_ct.expires_at IS NOT NULL AND v_t_cursor < v_ct.expires_at THEN
          v_ct_units_pre_sec := v_ct_units_pre_sec + (v_rates.fulfilled_units * v_seg_sec);
          v_ct_rev_pre_sec := v_ct_rev_pre_sec + (v_rates.hourly_revenue * v_seg_sec);
        END IF;
      END IF;
      v_t_cursor := v_t_next;
    END LOOP;

    v_net_exact := round(v_acc_net_sec / 3600.0, 8) + v_econ.settlement_remainder;
    IF v_net_exact >= 0 THEN
      v_credit := floor(round(v_net_exact, 6) * 100.0) / 100.0;
      v_new_rem := v_net_exact - v_credit;
      IF v_credit > 0 THEN
        v_delta_profit := v_credit;
        IF v_econ.distress_mode THEN
          v_recovered_distress := TRUE;
        END IF;
      END IF;
    ELSE
      v_credit := -LEAST(v_op_bal, floor(round(abs(v_net_exact), 6) * 100.0) / 100.0);
      v_delta_profit := v_credit;
      IF (v_op_bal + v_credit) <= 0.00 THEN
        v_new_rem := 0;
        IF NOT v_econ.distress_mode THEN
          v_entered_distress := TRUE;
        END IF;
      ELSE
        v_new_rem := v_net_exact - v_credit;
      END IF;
    END IF;
  END IF;

  v_eff_op_bal := GREATEST(0.00, v_op_bal + v_credit);
  v_eff_cum_profit := v_econ.cumulative_operating_profit + v_delta_profit;
  v_eff_cum_div := v_econ.cumulative_dividends_paid;
  v_eff_distress := CASE
    WHEN v_entered_distress THEN TRUE
    WHEN v_recovered_distress THEN FALSE
    ELSE v_econ.distress_mode
  END;

  v_mkt_active_now := (v_econ.marketing_bonus_bps > 0 AND v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > p_now);
  v_focus_active_now := (v_econ.strategic_focus <> 'balanced' AND v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > p_now);

  v_econ.distress_mode := v_eff_distress;
  SELECT * INTO v_now_rates FROM app_private.compute_company_rates(
    v_econ, v_sector_cfg, v_mkt_active_now, v_focus_active_now
  );

  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * v_exp_cap_step), 4);

  IF v_mkt_active_now THEN
    v_next_rate_change := v_econ.marketing_ends_at;
  END IF;
  IF v_focus_active_now AND (v_next_rate_change IS NULL OR v_econ.strategic_focus_ends_at < v_next_rate_change) THEN
    v_next_rate_change := v_econ.strategic_focus_ends_at;
  END IF;

  v_reserve := GREATEST(
    COALESCE((v_cfg ->> 'reserve_min_amount')::numeric, 200.00),
    app_private.round_half_even(COALESCE((v_cfg ->> 'reserve_fixed_opex_hours')::numeric, 6) * v_now_rates.hourly_fixed_cost, 2)
  );
  v_distributable := GREATEST(0.00, LEAST(
    v_eff_op_bal - v_reserve,
    v_eff_cum_profit - v_eff_cum_div
  ));

  IF v_econ.sim_version >= 2 AND v_comp.status IN ('active', 'expanding') AND v_econ.auto_payout_bps > 0 THEN
    IF v_econ.last_auto_payout_at IS NULL THEN
      v_new_last_auto_at := v_econ.last_settled_at;
    END IF;
    v_interval_sec := GREATEST(300, v_econ.auto_payout_interval_minutes * 60.0);
    IF p_now > v_new_last_auto_at THEN
      v_elapsed_batches := floor(EXTRACT(EPOCH FROM (p_now - v_new_last_auto_at)) / v_interval_sec)::int;
    END IF;

    IF v_elapsed_batches >= 1 THEN
      v_new_last_auto_at := v_new_last_auto_at + make_interval(secs => (v_elapsed_batches * v_interval_sec));
      v_eligible_surplus := GREATEST(0.00, v_eff_cum_profit - v_econ.auto_payout_profit_watermark);
      IF v_eligible_surplus > 0 THEN
        v_raw_payout := round(v_eligible_surplus * (v_econ.auto_payout_bps::numeric / 10000.0), 8) + v_econ.auto_payout_carry;
        v_payout_candidate := floor(v_raw_payout * 100.0) / 100.0;
        IF v_payout_candidate > 0 AND v_distributable > 0 THEN
          IF v_payout_candidate <= v_distributable THEN
            v_pending_payout := v_payout_candidate;
            v_new_carry := v_raw_payout - v_pending_payout;
            v_new_watermark := GREATEST(v_econ.auto_payout_profit_watermark, v_eff_cum_profit);
          ELSE
            v_pending_payout := v_distributable;
            v_new_carry := 0;
            v_new_watermark := LEAST(
              v_eff_cum_profit,
              v_econ.auto_payout_profit_watermark + round(v_pending_payout * 10000.0 / v_econ.auto_payout_bps::numeric, 2)
            );
          END IF;
          v_new_cycle_count := v_econ.auto_payout_cycle_count + 1;
        END IF;
      END IF;
    END IF;
    v_next_auto_at := v_new_last_auto_at + make_interval(secs => v_interval_sec);
  END IF;

  IF v_has_ct THEN
    v_ct_eff_units := v_ct.progress_units + round(v_ct_units_pre_sec / 3600.0, 2);
    v_ct_eff_rev := v_ct.progress_revenue + round(v_ct_rev_pre_sec / 3600.0, 2);
    v_ct_met_before_exp := (
      v_ct.met_deadline_at IS NOT NULL
      OR (
        v_ct_eff_units >= v_ct.target_units
        AND v_ct_eff_rev >= v_ct.target_revenue
        AND v_econ.quality_score >= v_ct.min_quality
        AND v_perm_cap >= v_ct.min_capacity
        AND v_econ.efficiency_score >= v_ct.min_efficiency
        AND (v_ct.expires_at IS NULL OR v_econ.last_settled_at < v_ct.expires_at)
      )
    );
    IF v_ct.met_deadline_at IS NULL AND v_ct.expires_at IS NOT NULL AND v_ct.expires_at <= p_now THEN
      IF NOT v_ct_met_before_exp THEN
        v_ct_expired_unmet := TRUE;
      END IF;
    END IF;
    v_ct_claimable := (v_ct_met_before_exp AND NOT v_ct_expired_unmet AND v_ct.reward_tx_id IS NULL);
    v_ct_json := jsonb_build_object(
      'id', v_ct.id,
      'effective_progress_units', v_ct_eff_units,
      'effective_progress_revenue', to_char(v_ct_eff_rev, 'FM9999999999999999999990.00'),
      'added_units_pre_expiry', round(v_ct_units_pre_sec / 3600.0, 2),
      'added_revenue_pre_expiry', round(v_ct_rev_pre_sec / 3600.0, 2),
      'completed_before_expiry', v_ct_met_before_exp,
      'is_claimable', v_ct_claimable,
      'expired_unmet', v_ct_expired_unmet
    );
  END IF;

  RETURN jsonb_build_object(
    'server_now', p_now,
    'state_version', v_econ.state_version,
    'last_settled_at', v_econ.last_settled_at,
    'cap_ends_at', v_cap_ends_at,
    'next_rate_change_at', v_next_rate_change,
    'settled_operating_balance', to_char(v_op_bal, 'FM9999999999999999999990.00'),
    'pending_net_credit', to_char(v_credit, 'FM9999999999999999999990.00'),
    'delta_profit', to_char(v_delta_profit, 'FM9999999999999999999990.00'),
    'new_settlement_remainder', v_new_rem::text,
    'entered_distress', v_entered_distress,
    'recovered_distress', v_recovered_distress,
    'effective_distress', v_eff_distress,
    'effective_operating_balance_pre_payout', to_char(v_eff_op_bal, 'FM9999999999999999999990.00'),
    'effective_operating_balance', to_char(GREATEST(0.00, v_eff_op_bal - v_pending_payout), 'FM9999999999999999999990.00'),
    'restricted_balance', to_char(v_res_bal, 'FM9999999999999999999990.00'),
    'required_reserve', to_char(v_reserve, 'FM9999999999999999999990.00'),
    'effective_cumulative_operating_profit', to_char(v_eff_cum_profit, 'FM9999999999999999999990.00'),
    'effective_cumulative_dividends_paid', to_char(v_eff_cum_div + v_pending_payout, 'FM9999999999999999999990.00'),
    'effective_distributable_pre_payout', to_char(v_distributable, 'FM9999999999999999999990.00'),
    'effective_distributable_earnings', to_char(GREATEST(0.00, v_distributable - v_pending_payout), 'FM9999999999999999999990.00'),
    'base_capacity_units', v_econ.capacity_units,
    'permanent_capacity_units', v_perm_cap,
    'effective_capacity', v_now_rates.effective_capacity,
    'effective_demand', v_now_rates.effective_demand,
    'fulfilled_units', v_now_rates.fulfilled_units,
    'utilization_bps', v_now_rates.utilization_bps,
    'hourly_revenue', to_char(app_private.round_half_even(v_now_rates.hourly_revenue, 2), 'FM9999999999999999999990.00'),
    'hourly_var_cost', to_char(app_private.round_half_even(v_now_rates.hourly_var_cost, 2), 'FM9999999999999999999990.00'),
    'hourly_fixed_cost', to_char(app_private.round_half_even(v_now_rates.hourly_fixed_cost, 2), 'FM9999999999999999999990.00'),
    'hourly_net', to_char(app_private.round_half_even(v_now_rates.hourly_net, 2), 'FM9999999999999999999990.00'),
    'maintenance_retainer_hourly', to_char(COALESCE(v_econ.maintenance_retainer_hourly, 0.00), 'FM9999999999999999999990.00'),
    'mkt_active_now', v_mkt_active_now,
    'focus_active_now', v_focus_active_now,
    'auto_payout_elapsed_batches', v_elapsed_batches,
    'pending_auto_payout_total', to_char(v_pending_payout, 'FM9999999999999999999990.00'),
    'new_auto_payout_at', v_new_last_auto_at,
    'next_auto_payout_at', v_next_auto_at,
    'new_auto_payout_watermark', to_char(v_new_watermark, 'FM9999999999999999999990.00'),
    'new_auto_payout_carry', v_new_carry::text,
    'new_auto_payout_cycle_count', v_new_cycle_count,
    'added_units', round(v_acc_units_sec / 3600.0, 2),
    'added_revenue', round(v_acc_rev_sec / 3600.0, 2),
    'active_contract', v_ct_json
  );
END;
$$;
REVOKE ALL ON FUNCTION app_private.project_company_state_at(UUID, TIMESTAMPTZ) FROM PUBLIC;

-- 5. Config-driven sector staff_cap_per_level in compute_company_action_states
CREATE OR REPLACE FUNCTION app_private.compute_company_action_states(
  p_company_id UUID,
  p_user_id UUID,
  p_now TIMESTAMPTZ,
  p_proj JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_eff_bal NUMERIC(24,2);
  v_mkt_active BOOLEAN;
  v_focus_active BOOLEAN;
  v_cur_rates RECORD;
  v_sim_rates RECORD;
  v_sim_econ public.company_economy_state%ROWTYPE;
  v_action_key TEXT;
  v_action JSONB;
  v_desk TEXT;
  v_budget_key TEXT;
  v_min_level INTEGER;
  v_max_level INTEGER;
  v_cur_level INTEGER;
  v_cost NUMERIC(24,2);
  v_cap_add NUMERIC;
  v_can_desk BOOLEAN;
  v_budget_rem NUMERIC(24,2);
  v_shortfall NUMERIC(24,2);
  v_active_until TIMESTAMPTZ;
  v_cd_until TIMESTAMPTZ;
  v_handles JSONB;
  v_reasons JSONB;
  v_out JSONB := '[]'::jsonb;
  v_delta_orders NUMERIC(16,4);
  v_delta_net NUMERIC(24,2);
BEGIN
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
  v_eff_bal := (p_proj ->> 'effective_operating_balance')::numeric;
  v_mkt_active := COALESCE((p_proj ->> 'mkt_active_now')::boolean, FALSE);
  v_focus_active := COALESCE((p_proj ->> 'focus_active_now')::boolean, FALSE);

  v_econ.distress_mode := COALESCE((p_proj ->> 'effective_distress')::boolean, v_econ.distress_mode);
  SELECT * INTO v_cur_rates FROM app_private.compute_company_rates(v_econ, v_sector_cfg, v_mkt_active, v_focus_active);

  FOR v_action_key, v_action IN
    SELECT key, value FROM jsonb_each(COALESCE(v_cfg -> 'executive_actions', '{}'::jsonb))
    ORDER BY key ASC
  LOOP
    v_desk := v_action ->> 'desk';
    v_budget_key := COALESCE(v_action ->> 'budget', 'ceo');
    v_min_level := COALESCE((v_action ->> 'min_level')::int, 1);
    v_max_level := COALESCE((v_action ->> 'max_level')::int, 0);
    v_cap_add := COALESCE((v_sector_cfg ->> 'staff_cap_per_level')::numeric, COALESCE((v_action ->> 'cap_add')::numeric, 6));
    v_cur_level := CASE v_action_key
      WHEN 'ops_expand_capacity' THEN v_econ.ops_cap_level
      WHEN 'ops_boost_efficiency' THEN v_econ.ops_eff_level
      WHEN 'ops_improve_quality' THEN v_econ.ops_qual_level
      WHEN 'mkt_reputation_pr' THEN v_econ.mkt_pr_level
      WHEN 'fin_optimize_overhead' THEN v_econ.fin_opt_level
      WHEN 'ceo_company_expansion' THEN v_econ.expansion_tier
      ELSE 0
    END;

    IF v_action ? 'base_cost' THEN
      v_cost := app_private.round_half_even(
        (v_action ->> 'base_cost')::numeric * power(
          COALESCE((v_action ->> 'cost_mult')::numeric, 1.5),
          CASE WHEN v_action_key = 'ceo_company_expansion' THEN GREATEST(0, v_cur_level - 1) ELSE v_cur_level END
        ), 2
      );
    ELSE
      v_cost := app_private.round_half_even((v_action ->> 'cost')::numeric, 2);
    END IF;

    v_can_desk := app_private.can_act_for_desk(p_company_id, p_user_id, v_desk);
    v_budget_rem := CASE v_budget_key
      WHEN 'ops' THEN CASE WHEN v_econ.budget_ops > 0 THEN GREATEST(0, v_econ.budget_ops - v_econ.budget_spent_ops) ELSE NULL END
      WHEN 'mkt' THEN CASE WHEN v_econ.budget_mkt > 0 THEN GREATEST(0, v_econ.budget_mkt - v_econ.budget_spent_mkt) ELSE NULL END
      ELSE CASE WHEN v_econ.budget_ceo > 0 THEN GREATEST(0, v_econ.budget_ceo - v_econ.budget_spent_ceo) ELSE NULL END
    END;
    v_shortfall := GREATEST(0.00, v_cost - v_eff_bal);
    v_active_until := NULL;
    v_cd_until := NULL;
    v_reasons := '[]'::jsonb;

    IF v_max_level > 0 AND v_cur_level >= v_max_level THEN
      v_reasons := v_reasons || jsonb_build_array('max_level_reached');
    END IF;
    IF v_econ.company_level < v_min_level THEN
      v_reasons := v_reasons || jsonb_build_array('level_too_low');
    END IF;
    IF NOT v_can_desk THEN
      v_reasons := v_reasons || jsonb_build_array('wrong_desk');
    END IF;
    IF v_action_key IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN
      IF v_mkt_active THEN
        v_active_until := v_econ.marketing_ends_at;
        v_reasons := v_reasons || jsonb_build_array('campaign_already_active');
      ELSIF v_econ.campaign_cooldown_until IS NOT NULL AND v_econ.campaign_cooldown_until > p_now THEN
        v_cd_until := v_econ.campaign_cooldown_until;
        v_reasons := v_reasons || jsonb_build_array('action_on_cooldown');
      END IF;
    ELSIF v_action_key = 'fin_cost_restructure' THEN
      IF v_econ.last_restructure_at IS NOT NULL AND v_econ.last_restructure_at + interval '12 hours' > p_now THEN
        v_cd_until := v_econ.last_restructure_at + interval '12 hours';
        v_reasons := v_reasons || jsonb_build_array('action_on_cooldown');
      END IF;
    ELSIF v_action_key IN ('ceo_focus_growth', 'ceo_focus_efficiency', 'ceo_focus_quality') THEN
      IF v_focus_active AND v_econ.strategic_focus = (v_action ->> 'focus') THEN
        v_active_until := v_econ.strategic_focus_ends_at;
        v_reasons := v_reasons || jsonb_build_array('already_active');
      END IF;
    END IF;
    IF v_budget_rem IS NOT NULL AND v_cost > v_budget_rem THEN
      v_reasons := v_reasons || jsonb_build_array('department_budget_exceeded');
    END IF;
    IF v_shortfall > 0 THEN
      v_reasons := v_reasons || jsonb_build_array('insufficient_funds');
    END IF;

    SELECT COALESCE(jsonb_agg(p.handle ORDER BY p.handle ASC), '[]'::jsonb)
    INTO v_handles
    FROM public.company_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    WHERE cm.company_id = p_company_id AND cm.status = 'active' AND v_desk = ANY(cm.lead_desks);

    v_sim_econ := v_econ;
    IF v_action_key = 'ops_expand_capacity' THEN
      v_sim_econ.capacity_units := v_sim_econ.capacity_units + v_cap_add;
    ELSIF v_action_key = 'ops_boost_efficiency' THEN
      v_sim_econ.efficiency_score := LEAST(150, v_sim_econ.efficiency_score + COALESCE((v_action ->> 'eff_add')::numeric, 7));
    ELSIF v_action_key = 'ops_improve_quality' THEN
      v_sim_econ.quality_score := LEAST(150, v_sim_econ.quality_score + COALESCE((v_action ->> 'qual_add')::numeric, 7));
    ELSIF v_action_key = 'mkt_reputation_pr' THEN
      v_sim_econ.reputation_score := LEAST(150, v_sim_econ.reputation_score + COALESCE((v_action ->> 'rep_add')::numeric, 8));
    ELSIF v_action_key IN ('mkt_local_campaign', 'mkt_brand_campaign') THEN
      v_sim_econ.marketing_bonus_bps := COALESCE((v_action ->> 'demand_bps')::int, 2800);
      v_sim_econ.reputation_score := LEAST(150, v_sim_econ.reputation_score + COALESCE((v_action ->> 'rep_add')::numeric, 2));
    ELSIF v_action_key = 'fin_optimize_overhead' THEN
      v_sim_econ.cost_opt_bps := LEAST(3500, v_sim_econ.cost_opt_bps + COALESCE((v_action ->> 'cost_opt_bps_add')::int, 400));
    ELSIF v_action_key = 'fin_cost_restructure' THEN
      v_sim_econ.distress_mode := FALSE;
    ELSIF v_action_key IN ('ceo_focus_growth', 'ceo_focus_efficiency', 'ceo_focus_quality') THEN
      v_sim_econ.strategic_focus := v_action ->> 'focus';
    ELSIF v_action_key = 'ceo_company_expansion' THEN
      v_sim_econ.expansion_tier := LEAST(5, v_sim_econ.expansion_tier + 1);
    END IF;

    SELECT * INTO v_sim_rates FROM app_private.compute_company_rates(
      v_sim_econ,
      v_sector_cfg,
      v_mkt_active OR v_action_key IN ('mkt_local_campaign', 'mkt_brand_campaign'),
      v_focus_active OR v_action_key IN ('ceo_focus_growth', 'ceo_focus_efficiency', 'ceo_focus_quality')
    );

    v_delta_orders := round(v_sim_rates.fulfilled_units - v_cur_rates.fulfilled_units, 2);
    v_delta_net := app_private.round_half_even(v_sim_rates.hourly_net - v_cur_rates.hourly_net, 2);

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'code', v_action_key,
      'desk', v_desk,
      'cost', to_char(v_cost, 'FM9999999999999999999990.00'),
      'enabled', (jsonb_array_length(v_reasons) = 0),
      'current_level', v_cur_level,
      'max_level', CASE WHEN v_max_level > 0 THEN v_max_level ELSE NULL END,
      'min_company_level', v_min_level,
      'shortfall', to_char(v_shortfall, 'FM9999999999999999999990.00'),
      'budget_remaining', CASE WHEN v_budget_rem IS NOT NULL THEN to_char(v_budget_rem, 'FM9999999999999999999990.00') ELSE NULL END,
      'active_until', v_active_until,
      'cooldown_until', v_cd_until,
      'responsible_handles', v_handles,
      'blocked_reasons', v_reasons,
      'estimated_delta_orders', v_delta_orders,
      'estimated_delta_hourly_net', to_char(v_delta_net, 'FM9999999999999999999990.00')
    ));
  END LOOP;

  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_company_action_states(UUID, UUID, TIMESTAMPTZ, JSONB) FROM PUBLIC;

-- 6. Update rpc_execute_executive_action to use config-driven staff_cap_per_level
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
  v_after_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_action JSONB;
  v_desk TEXT;
  v_budget_key TEXT;
  v_min_level INTEGER;
  v_max_level INTEGER;
  v_cur_level INTEGER := 0;
  v_cost NUMERIC(24,2);
  v_cap_add NUMERIC;
  v_xp_gain INTEGER;
  v_cap_hours NUMERIC;
  v_settled NUMERIC(24,2);
  v_tx_id UUID;
  v_bal NUMERIC(24,2);
  v_new_xp INTEGER;
  v_new_lvl INTEGER;
  v_dur_h NUMERIC;
  v_cd_h NUMERIC;
  v_before_rates RECORD;
  v_after_rates RECORD;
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
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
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

  v_cap_hours := COALESCE((v_cfg ->> 'settlement_cap_hours')::numeric, 72);
  v_settled := app_private.settle_company_locked(p_company_id, v_now, v_cap_hours);
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;

  SELECT * INTO v_before_rates FROM app_private.compute_company_rates(
    v_econ,
    v_sector_cfg,
    (v_econ.marketing_bonus_bps > 0 AND v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_now),
    (v_econ.strategic_focus <> 'balanced' AND v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > v_now)
  );

  v_max_level := COALESCE((v_action ->> 'max_level')::int, 0);
  v_cap_add := COALESCE((v_sector_cfg ->> 'staff_cap_per_level')::numeric, COALESCE((v_action ->> 'cap_add')::numeric, 6));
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

  v_budget_key := COALESCE(v_action ->> 'budget', 'ceo');
  IF v_budget_key = 'ops' AND v_econ.budget_ops > 0 AND (v_econ.budget_spent_ops + v_cost) > v_econ.budget_ops THEN
    RAISE EXCEPTION 'department_budget_exceeded';
  ELSIF v_budget_key = 'mkt' AND v_econ.budget_mkt > 0 AND (v_econ.budget_spent_mkt + v_cost) > v_econ.budget_mkt THEN
    RAISE EXCEPTION 'department_budget_exceeded';
  ELSIF v_budget_key = 'ceo' AND v_econ.budget_ceo > 0 AND (v_econ.budget_spent_ceo + v_cost) > v_econ.budget_ceo THEN
    RAISE EXCEPTION 'department_budget_exceeded';
  END IF;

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
  SET capacity_units = CASE WHEN p_action_code = 'ops_expand_capacity' THEN capacity_units + v_cap_add ELSE capacity_units END,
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
  WHERE company_id = p_company_id
  RETURNING * INTO v_after_econ;

  SELECT * INTO v_after_rates FROM app_private.compute_company_rates(
    v_after_econ,
    v_sector_cfg,
    (v_after_econ.marketing_bonus_bps > 0 AND v_after_econ.marketing_ends_at IS NOT NULL AND v_after_econ.marketing_ends_at > v_now),
    (v_after_econ.strategic_focus <> 'balanced' AND v_after_econ.strategic_focus_ends_at IS NOT NULL AND v_after_econ.strategic_focus_ends_at > v_now)
  );

  UPDATE public.company_members SET last_active_at = v_now WHERE company_id = p_company_id AND user_id = v_uid;
  SELECT balance INTO v_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;

  IF p_action_code = 'fin_cost_restructure' AND v_econ.distress_mode THEN
    PERFORM app_private.log_company_activity(p_company_id, v_uid, 'distress_recovered', '{}'::jsonb);
  END IF;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'executive_action',
    jsonb_build_object(
      'action_code', p_action_code,
      'desk', v_desk,
      'cost', to_char(v_cost, 'FM9999999999999999999990.00'),
      'before_orders', round(v_before_rates.fulfilled_units, 2),
      'after_orders', round(v_after_rates.fulfilled_units, 2),
      'before_hourly_net', to_char(app_private.round_half_even(v_before_rates.hourly_net, 2), 'FM9999999999999999999990.00'),
      'after_hourly_net', to_char(app_private.round_half_even(v_after_rates.hourly_net, 2), 'FM9999999999999999999990.00')
    )
  );

  v_result := jsonb_build_object(
    'ok', true,
    'tx_id', v_tx_id,
    'action_code', p_action_code,
    'cost_charged', to_char(v_cost, 'FM9999999999999999999990.00'),
    'settled_before_action', to_char(v_settled, 'FM9999999999999999999990.00'),
    'operating_balance', to_char(v_bal, 'FM9999999999999999999990.00'),
    'company_xp', v_new_xp,
    'company_level', v_new_lvl,
    'before_orders', round(v_before_rates.fulfilled_units, 2),
    'after_orders', round(v_after_rates.fulfilled_units, 2),
    'before_hourly_net', to_char(app_private.round_half_even(v_before_rates.hourly_net, 2), 'FM9999999999999999999990.00'),
    'after_hourly_net', to_char(app_private.round_half_even(v_after_rates.hourly_net, 2), 'FM9999999999999999999990.00')
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'exec_action', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 7. Update rpc_execute_proposal so major_expansion reads configured base_cost/cost_mult (no magic constants)
CREATE OR REPLACE FUNCTION public.rpc_execute_proposal(
  p_proposal_id UUID,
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
  v_prop public.company_proposals%ROWTYPE;
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_exp_cfg JSONB;
  v_amount NUMERIC(24,2);
  v_op_bal NUMERIC(24,2);
  v_rates RECORD;
  v_reserve NUMERIC(24,2);
  v_distributable NUMERIC(24,2);
  v_entries JSONB;
  v_member RECORD;
  v_tx_id UUID := NULL;
  v_policy_bps INTEGER;
  v_exp_cost NUMERIC(24,2);
  v_target_uid UUID;
  v_desks TEXT[];
  v_result JSONB;
  v_alloc_map JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'exec_proposal', v_uid, ARRAY[p_proposal_id::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'exec_proposal', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_prop FROM public.company_proposals WHERE id = p_proposal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'proposal_not_found'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = v_prop.company_id FOR UPDATE;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = v_prop.company_id FOR UPDATE;
  SELECT * INTO v_prop FROM public.company_proposals WHERE id = p_proposal_id FOR UPDATE;

  IF NOT app_private.is_active_company_member(v_prop.company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_prop.status <> 'approved' OR v_prop.executed_at IS NOT NULL THEN
    RAISE EXCEPTION 'proposal_not_executable';
  END IF;
  IF v_prop.expires_at <= v_now THEN
    UPDATE public.company_proposals SET status = 'expired' WHERE id = v_prop.id;
    RAISE EXCEPTION 'proposal_expired';
  END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;

  PERFORM app_private.settle_company_locked(v_comp.id, v_now, COALESCE((v_cfg ->> 'settlement_cap_hours')::numeric, 72));
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = v_comp.id;

  IF v_prop.proposal_type = 'dividend_distribution' THEN
    v_amount := app_private.round_half_even((v_prop.payload ->> 'amount')::numeric, 2);
    SELECT balance INTO v_op_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;
    SELECT * INTO v_rates FROM app_private.compute_company_rates(
      v_econ, v_sector_cfg,
      (v_econ.marketing_bonus_bps > 0 AND v_econ.marketing_ends_at IS NOT NULL AND v_econ.marketing_ends_at > v_now),
      (v_econ.strategic_focus <> 'balanced' AND v_econ.strategic_focus_ends_at IS NOT NULL AND v_econ.strategic_focus_ends_at > v_now)
    );
    v_reserve := GREATEST(
      COALESCE((v_cfg ->> 'reserve_min_amount')::numeric, 200.00),
      app_private.round_half_even(COALESCE((v_cfg ->> 'reserve_fixed_opex_hours')::numeric, 6) * v_rates.hourly_fixed_cost, 2)
    );
    v_distributable := GREATEST(0.00, LEAST(
      v_op_bal - v_reserve,
      v_econ.cumulative_operating_profit - v_econ.cumulative_dividends_paid
    ));
    IF v_amount > v_distributable THEN
      RAISE EXCEPTION 'insufficient_distributable_earnings';
    END IF;

    v_entries := jsonb_build_array(
      jsonb_build_object('account_id', v_econ.operating_account_id, 'direction', 'debit', 'amount', to_char(v_amount, 'FM9999999999999999999990.00'))
    );
    FOR v_member IN
      SELECT * FROM app_private.compute_dividend_allocation(v_comp.id, v_amount, 0)
    LOOP
      IF v_member.share_cents > 0 THEN
        v_entries := v_entries || jsonb_build_array(
          jsonb_build_object('account_id', v_member.wallet_id, 'direction', 'credit', 'amount', to_char(v_member.share_amount, 'FM9999999999999999999990.00'))
        );
        v_alloc_map := v_alloc_map || jsonb_build_array(
          jsonb_build_object('user_id', v_member.user_id, 'amount', to_char(v_member.share_amount, 'FM9999999999999999999990.00'))
        );
      END IF;
    END LOOP;

    v_tx_id := app_private.post_multi_entry_ledger_tx(
      'dividend_distribution', v_uid, v_comp.id, p_operation_id, v_comp.config_version, v_entries
    );

    UPDATE public.company_economy_state
    SET cumulative_dividends_paid = cumulative_dividends_paid + v_amount,
        state_version = state_version + 1
    WHERE company_id = v_comp.id;

    PERFORM app_private.log_company_activity(
      v_comp.id, v_uid, 'dividend_paid',
      jsonb_build_object('amount', to_char(v_amount, 'FM9999999999999999999990.00'), 'proposal_id', v_prop.id)
    );

  ELSIF v_prop.proposal_type = 'set_payout_policy' THEN
    v_policy_bps := (v_prop.payload ->> 'auto_payout_bps')::int;
    IF v_policy_bps NOT IN (0, 2500, 5000, 7500) THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    UPDATE public.company_economy_state
    SET auto_payout_bps = v_policy_bps,
        last_auto_payout_at = v_now,
        auto_payout_profit_watermark = GREATEST(auto_payout_profit_watermark, cumulative_operating_profit),
        auto_payout_carry = 0,
        state_version = state_version + 1
    WHERE company_id = v_comp.id;
    PERFORM app_private.log_company_activity(
      v_comp.id, v_uid, 'payout_policy_updated',
      jsonb_build_object('auto_payout_bps', v_policy_bps)
    );

  ELSIF v_prop.proposal_type = 'major_expansion' THEN
    IF v_econ.expansion_tier >= 5 THEN RAISE EXCEPTION 'max_level_reached'; END IF;
    v_exp_cfg := v_cfg -> 'executive_actions' -> 'ceo_company_expansion';
    v_exp_cost := app_private.round_half_even(
      COALESCE((v_exp_cfg ->> 'base_cost')::numeric, 1800.00) *
      power(COALESCE((v_exp_cfg ->> 'cost_mult')::numeric, 1.90), GREATEST(0, v_econ.expansion_tier - 1)),
      2
    );
    v_tx_id := app_private.post_balanced_ledger_tx(
      'proposal_major_expansion', v_uid, v_comp.id, p_operation_id, v_comp.config_version,
      v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_exp_cost
    );
    UPDATE public.company_economy_state
    SET expansion_tier = LEAST(5, expansion_tier + 1),
        company_xp = company_xp + COALESCE((v_exp_cfg ->> 'xp')::int, 80),
        company_level = app_private.recalculate_company_level(company_xp + COALESCE((v_exp_cfg ->> 'xp')::int, 80)),
        state_version = state_version + 1
    WHERE company_id = v_comp.id;

  ELSIF v_prop.proposal_type = 'reassign_desks' THEN
    v_target_uid := (v_prop.payload ->> 'target_user_id')::uuid;
    SELECT array_agg(x) INTO v_desks FROM jsonb_array_elements_text(COALESCE(v_prop.payload -> 'desks', '[]'::jsonb)) AS x;
    UPDATE public.company_members
    SET lead_desks = COALESCE(v_desks, ARRAY[]::TEXT[])
    WHERE company_id = v_comp.id AND user_id = v_target_uid AND status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'member_not_found'; END IF;

  ELSIF v_prop.proposal_type = 'company_closure' THEN
    UPDATE public.companies SET status = 'closed', updated_at = v_now WHERE id = v_comp.id;
    UPDATE public.company_contracts SET status = 'cancelled' WHERE company_id = v_comp.id AND status IN ('available', 'accepted');
    UPDATE public.company_proposals SET status = 'cancelled' WHERE company_id = v_comp.id AND status IN ('open', 'approved') AND id <> v_prop.id;
    PERFORM app_private.log_company_activity(v_comp.id, v_uid, 'company_closed', '{}'::jsonb);
  END IF;

  UPDATE public.company_proposals
  SET status = 'executed', executed_at = v_now, execution_tx_id = v_tx_id
  WHERE id = v_prop.id;

  PERFORM app_private.log_company_activity(
    v_comp.id, v_uid, 'proposal_executed',
    jsonb_build_object('proposal_id', v_prop.id, 'proposal_type', v_prop.proposal_type)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'proposal_id', v_prop.id,
    'proposal_type', v_prop.proposal_type,
    'status', 'executed',
    'tx_id', v_tx_id,
    'allocations', v_alloc_map
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'exec_proposal', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 8. Enrich rpc_get_company_business_overview with per-partner dividend_previews, retainer & staffCount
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
  v_allocs JSONB;
  v_launch_cost NUMERIC(24,2) := 0.00;
  v_my_launch_share NUMERIC(24,2) := 0.00;
  v_default_payout_bps INTEGER := 0;
  v_wc_funded NUMERIC(24,2) := 0.00;
  v_res_funded NUMERIC(24,2) := 0.00;
  v_funding_ready JSONB := '[]'::jsonb;
  v_retainer_cap NUMERIC(24,2) := 250.00;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_retainer_cap := COALESCE((v_cfg ->> 'maintenance_retainer_cap_hourly')::numeric, 250.00);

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
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'user_id', cm.user_id,
      'handle', p.handle,
      'display_name', p.display_name,
      'ownership_bps', cm.ownership_bps,
      'amount', to_char(COALESCE(a.share_amount, 0.00), 'FM9999999999999999999990.00')
    ) ORDER BY cm.joined_at ASC, cm.user_id ASC), '[]'::jsonb)
    INTO v_allocs
    FROM public.company_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    LEFT JOIN app_private.compute_dividend_allocation(p_company_id, v_p_amt, 0) a
      ON a.user_id = cm.user_id
    WHERE cm.company_id = p_company_id AND cm.status = 'active';

    v_previews := v_previews || jsonb_build_array(jsonb_build_object(
      'pct', v_pct,
      'total_amount', to_char(v_p_amt, 'FM9999999999999999999990.00'),
      'my_amount', to_char(COALESCE(v_my_amt, 0.00), 'FM9999999999999999999990.00'),
      'remaining_cash', to_char(GREATEST(0.00, v_eff_cash - v_p_amt), 'FM9999999999999999999990.00'),
      'allocations', v_allocs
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
    'staff_count', 1 + v_econ.ops_cap_level,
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
    'maintenance_retainer_hourly', v_proj -> 'maintenance_retainer_hourly',
    'maintenance_retainer_cap_hourly', to_char(v_retainer_cap, 'FM9999999999999999999990.00'),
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

-- 9. Update rpc_get_company_contracts with v4 config-driven templates + authoritative can_accept/blocked_reasons/requirements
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
  v_sector_cfg JSONB;
  v_tpls JSONB;
  v_t JSONB;
  v_proj JSONB;
  v_ct_proj JSONB;
  v_avail_cnt INTEGER;
  v_daily_done INTEGER;
  v_daily_cap INTEGER := 3;
  v_has_active BOOLEAN := FALSE;
  v_in_cooldown BOOLEAN := FALSE;
  v_max_qual_lvl INTEGER;
  v_max_cap_lvl INTEGER;
  v_max_eff_lvl INTEGER;
  v_qual_add NUMERIC;
  v_eff_add NUMERIC;
  v_staff_cap_add NUMERIC;
  v_exp_cap_step NUMERIC;
  v_max_reach_qual NUMERIC;
  v_max_reach_cap NUMERIC;
  v_max_reach_eff NUMERIC;
  v_next_qual NUMERIC;
  v_next_eff NUMERIC;
  v_next_cap NUMERIC;
  v_perm_cap NUMERIC;
  v_current_staff INTEGER;
  v_cap_gain_per_staff NUMERIC;
  v_available JSONB := '[]'::jsonb;
  v_active JSONB;
  v_completed JSONB;
  v_row RECORD;
  v_reasons JSONB;
  v_req_min_lvl INTEGER;
  v_req_staff INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
  v_tpls := v_cfg -> 'contract_templates' -> v_comp.sector_id;

  v_daily_cap := COALESCE((v_cfg ->> 'contract_daily_cap')::int, 3);
  v_max_qual_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_improve_quality' ->> 'max_level')::int, 10);
  v_max_cap_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_expand_capacity' ->> 'max_level')::int, 10);
  v_max_eff_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_boost_efficiency' ->> 'max_level')::int, 10);
  v_qual_add := COALESCE((v_cfg -> 'executive_actions' -> 'ops_improve_quality' ->> 'qual_add')::numeric, 7);
  v_eff_add := COALESCE((v_cfg -> 'executive_actions' -> 'ops_boost_efficiency' ->> 'eff_add')::numeric, 7);
  v_staff_cap_add := COALESCE((v_sector_cfg ->> 'staff_cap_per_level')::numeric, COALESCE((v_cfg -> 'executive_actions' -> 'ops_expand_capacity' ->> 'cap_add')::numeric, 6));
  v_exp_cap_step := COALESCE((v_sector_cfg ->> 'expansion_cap_step')::numeric, 0.25);

  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * v_exp_cap_step), 2);
  v_cap_gain_per_staff := GREATEST(1, v_staff_cap_add * (1.0 + (v_econ.expansion_tier - 1) * v_exp_cap_step));
  v_current_staff := 1 + v_econ.ops_cap_level;

  v_max_reach_qual := LEAST(150, v_econ.quality_score + GREATEST(0, v_max_qual_lvl - v_econ.ops_qual_level) * v_qual_add);
  v_max_reach_eff := LEAST(150, v_econ.efficiency_score + GREATEST(0, v_max_eff_lvl - v_econ.ops_eff_level) * v_eff_add);
  v_max_reach_cap := (v_econ.capacity_units + GREATEST(0, v_max_cap_lvl - v_econ.ops_cap_level) * v_staff_cap_add) * (1.0 + (5 - 1) * v_exp_cap_step);
  v_next_qual := LEAST(v_max_reach_qual, v_econ.quality_score + v_qual_add);
  v_next_eff := LEAST(v_max_reach_eff, v_econ.efficiency_score + v_eff_add);
  v_next_cap := LEAST(v_max_reach_cap, round(v_perm_cap + v_cap_gain_per_staff, 2));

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

  IF v_comp.status IN ('active', 'expanding') THEN
    SELECT COUNT(*)::int INTO v_avail_cnt
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'available';

    IF v_comp.config_version >= 4 AND v_comp.sector_id = 'artisan_roastery' AND v_tpls IS NOT NULL THEN
      IF v_econ.contracts_completed_count = 0
         AND NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status IN ('available', 'accepted') AND template_code = 'cafe_starter_office_3') THEN
        v_t := v_tpls -> 'starter';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, target_units, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'cafe_starter_office_3', 'order_fulfillment', v_comp.config_version,
          COALESCE((v_t ->> 'target_units')::int, 3),
          app_private.round_half_even(COALESCE((v_t ->> 'reward')::numeric, 180.00), 2),
          COALESCE((v_t ->> 'xp')::int, 50),
          COALESCE((v_t ->> 'duration_hours')::int, 4),
          '{"starter": true, "sector": "artisan_roastery", "min_level": 1}'::jsonb
        );
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'cafe_steady_%') THEN
        v_t := v_tpls -> 'steady';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, target_units, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'cafe_steady_office_lv' || v_econ.company_level, 'order_fulfillment', v_comp.config_version,
          round(GREATEST(COALESCE((v_t ->> 'min_units')::numeric, 12), v_econ.base_demand_units * COALESCE((v_t ->> 'demand_mult')::numeric, 1.2)), 0),
          app_private.round_half_even(COALESCE((v_t ->> 'base_reward')::numeric, 320.00) * (1 + (v_econ.company_level - 1) * COALESCE((v_t ->> 'reward_scale')::numeric, 0.35)), 2),
          COALESCE((v_t ->> 'base_xp')::int, 60) + (v_econ.company_level - 1) * COALESCE((v_t ->> 'xp_per_lvl')::int, 15),
          COALESCE((v_t ->> 'duration_hours')::int, 8),
          '{"tier": "steady", "sector": "artisan_roastery", "min_level": 1}'::jsonb
        );
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'cafe_rush_%') THEN
        v_t := v_tpls -> 'rush';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, min_capacity, target_units, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'cafe_rush_catering_lv' || v_econ.company_level, 'capacity_milestone', v_comp.config_version,
          CASE WHEN v_next_cap > v_perm_cap THEN v_next_cap ELSE 0 END,
          round(GREATEST(COALESCE((v_t ->> 'min_units')::numeric, 18), v_perm_cap * COALESCE((v_t ->> 'cap_mult')::numeric, 1.25)), 0),
          app_private.round_half_even(COALESCE((v_t ->> 'base_reward')::numeric, 580.00) * (1 + (v_econ.company_level - 1) * COALESCE((v_t ->> 'reward_scale')::numeric, 0.40)), 2),
          COALESCE((v_t ->> 'base_xp')::int, 90) + (v_econ.company_level - 1) * COALESCE((v_t ->> 'xp_per_lvl')::int, 15),
          COALESCE((v_t ->> 'duration_hours')::int, 16),
          '{"tier": "rush", "sector": "artisan_roastery", "min_level": 1}'::jsonb
        );
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'cafe_artisan_%') THEN
        v_t := v_tpls -> 'artisan';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, min_quality, target_units, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'cafe_artisan_blend_lv' || v_econ.company_level, 'quality_standard', v_comp.config_version,
          CASE WHEN v_next_qual > v_econ.quality_score THEN v_next_qual ELSE 0 END,
          round(GREATEST(COALESCE((v_t ->> 'min_units')::numeric, 16), v_econ.base_demand_units * COALESCE((v_t ->> 'demand_mult')::numeric, 1.3)), 0),
          app_private.round_half_even(COALESCE((v_t ->> 'base_reward')::numeric, 540.00) * (1 + (v_econ.company_level - 1) * COALESCE((v_t ->> 'reward_scale')::numeric, 0.40)), 2),
          COALESCE((v_t ->> 'base_xp')::int, 85) + (v_econ.company_level - 1) * COALESCE((v_t ->> 'xp_per_lvl')::int, 15),
          COALESCE((v_t ->> 'duration_hours')::int, 16),
          '{"tier": "artisan", "sector": "artisan_roastery", "min_level": 1}'::jsonb
        );
      END IF;
    ELSIF v_comp.config_version >= 4 AND v_comp.sector_id = 'tech_studio' AND v_tpls IS NOT NULL THEN
      IF v_econ.contracts_completed_count = 0
         AND NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status IN ('available', 'accepted') AND template_code = 'tech_starter_gym_booking') THEN
        v_t := v_tpls -> 'starter';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, target_revenue, min_quality, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'tech_starter_gym_booking', 'quality_standard', v_comp.config_version,
          app_private.round_half_even(COALESCE((v_t ->> 'target_revenue')::numeric, 120.00), 2),
          COALESCE((v_t ->> 'min_quality')::numeric, 50),
          app_private.round_half_even(COALESCE((v_t ->> 'reward')::numeric, 480.00), 2),
          COALESCE((v_t ->> 'xp')::int, 60),
          COALESCE((v_t ->> 'duration_hours')::int, 6),
          jsonb_build_object('starter', true, 'sector', 'tech_studio', 'min_level', 1, 'retainer_hourly', COALESCE(v_t ->> 'retainer_hourly', '12.00'))
        );
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'tech_quick_%') THEN
        v_t := v_tpls -> 'quick';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, target_revenue, min_quality, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'tech_quick_restaurant_lv' || v_econ.company_level, 'order_fulfillment', v_comp.config_version,
          app_private.round_half_even(COALESCE((v_t ->> 'rev_per_lvl')::numeric, 550.00) * v_econ.company_level, 2),
          LEAST(v_max_reach_qual, COALESCE((v_t ->> 'min_quality')::numeric, 50)),
          app_private.round_half_even(COALESCE((v_t ->> 'base_reward')::numeric, 900.00) * (1 + (v_econ.company_level - 1) * COALESCE((v_t ->> 'reward_scale')::numeric, 0.35)), 2),
          COALESCE((v_t ->> 'base_xp')::int, 75) + (v_econ.company_level - 1) * COALESCE((v_t ->> 'xp_per_lvl')::int, 15),
          COALESCE((v_t ->> 'duration_hours')::int, 12),
          jsonb_build_object('tier', 'quick', 'sector', 'tech_studio', 'min_level', 1, 'retainer_hourly', COALESCE(v_t ->> 'retainer_hourly', '18.00'))
        );
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'tech_premium_%') THEN
        v_t := v_tpls -> 'premium';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, target_revenue, min_quality, min_capacity, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'tech_premium_store_lv' || v_econ.company_level, 'quality_standard', v_comp.config_version,
          app_private.round_half_even(COALESCE((v_t ->> 'rev_per_lvl')::numeric, 1100.00) * v_econ.company_level, 2),
          CASE WHEN v_next_qual > v_econ.quality_score THEN v_next_qual ELSE 0 END,
          CASE WHEN v_next_cap > v_perm_cap THEN v_next_cap ELSE 0 END,
          app_private.round_half_even(COALESCE((v_t ->> 'base_reward')::numeric, 1650.00) * (1 + (v_econ.company_level - 1) * COALESCE((v_t ->> 'reward_scale')::numeric, 0.40)), 2),
          COALESCE((v_t ->> 'base_xp')::int, 105) + (v_econ.company_level - 1) * COALESCE((v_t ->> 'xp_per_lvl')::int, 15),
          COALESCE((v_t ->> 'duration_hours')::int, 24),
          jsonb_build_object('tier', 'premium', 'sector', 'tech_studio', 'min_level', 1, 'retainer_hourly', COALESCE(v_t ->> 'retainer_hourly', '30.00'))
        );
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.company_contracts WHERE company_id = p_company_id AND status = 'available' AND template_code LIKE 'tech_enterprise_%') THEN
        v_t := v_tpls -> 'enterprise';
        INSERT INTO public.company_contracts (
          company_id, template_code, archetype, config_version, target_revenue, min_quality, min_efficiency, min_capacity, reward_amount, xp_reward, duration_hours, meta
        ) VALUES (
          p_company_id, 'tech_enterprise_saas_lv' || v_econ.company_level, 'capacity_milestone', v_comp.config_version,
          app_private.round_half_even(COALESCE((v_t ->> 'rev_per_lvl')::numeric, 1800.00) * v_econ.company_level, 2),
          CASE WHEN v_next_qual > v_econ.quality_score THEN v_next_qual ELSE 0 END,
          CASE WHEN v_next_eff > v_econ.efficiency_score THEN v_next_eff ELSE 0 END,
          CASE WHEN v_next_cap > v_perm_cap THEN v_next_cap ELSE 0 END,
          app_private.round_half_even(COALESCE((v_t ->> 'base_reward')::numeric, 2400.00) * (1 + (v_econ.company_level - 1) * COALESCE((v_t ->> 'reward_scale')::numeric, 0.40)), 2),
          COALESCE((v_t ->> 'base_xp')::int, 130) + (v_econ.company_level - 1) * COALESCE((v_t ->> 'xp_per_lvl')::int, 20),
          COALESCE((v_t ->> 'duration_hours')::int, 36),
          jsonb_build_object('tier', 'enterprise', 'sector', 'tech_studio', 'min_level', COALESCE((v_t ->> 'min_level')::int, 2), 'retainer_hourly', COALESCE(v_t ->> 'retainer_hourly', '40.00'))
        );
      END IF;
    ELSIF v_avail_cnt < 2 THEN
      -- Legacy v2 & v3 companies preserve exact prior generation logic!
      IF v_comp.sector_id = 'artisan_roastery' AND v_comp.config_version = 3 THEN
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
      ELSIF v_comp.sector_id = 'tech_studio' AND v_comp.config_version = 3 THEN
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

  v_has_active := EXISTS (
    SELECT 1 FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'accepted'
  );
  v_in_cooldown := (v_econ.contract_cooldown_until IS NOT NULL AND v_econ.contract_cooldown_until > v_now);

  -- Build authoritative availability & requirement diagnostics per available offer
  FOR v_row IN
    SELECT *
    FROM public.company_contracts
    WHERE company_id = p_company_id AND status = 'available'
    ORDER BY COALESCE((meta ->> 'starter')::boolean, FALSE) DESC, created_at ASC
    LIMIT 6
  LOOP
    v_reasons := '[]'::jsonb;
    v_req_min_lvl := COALESCE((v_row.meta ->> 'min_level')::int, 1);

    IF v_row.min_capacity > v_perm_cap THEN
      v_req_staff := v_current_staff + CEIL((v_row.min_capacity - v_perm_cap) / v_cap_gain_per_staff)::int;
    ELSE
      v_req_staff := v_current_staff;
    END IF;

    IF v_has_active THEN
      v_reasons := v_reasons || jsonb_build_array('active_contract_exists');
    END IF;
    IF v_in_cooldown THEN
      v_reasons := v_reasons || jsonb_build_array('contract_cooldown_active');
    END IF;
    IF v_daily_done >= v_daily_cap THEN
      v_reasons := v_reasons || jsonb_build_array('daily_cap_reached');
    END IF;
    IF v_econ.company_level < v_req_min_lvl THEN
      v_reasons := v_reasons || jsonb_build_array('level_too_low');
    END IF;
    IF v_perm_cap < v_row.min_capacity THEN
      v_reasons := v_reasons || jsonb_build_array('missing_capacity');
    END IF;
    IF v_econ.quality_score < v_row.min_quality THEN
      v_reasons := v_reasons || jsonb_build_array('missing_quality');
    END IF;
    IF v_econ.efficiency_score < v_row.min_efficiency THEN
      v_reasons := v_reasons || jsonb_build_array('missing_efficiency');
    END IF;

    v_available := v_available || jsonb_build_array(jsonb_build_object(
      'id', v_row.id,
      'template_code', v_row.template_code,
      'archetype', v_row.archetype,
      'status', v_row.status,
      'target_units', v_row.target_units,
      'target_revenue', to_char(v_row.target_revenue, 'FM9999999999999999999990.00'),
      'min_quality', v_row.min_quality,
      'min_capacity', v_row.min_capacity,
      'min_efficiency', v_row.min_efficiency,
      'progress_units', v_row.progress_units,
      'progress_revenue', to_char(v_row.progress_revenue, 'FM9999999999999999999990.00'),
      'reward_amount', to_char(v_row.reward_amount, 'FM9999999999999999999990.00'),
      'xp_reward', v_row.xp_reward,
      'duration_hours', v_row.duration_hours,
      'expires_at', v_row.expires_at,
      'meta', v_row.meta,
      'is_claimable', FALSE,
      'completed_before_expiry', FALSE,
      'can_accept', (jsonb_array_length(v_reasons) = 0),
      'blocked_reasons', v_reasons,
      'requirements', jsonb_build_object(
        'required_capacity', v_row.min_capacity,
        'current_capacity', v_perm_cap,
        'required_staff', v_req_staff,
        'current_staff', v_current_staff,
        'required_quality', v_row.min_quality,
        'current_quality', v_econ.quality_score,
        'required_efficiency', v_row.min_efficiency,
        'current_efficiency', v_econ.efficiency_score,
        'min_company_level', v_req_min_lvl,
        'current_company_level', v_econ.company_level,
        'retainer_hourly', COALESCE(v_row.meta ->> 'retainer_hourly', '0.00')
      )
    ));
  END LOOP;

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
    'contract_cooldown_until', CASE WHEN v_in_cooldown THEN v_econ.contract_cooldown_until ELSE NULL END,
    'available', v_available,
    'active', v_active,
    'completed', v_completed
  );
END;
$$;

-- 10. Enforce v4 contract requirements on accept (while keeping v2/v3 backward compatibility!)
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
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_max_qual_lvl INTEGER;
  v_max_cap_lvl INTEGER;
  v_max_eff_lvl INTEGER;
  v_qual_add NUMERIC;
  v_eff_add NUMERIC;
  v_staff_cap_add NUMERIC;
  v_exp_cap_step NUMERIC;
  v_max_reach_qual NUMERIC;
  v_max_reach_cap NUMERIC;
  v_max_reach_eff NUMERIC;
  v_perm_cap NUMERIC;
  v_daily_cap INTEGER;
  v_daily_done INTEGER;
  v_req_min_lvl INTEGER;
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

  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
  v_max_qual_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_improve_quality' ->> 'max_level')::int, 10);
  v_max_cap_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_expand_capacity' ->> 'max_level')::int, 10);
  v_max_eff_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_boost_efficiency' ->> 'max_level')::int, 10);
  v_qual_add := COALESCE((v_cfg -> 'executive_actions' -> 'ops_improve_quality' ->> 'qual_add')::numeric, 7);
  v_eff_add := COALESCE((v_cfg -> 'executive_actions' -> 'ops_boost_efficiency' ->> 'eff_add')::numeric, 7);
  v_staff_cap_add := COALESCE((v_sector_cfg ->> 'staff_cap_per_level')::numeric, COALESCE((v_cfg -> 'executive_actions' -> 'ops_expand_capacity' ->> 'cap_add')::numeric, 6));
  v_exp_cap_step := COALESCE((v_sector_cfg ->> 'expansion_cap_step')::numeric, 0.25);

  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * v_exp_cap_step), 2);
  v_max_reach_qual := LEAST(150, v_econ.quality_score + GREATEST(0, v_max_qual_lvl - v_econ.ops_qual_level) * v_qual_add);
  v_max_reach_cap := (v_econ.capacity_units + GREATEST(0, v_max_cap_lvl - v_econ.ops_cap_level) * v_staff_cap_add) * (1.0 + (5 - 1) * v_exp_cap_step);
  v_max_reach_eff := LEAST(150, v_econ.efficiency_score + GREATEST(0, v_max_eff_lvl - v_econ.ops_eff_level) * v_eff_add);

  IF v_ct.min_quality > v_max_reach_qual OR v_ct.min_capacity > v_max_reach_cap OR v_ct.min_efficiency > v_max_reach_eff THEN
    RAISE EXCEPTION 'contract_requirements_impossible';
  END IF;

  -- On v4+, block accepting contracts whose requirements or daily cap aren't currently met!
  IF v_comp.config_version >= 4 THEN
    v_daily_cap := COALESCE((v_cfg ->> 'contract_daily_cap')::int, 5);
    SELECT COUNT(*)::int INTO v_daily_done
    FROM public.company_contracts
    WHERE company_id = p_company_id
      AND status = 'completed'
      AND completed_at > (v_now - interval '24 hours');
    IF v_daily_done >= v_daily_cap THEN
      RAISE EXCEPTION 'contract_daily_cap_reached';
    END IF;

    v_req_min_lvl := COALESCE((v_ct.meta ->> 'min_level')::int, 1);
    IF v_econ.company_level < v_req_min_lvl THEN
      RAISE EXCEPTION 'level_too_low';
    END IF;
    IF v_perm_cap < v_ct.min_capacity
       OR v_econ.quality_score < v_ct.min_quality
       OR v_econ.efficiency_score < v_ct.min_efficiency THEN
      RAISE EXCEPTION 'contract_requirements_not_met';
    END IF;
  END IF;

  PERFORM app_private.settle_company_locked(p_company_id, v_now, COALESCE((v_cfg ->> 'settlement_cap_hours')::numeric, 72));

  UPDATE public.company_contracts
  SET status = 'accepted',
      progress_units = 0,
      progress_revenue = 0,
      met_deadline_at = NULL,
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

-- 11. Update rpc_claim_contract_reward to preserve contract_expired guard & credit capped Tech Studio retainers!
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
  v_cfg JSONB;
  v_sector_cfg JSONB;
  v_exp_cap_step NUMERIC := 0.25;
  v_daily_done INTEGER;
  v_daily_cap INTEGER := 3;
  v_perm_cap NUMERIC(16,4);
  v_retainer_cap NUMERIC(24,2) := 250.00;
  v_retainer_req NUMERIC(24,2) := 0.00;
  v_retainer_added NUMERIC(24,2) := 0.00;
  v_new_retainer NUMERIC(24,2) := 0.00;
  v_rep_gain INTEGER := 2;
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
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;
  v_exp_cap_step := COALESCE((v_sector_cfg ->> 'expansion_cap_step')::numeric, 0.25);

  -- Settle FIRST (accrues pre-expiry units/revenue and stamps met_deadline_at if completed offline before deadline!)
  PERFORM app_private.settle_company_locked(p_company_id, v_now, COALESCE((v_cfg ->> 'settlement_cap_hours')::numeric, 72));
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;

  SELECT * INTO v_ct FROM public.company_contracts WHERE id = p_contract_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract_not_found'; END IF;
  IF v_ct.reward_tx_id IS NOT NULL OR v_ct.status = 'completed' THEN
    RAISE EXCEPTION 'contract_not_active';
  END IF;
  IF v_ct.status = 'expired' THEN
    RAISE EXCEPTION 'contract_expired';
  END IF;
  IF v_ct.status <> 'accepted' THEN RAISE EXCEPTION 'contract_not_active'; END IF;

  IF v_ct.expires_at IS NOT NULL AND v_ct.expires_at <= v_now AND v_ct.met_deadline_at IS NULL THEN
    UPDATE public.company_contracts SET status = 'expired' WHERE id = v_ct.id;
    RAISE EXCEPTION 'contract_expired';
  END IF;

  v_daily_cap := COALESCE((v_cfg ->> 'contract_daily_cap')::int, 3);
  SELECT COUNT(*)::int INTO v_daily_done
  FROM public.company_contracts
  WHERE company_id = p_company_id
    AND status = 'completed'
    AND completed_at > (v_now - interval '24 hours');
  IF v_daily_done >= v_daily_cap THEN
    RAISE EXCEPTION 'contract_daily_cap_reached';
  END IF;

  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * v_exp_cap_step), 4);
  IF v_ct.progress_units < v_ct.target_units
     OR v_ct.progress_revenue < v_ct.target_revenue
     OR v_econ.quality_score < v_ct.min_quality
     OR v_perm_cap < v_ct.min_capacity
     OR v_econ.efficiency_score < v_ct.min_efficiency THEN
    RAISE EXCEPTION 'contract_requirements_not_met';
  END IF;

  v_tx_id := app_private.post_balanced_ledger_tx(
    'contract_reward', v_uid, p_company_id, p_operation_id, v_comp.config_version,
    '00000000-0000-4000-a000-000000000002', v_econ.operating_account_id, v_ct.reward_amount
  );

  v_new_xp := v_econ.company_xp + v_ct.xp_reward;
  v_new_lvl := app_private.recalculate_company_level(v_new_xp);
  v_rep_gain := CASE WHEN v_comp.config_version >= 4 THEN 3 ELSE 2 END;

  -- Add capped recurring maintenance retainer strictly for Tech Studio v4+ contracts
  v_new_retainer := COALESCE(v_econ.maintenance_retainer_hourly, 0.00);
  IF v_comp.config_version >= 4 AND v_comp.sector_id = 'tech_studio' THEN
    v_retainer_cap := COALESCE((v_cfg ->> 'maintenance_retainer_cap_hourly')::numeric, 250.00);
    v_retainer_req := GREATEST(0.00, COALESCE((v_ct.meta ->> 'retainer_hourly')::numeric, 0.00));
    v_new_retainer := LEAST(v_retainer_cap, COALESCE(v_econ.maintenance_retainer_hourly, 0.00) + v_retainer_req);
    v_retainer_added := GREATEST(0.00, v_new_retainer - COALESCE(v_econ.maintenance_retainer_hourly, 0.00));
  END IF;

  UPDATE public.company_contracts
  SET status = 'completed', completed_at = v_now, reward_tx_id = v_tx_id
  WHERE id = v_ct.id;

  UPDATE public.company_economy_state
  SET company_xp = v_new_xp,
      company_level = v_new_lvl,
      contracts_completed_count = contracts_completed_count + 1,
      cumulative_operating_profit = cumulative_operating_profit + v_ct.reward_amount,
      reputation_score = LEAST(150, reputation_score + v_rep_gain),
      maintenance_retainer_hourly = v_new_retainer,
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'contract_completed',
    jsonb_build_object(
      'archetype', v_ct.archetype,
      'reward', v_ct.reward_amount::text,
      'xp', v_ct.xp_reward,
      'retainer_added', to_char(v_retainer_added, 'FM9999999999999999999990.00')
    )
  );

  v_result := jsonb_build_object(
    'ok', true,
    'contract_id', v_ct.id,
    'tx_id', v_tx_id,
    'reward_amount', to_char(v_ct.reward_amount, 'FM9999999999999999999990.00'),
    'retainer_added', to_char(v_retainer_added, 'FM9999999999999999999990.00'),
    'maintenance_retainer_hourly', to_char(v_new_retainer, 'FM9999999999999999999990.00'),
    'company_xp', v_new_xp,
    'company_level', v_new_lvl
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'claim_contract', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- Minimal explicit grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_execute_executive_action(uuid, text, uuid)',
    'public.rpc_execute_proposal(uuid, uuid)',
    'public.rpc_get_company_business_overview(uuid)',
    'public.rpc_get_company_contracts(uuid)',
    'public.rpc_accept_contract(uuid, uuid, uuid)',
    'public.rpc_claim_contract_reward(uuid, uuid, uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
