-- Phase 2.3.7 Migration 17: Single Authoritative Time Engine, Live Earnings Projections,
-- 15-Minute Automatic Payouts, Action Availability Rules & Contract Hardening.
-- Forward-only migration preserving Migrations 1-16 and all existing legacy companies/balances.

-- 1. Extend company_economy_state for optional automatic profit distributions
--    Legacy companies default to auto_payout_bps = 0 (manual-only) so terms are NEVER forced!
ALTER TABLE public.company_economy_state
  ADD COLUMN IF NOT EXISTS auto_payout_bps INTEGER NOT NULL DEFAULT 0
    CHECK (auto_payout_bps IN (0, 2500, 5000, 7500)),
  ADD COLUMN IF NOT EXISTS auto_payout_interval_minutes INTEGER NOT NULL DEFAULT 15
    CHECK (auto_payout_interval_minutes BETWEEN 5 AND 1440),
  ADD COLUMN IF NOT EXISTS last_auto_payout_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS auto_payout_profit_watermark NUMERIC(24,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS auto_payout_carry NUMERIC(24,8) NOT NULL DEFAULT 0.00000000,
  ADD COLUMN IF NOT EXISTS auto_payout_cycle_count INTEGER NOT NULL DEFAULT 0
    CHECK (auto_payout_cycle_count >= 0),
  ADD COLUMN IF NOT EXISTS last_auto_payout_amount NUMERIC(24,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS last_auto_payout_tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT;

-- 2. Extend company_contracts to preserve offline completion achieved prior to expires_at
ALTER TABLE public.company_contracts
  ADD COLUMN IF NOT EXISTS met_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS meta JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Extend proposal types & activity event codes
ALTER TABLE public.company_proposals DROP CONSTRAINT IF EXISTS company_proposals_proposal_type_check;
ALTER TABLE public.company_proposals
  ADD CONSTRAINT company_proposals_proposal_type_check CHECK (proposal_type IN (
    'dividend_distribution', 'major_expansion', 'reassign_desks', 'company_closure', 'set_payout_policy'
  ));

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
    'auto_dividend_paid', 'payout_policy_updated'
  ));

-- 4. Update Realtime trigger so auto_dividend_paid notifies members' personal wallet scope
CREATE OR REPLACE FUNCTION app_private.trg_rt_company_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cid UUID;
  v_uid UUID;
BEGIN
  IF TG_TABLE_NAME = 'companies' THEN
    v_cid := COALESCE(NEW.id, OLD.id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'company_updated', v_cid);
    IF TG_OP = 'UPDATE' AND (
      OLD.status IS DISTINCT FROM NEW.status
      OR OLD.ownership_finalized IS DISTINCT FROM NEW.ownership_finalized
    ) THEN
      PERFORM app_private.notify_company_members_hub(v_cid, 'hub', 'company_status_changed');
    END IF;
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_members' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    v_uid := COALESCE(NEW.user_id, OLD.user_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'member_updated', v_cid);
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || v_uid::text, 'hub', 'member_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_activation_consents' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'activation_consent', v_cid);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'business', 'activation_consent', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_invite_codes' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'invite_code_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_structured_messages' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'structured_message', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_activity_events' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'activity_event', v_cid);
    IF TG_OP = 'INSERT' AND NEW.event_code IN ('dividend_paid', 'auto_dividend_paid') THEN
      PERFORM app_private.notify_company_members_hub(v_cid, 'account', NEW.event_code);
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE ALL ON FUNCTION app_private.trg_rt_company_invalidation() FROM PUBLIC, anon, authenticated;

-- 5. Exact-cent deterministic dividend allocation with rotating odd-cent tie-break
CREATE OR REPLACE FUNCTION app_private.compute_dividend_allocation(
  p_company_id UUID,
  p_amount NUMERIC,
  p_cycle_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  user_id UUID,
  wallet_id UUID,
  ownership_bps INTEGER,
  share_cents BIGINT,
  share_amount NUMERIC(24,2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total_cents BIGINT := (app_private.round_half_even(GREATEST(0, COALESCE(p_amount, 0)), 2) * 100)::bigint;
  v_member_count INTEGER;
  v_allocated_cents BIGINT := 0;
  v_rem_cents BIGINT := 0;
  v_row RECORD;
  v_idx INTEGER := 0;
  v_final_cents BIGINT;
BEGIN
  IF v_total_cents <= 0 THEN
    RETURN;
  END IF;

  SELECT COUNT(*)::int INTO v_member_count
  FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.status = 'active';
  IF v_member_count <= 0 THEN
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
        cm.ownership_bps,
        cm.joined_at,
        (ROW_NUMBER() OVER (ORDER BY cm.joined_at ASC, cm.user_id ASC) - 1)::int AS rn,
        floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)::bigint AS base_cents,
        ((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)
          - floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0) AS frac
      FROM public.company_members cm
      JOIN public.financial_accounts fa
        ON fa.owner_user_id = cm.user_id AND fa.account_kind = 'player_wallet'
      WHERE cm.company_id = p_company_id AND cm.status = 'active'
    )
    SELECT *
    FROM base
    ORDER BY
      frac DESC,
      ((rn + v_member_count - (GREATEST(0, COALESCE(p_cycle_offset, 0)) % v_member_count)) % v_member_count) ASC,
      ownership_bps DESC,
      joined_at ASC,
      user_id ASC
  LOOP
    v_idx := v_idx + 1;
    v_final_cents := v_row.base_cents + CASE WHEN v_idx <= v_rem_cents THEN 1 ELSE 0 END;
    user_id := v_row.user_id;
    wallet_id := v_row.wallet_id;
    ownership_bps := v_row.ownership_bps;
    share_cents := v_final_cents;
    share_amount := round(v_final_cents::numeric / 100.0, 2);
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_dividend_allocation(UUID, NUMERIC, INTEGER) FROM PUBLIC;

-- 6. Single authoritative time-projection engine (shared by reads AND writes — zero drift!)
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
  v_cap_hours NUMERIC;
  v_cap_sec NUMERIC;
  v_cap_ends_at TIMESTAMPTZ;
  v_op_bal NUMERIC(24,2);
  v_res_bal NUMERIC(24,2);
  v_raw_elapsed NUMERIC;
  v_capped_elapsed NUMERIC := 0;
  v_end_ts TIMESTAMPTZ;
  v_t_cursor TIMESTAMPTZ;
  v_t_next TIMESTAMPTZ;
  v_seg_sec NUMERIC;
  v_rates RECORD;
  v_now_rates RECORD;
  v_acc_net_sec NUMERIC(30,8) := 0;
  v_acc_units_sec NUMERIC(30,6) := 0;
  v_acc_rev_sec NUMERIC(30,6) := 0;
  v_ct public.company_contracts%ROWTYPE;
  v_has_ct BOOLEAN := FALSE;
  v_ct_units_pre_sec NUMERIC(30,6) := 0;
  v_ct_rev_pre_sec NUMERIC(30,6) := 0;
  v_net_exact NUMERIC(24,8) := 0;
  v_credit NUMERIC(24,2) := 0.00;
  v_new_rem NUMERIC(24,8) := 0;
  v_delta_profit NUMERIC(24,2) := 0.00;
  v_entered_distress BOOLEAN := FALSE;
  v_recovered_distress BOOLEAN := FALSE;
  v_eff_op_bal NUMERIC(24,2);
  v_eff_cum_profit NUMERIC(24,2);
  v_eff_cum_div NUMERIC(24,2);
  v_eff_distress BOOLEAN;
  v_perm_cap NUMERIC(16,4);
  v_mkt_active_now BOOLEAN;
  v_focus_active_now BOOLEAN;
  v_reserve NUMERIC(24,2);
  v_distributable NUMERIC(24,2);
  v_next_rate_change TIMESTAMPTZ := NULL;
  -- Auto-payout batch fields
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
  -- Contract projection fields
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

    -- Single final division by 3600 + 6-decimal snap on cent boundary with signed remainder (exact $206.00/h, zero drift!)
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

  -- Compute rates at p_now (reflecting expired campaigns/focus cleanly!)
  v_econ.distress_mode := v_eff_distress;
  SELECT * INTO v_now_rates FROM app_private.compute_company_rates(
    v_econ, v_sector_cfg, v_mkt_active_now, v_focus_active_now
  );

  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * 0.25), 4);

  -- Earliest upcoming rate boundary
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

  -- Automatic 15-minute profit distribution batches (on-demand aggregation, zero cron jobs!)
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

  -- Active contract projection (strictly pre-expiry accrual + permanent capacity!)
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

-- 7. Unified settle_company_locked (uses exact same projection math + executes due auto-payouts!)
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
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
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
  v_proj JSONB;
  v_delta_profit NUMERIC(24,2);
  v_entered_distress BOOLEAN;
  v_recovered_distress BOOLEAN;
  v_ct_json JSONB;
  v_ct_id UUID;
  v_ct_added_u NUMERIC;
  v_ct_added_r NUMERIC;
  v_ct_met BOOLEAN;
  v_ct_exp_unmet BOOLEAN;
  v_pending_payout NUMERIC(24,2);
  v_elapsed_batches INTEGER;
  v_alloc_entries JSONB := '[]'::jsonb;
  v_alloc_row RECORD;
  v_payout_tx_id UUID := NULL;
  v_new_last_auto TIMESTAMPTZ;
  v_new_watermark NUMERIC(24,2);
  v_new_carry NUMERIC(24,8);
  v_new_cycle INTEGER;
BEGIN
  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  v_raw_elapsed := EXTRACT(EPOCH FROM (p_now - v_econ.last_settled_at));
  IF v_raw_elapsed <= 0 THEN
    RETURN 0.00;
  END IF;

  -- Legacy Phase 2.1 exact compatibility path
  IF v_econ.sim_version < 2 THEN
    v_capped_elapsed := LEAST(v_cap_sec, v_raw_elapsed);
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

  IF v_comp.status NOT IN ('active', 'expanding') THEN
    UPDATE public.company_economy_state SET last_settled_at = p_now WHERE company_id = p_company_id;
    RETURN 0.00;
  END IF;

  -- Compute exact projection once using the unified engine
  v_proj := app_private.project_company_state_at(p_company_id, p_now);
  v_credit := (v_proj ->> 'pending_net_credit')::numeric;
  v_delta_profit := (v_proj ->> 'delta_profit')::numeric;
  v_new_rem := (v_proj ->> 'new_settlement_remainder')::numeric;
  v_entered_distress := COALESCE((v_proj ->> 'entered_distress')::boolean, FALSE);
  v_recovered_distress := COALESCE((v_proj ->> 'recovered_distress')::boolean, FALSE);
  v_pending_payout := COALESCE((v_proj ->> 'pending_auto_payout_total')::numeric, 0.00);
  v_elapsed_batches := COALESCE((v_proj ->> 'auto_payout_elapsed_batches')::int, 0);
  v_new_last_auto := (v_proj ->> 'new_auto_payout_at')::timestamptz;
  v_new_watermark := COALESCE((v_proj ->> 'new_auto_payout_watermark')::numeric, v_econ.auto_payout_profit_watermark);
  v_new_carry := COALESCE((v_proj ->> 'new_auto_payout_carry')::numeric, v_econ.auto_payout_carry);
  v_new_cycle := COALESCE((v_proj ->> 'new_auto_payout_cycle_count')::int, v_econ.auto_payout_cycle_count);

  IF v_credit > 0 THEN
    PERFORM app_private.post_balanced_ledger_tx(
      'lazy_settlement_net', NULL, p_company_id, NULL, v_comp.config_version,
      '00000000-0000-4000-a000-000000000002', v_econ.operating_account_id, v_credit
    );
  ELSIF v_credit < 0 THEN
    PERFORM app_private.post_balanced_ledger_tx(
      'lazy_settlement_loss', NULL, p_company_id, NULL, v_comp.config_version,
      v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', abs(v_credit)
    );
  END IF;

  -- Update active contract strictly with pre-expiry accruals and preserve offline completion!
  v_ct_json := v_proj -> 'active_contract';
  IF v_ct_json IS NOT NULL AND jsonb_typeof(v_ct_json) = 'object' THEN
    v_ct_id := (v_ct_json ->> 'id')::uuid;
    v_ct_added_u := COALESCE((v_ct_json ->> 'added_units_pre_expiry')::numeric, 0);
    v_ct_added_r := COALESCE((v_ct_json ->> 'added_revenue_pre_expiry')::numeric, 0);
    v_ct_met := COALESCE((v_ct_json ->> 'completed_before_expiry')::boolean, FALSE);
    v_ct_exp_unmet := COALESCE((v_ct_json ->> 'expired_unmet')::boolean, FALSE);

    UPDATE public.company_contracts
    SET progress_units = progress_units + v_ct_added_u,
        progress_revenue = progress_revenue + v_ct_added_r,
        met_deadline_at = CASE
          WHEN met_deadline_at IS NOT NULL THEN met_deadline_at
          WHEN v_ct_met THEN LEAST(p_now, COALESCE(expires_at, p_now))
          ELSE NULL
        END,
        status = CASE WHEN v_ct_exp_unmet THEN 'expired' ELSE status END
    WHERE id = v_ct_id AND status = 'accepted';
  END IF;

  -- Execute due automatic 15-minute payout batch atomically (balanced, rotating odd-cent tie-break!)
  IF v_econ.auto_payout_bps > 0 AND v_elapsed_batches >= 1 AND v_pending_payout > 0 THEN
    v_alloc_entries := jsonb_build_array(
      jsonb_build_object(
        'account_id', v_econ.operating_account_id,
        'direction', 'debit',
        'amount', to_char(v_pending_payout, 'FM9999999999999999999990.00')
      )
    );
    FOR v_alloc_row IN
      SELECT * FROM app_private.compute_dividend_allocation(
        p_company_id, v_pending_payout, v_econ.auto_payout_cycle_count
      )
    LOOP
      IF v_alloc_row.share_cents > 0 THEN
        v_alloc_entries := v_alloc_entries || jsonb_build_array(
          jsonb_build_object(
            'account_id', v_alloc_row.wallet_id,
            'direction', 'credit',
            'amount', to_char(v_alloc_row.share_amount, 'FM9999999999999999999990.00')
          )
        );
      END IF;
    END LOOP;

    v_payout_tx_id := app_private.post_multi_entry_ledger_tx(
      'auto_dividend_payout', NULL, p_company_id, NULL, v_comp.config_version, v_alloc_entries
    );
  END IF;

  UPDATE public.company_economy_state
  SET last_settled_at = p_now,
      settlement_remainder = v_new_rem,
      cumulative_operating_profit = cumulative_operating_profit + v_delta_profit,
      cumulative_dividends_paid = cumulative_dividends_paid + CASE WHEN v_payout_tx_id IS NOT NULL THEN v_pending_payout ELSE 0.00 END,
      last_auto_payout_at = CASE
        WHEN v_econ.auto_payout_bps > 0 AND v_elapsed_batches >= 1 THEN v_new_last_auto
        ELSE last_auto_payout_at
      END,
      auto_payout_profit_watermark = CASE
        WHEN v_payout_tx_id IS NOT NULL THEN v_new_watermark
        ELSE auto_payout_profit_watermark
      END,
      auto_payout_carry = CASE
        WHEN v_payout_tx_id IS NOT NULL THEN v_new_carry
        ELSE auto_payout_carry
      END,
      auto_payout_cycle_count = CASE
        WHEN v_payout_tx_id IS NOT NULL THEN v_new_cycle
        ELSE auto_payout_cycle_count
      END,
      last_auto_payout_amount = CASE
        WHEN v_payout_tx_id IS NOT NULL THEN v_pending_payout
        ELSE last_auto_payout_amount
      END,
      last_auto_payout_tx_id = CASE
        WHEN v_payout_tx_id IS NOT NULL THEN v_payout_tx_id
        ELSE last_auto_payout_tx_id
      END,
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

  IF v_payout_tx_id IS NOT NULL THEN
    PERFORM app_private.log_company_activity(
      p_company_id, NULL, 'auto_dividend_paid',
      jsonb_build_object(
        'amount', to_char(v_pending_payout, 'FM9999999999999999999990.00'),
        'batches', v_elapsed_batches,
        'tx_id', v_payout_tx_id
      )
    );
  END IF;

  RETURN v_credit;
END;
$$;

-- 8. Authoritative action availability evaluator (single source of truth with rpc_execute_executive_action!)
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
  v_sim_econ public.company_economy_state%ROWTYPE;
  v_sim_rates RECORD;
  v_action_key TEXT;
  v_action JSONB;
  v_desk TEXT;
  v_budget_key TEXT;
  v_min_level INTEGER;
  v_max_level INTEGER;
  v_cur_level INTEGER;
  v_cost NUMERIC(24,2);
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

    -- Responsible partner handles for this desk
    SELECT COALESCE(jsonb_agg(p.handle ORDER BY p.handle ASC), '[]'::jsonb)
    INTO v_handles
    FROM public.company_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    WHERE cm.company_id = p_company_id AND cm.status = 'active' AND v_desk = ANY(cm.lead_desks);

    -- Compute exact immediate impact (before -> after) using authoritative compute_company_rates!
    v_sim_econ := v_econ;
    IF v_action_key = 'ops_expand_capacity' THEN
      v_sim_econ.capacity_units := v_sim_econ.capacity_units + COALESCE((v_action ->> 'cap_add')::numeric, 6);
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

-- 9. On-demand wallet & automatic payout sync across caller's active companies (zero cron jobs!)
CREATE OR REPLACE FUNCTION public.rpc_sync_my_coop_earnings()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_acc public.financial_accounts%ROWTYPE;
  v_before NUMERIC(24,2);
  v_cid UUID;
  v_cap NUMERIC;
  v_last_receipt_amt NUMERIC(24,2) := 0.00;
  v_last_receipt_at TIMESTAMPTZ := NULL;
  v_next_auto TIMESTAMPTZ := NULL;
  v_proj JSONB;
  v_cand_next TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_acc FROM public.financial_accounts
  WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;
  v_before := v_acc.balance;

  -- Lock & settle due auto-payout companies in deterministic company_id ASC order (deadlock-free!)
  FOR v_cid IN
    SELECT cm.company_id
    FROM public.company_members cm
    JOIN public.companies c ON c.id = cm.company_id
    JOIN public.company_economy_state e ON e.company_id = c.id
    WHERE cm.user_id = v_uid
      AND cm.status = 'active'
      AND c.status IN ('active', 'expanding')
      AND e.auto_payout_bps > 0
      AND (
        e.last_auto_payout_at IS NULL
        OR e.last_auto_payout_at + make_interval(mins => e.auto_payout_interval_minutes) <= v_now
      )
    ORDER BY cm.company_id ASC
  LOOP
    SELECT COALESCE((g.params ->> 'settlement_cap_hours')::numeric, 72)
    INTO v_cap
    FROM public.companies c
    JOIN public.game_config_versions g ON g.version_id = c.config_version
    WHERE c.id = v_cid;
    PERFORM app_private.settle_company_locked(v_cid, v_now, v_cap);
  END LOOP;

  SELECT * INTO v_acc FROM public.financial_accounts
  WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';

  -- Earliest upcoming auto-payout across active companies
  FOR v_cid IN
    SELECT cm.company_id
    FROM public.company_members cm
    JOIN public.companies c ON c.id = cm.company_id
    JOIN public.company_economy_state e ON e.company_id = c.id
    WHERE cm.user_id = v_uid
      AND cm.status = 'active'
      AND c.status IN ('active', 'expanding')
      AND e.auto_payout_bps > 0
    ORDER BY cm.company_id ASC
  LOOP
    v_proj := app_private.project_company_state_at(v_cid, v_now);
    v_cand_next := (v_proj ->> 'next_auto_payout_at')::timestamptz;
    IF v_cand_next IS NOT NULL AND (v_next_auto IS NULL OR v_cand_next < v_next_auto) THEN
      v_next_auto := v_cand_next;
    END IF;
  END LOOP;

  SELECT le.amount, ft.created_at
  INTO v_last_receipt_amt, v_last_receipt_at
  FROM public.financial_ledger_entries le
  JOIN public.financial_transactions ft ON ft.id = le.tx_id
  WHERE le.account_id = v_acc.id
    AND le.direction = 'credit'
    AND ft.category IN ('auto_dividend_payout', 'dividend_distribution', 'starter_work_order')
  ORDER BY ft.created_at DESC, le.id DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', v_now,
    'wallet', jsonb_build_object(
      'account_id', v_acc.id,
      'balance', to_char(v_acc.balance, 'FM9999999999999999999990.00'),
      'updated_at', v_acc.updated_at
    ),
    'credited_this_sync', to_char(GREATEST(0.00, v_acc.balance - v_before), 'FM9999999999999999999990.00'),
    'last_receipt_amount', to_char(COALESCE(v_last_receipt_amt, 0.00), 'FM9999999999999999999990.00'),
    'last_receipt_at', v_last_receipt_at,
    'next_auto_payout_at', v_next_auto
  );
END;
$$;

-- Backward-compatible wallet read enriched with server_now & last receipt
CREATE OR REPLACE FUNCTION public.rpc_get_my_wallet()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_acc public.financial_accounts%ROWTYPE;
  v_last_receipt_amt NUMERIC(24,2) := 0.00;
  v_last_receipt_at TIMESTAMPTZ := NULL;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_acc
  FROM public.financial_accounts
  WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;

  SELECT le.amount, ft.created_at
  INTO v_last_receipt_amt, v_last_receipt_at
  FROM public.financial_ledger_entries le
  JOIN public.financial_transactions ft ON ft.id = le.tx_id
  WHERE le.account_id = v_acc.id
    AND le.direction = 'credit'
    AND ft.category IN ('auto_dividend_payout', 'dividend_distribution', 'starter_work_order')
  ORDER BY ft.created_at DESC, le.id DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'account_id', v_acc.id,
    'balance', to_char(v_acc.balance, 'FM9999999999999999999990.00'),
    'updated_at', v_acc.updated_at,
    'server_now', clock_timestamp(),
    'last_receipt_amount', to_char(COALESCE(v_last_receipt_amt, 0.00), 'FM9999999999999999999990.00'),
    'last_receipt_at', v_last_receipt_at
  );
END;
$$;

-- 10. Updated rpc_execute_executive_action logging exact before/after impact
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
  v_sector_cfg JSONB;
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
  v_before_rates RECORD;
  v_after_rates RECORD;
  v_after_econ public.company_economy_state%ROWTYPE;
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

  -- Settle FIRST under previous rates (zero retroactive benefits!)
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

-- 11. Proposals: add 'set_payout_policy' support & reuse compute_dividend_allocation
CREATE OR REPLACE FUNCTION public.rpc_create_proposal(
  p_company_id UUID,
  p_proposal_type TEXT,
  p_payload JSONB,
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
  v_member public.company_members%ROWTYPE;
  v_req_bps INTEGER;
  v_req_voters INTEGER;
  v_prop_id UUID;
  v_amt NUMERIC(24,2);
  v_policy_bps INTEGER;
  v_clean_payload JSONB := '{}'::jsonb;
  v_desks TEXT[];
  v_target_uid UUID;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF p_proposal_type NOT IN ('dividend_distribution', 'major_expansion', 'reassign_desks', 'company_closure', 'set_payout_policy') THEN
    RAISE EXCEPTION 'invalid_proposal_type';
  END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'create_proposal', 10, 300);

  IF p_proposal_type = 'dividend_distribution' THEN
    IF p_payload IS NULL OR NOT (p_payload ? 'amount') THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    v_amt := app_private.round_half_even((p_payload ->> 'amount')::numeric, 2);
    IF v_amt <= 0 OR v_amt > 999999999999.00 THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    v_clean_payload := jsonb_build_object('amount', to_char(v_amt, 'FM9999999999999999999990.00'));
  ELSIF p_proposal_type = 'set_payout_policy' THEN
    IF p_payload IS NULL OR NOT (p_payload ? 'auto_payout_bps') THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    v_policy_bps := (p_payload ->> 'auto_payout_bps')::int;
    IF v_policy_bps NOT IN (0, 2500, 5000, 7500) THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    v_clean_payload := jsonb_build_object('auto_payout_bps', v_policy_bps);
  ELSIF p_proposal_type = 'reassign_desks' THEN
    v_target_uid := (p_payload ->> 'target_user_id')::uuid;
    SELECT array_agg(x) INTO v_desks FROM jsonb_array_elements_text(COALESCE(p_payload -> 'desks', '[]'::jsonb)) AS x;
    v_desks := app_private.validate_desks(v_desks);
    v_clean_payload := jsonb_build_object('target_user_id', v_target_uid, 'desks', to_jsonb(v_desks));
  ELSE
    v_clean_payload := '{}'::jsonb;
  END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'create_proposal', v_uid, ARRAY[p_company_id::text, p_proposal_type, v_clean_payload::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'create_proposal', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT * INTO v_member FROM public.company_members
  WHERE company_id = p_company_id AND user_id = v_uid AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'forbidden'; END IF;

  IF p_proposal_type = 'reassign_desks' AND NOT EXISTS (
    SELECT 1 FROM public.company_members WHERE company_id = p_company_id AND user_id = v_target_uid AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'member_not_found';
  END IF;

  IF v_comp.member_count <= 2 THEN
    v_req_bps := 10000;
    v_req_voters := 2;
  ELSE
    v_req_bps := 6000;
    v_req_voters := 2;
  END IF;

  INSERT INTO public.company_proposals (
    company_id, proposer_id, proposal_type, payload, config_version,
    status, required_bps, required_voters, expires_at
  ) VALUES (
    p_company_id, v_uid, p_proposal_type, v_clean_payload, v_comp.config_version,
    'open', v_req_bps, v_req_voters, v_now + interval '48 hours'
  )
  RETURNING id INTO v_prop_id;

  INSERT INTO public.company_proposal_votes (proposal_id, voter_id, vote, ownership_bps_snapshot)
  VALUES (v_prop_id, v_uid, TRUE, v_member.ownership_bps);

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'proposal_created',
    jsonb_build_object('proposal_type', p_proposal_type, 'proposal_id', v_prop_id)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'proposal_id', v_prop_id,
    'proposal_type', p_proposal_type,
    'status', 'open',
    'required_bps', v_req_bps,
    'required_voters', v_req_voters
  );
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'create_proposal', v_canonical_sha, 'completed', v_result, NULL
  );
  RETURN v_result;
END;
$$;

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
  v_rates RECORD;
  v_op_bal NUMERIC(24,2);
  v_reserve NUMERIC(24,2);
  v_distributable NUMERIC(24,2);
  v_amount NUMERIC(24,2);
  v_policy_bps INTEGER;
  v_member RECORD;
  v_entries JSONB := '[]'::jsonb;
  v_tx_id UUID := NULL;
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

  -- Settle FIRST (also processes any due auto-payout batch so manual & auto NEVER double-pay!)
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
    v_exp_cost := app_private.round_half_even(1800.00 * power(1.90::numeric, GREATEST(0, v_econ.expansion_tier - 1)), 2);
    v_tx_id := app_private.post_balanced_ledger_tx(
      'proposal_major_expansion', v_uid, v_comp.id, p_operation_id, v_comp.config_version,
      v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_exp_cost
    );
    UPDATE public.company_economy_state
    SET expansion_tier = LEAST(5, expansion_tier + 1),
        company_xp = company_xp + 80,
        company_level = app_private.recalculate_company_level(company_xp + 80),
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

-- 12. Updated rpc_get_company_business_overview returning live projected state + action rules + dividend previews!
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
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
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
      'unanimous_ready', (jsonb_array_length(v_accepted_ids) >= v_comp.member_count AND v_comp.member_count >= 2)
    ),
    'action_states', v_action_states,
    'dividend_previews', v_previews,
    'proposals', v_proposals
  );
END;
$$;

-- 13. Contract RPC hardening: live projected progress, permanent capacity, offline completion & impossible-offer guards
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
  v_perm_cap NUMERIC(16,4);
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

  -- Settle FIRST (accrues pre-expiry units/revenue and stamps met_deadline_at if completed offline before deadline!)
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);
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

  -- Allow claim if completed BEFORE deadline even when player returns after expires_at!
  IF v_ct.expires_at IS NOT NULL AND v_ct.expires_at <= v_now AND v_ct.met_deadline_at IS NULL THEN
    UPDATE public.company_contracts SET status = 'expired' WHERE id = v_ct.id;
    RAISE EXCEPTION 'contract_expired';
  END IF;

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

  v_perm_cap := round(v_econ.capacity_units * (1.0 + (v_econ.expansion_tier - 1) * 0.25), 4);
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
  v_max_qual_lvl INTEGER;
  v_max_cap_lvl INTEGER;
  v_max_eff_lvl INTEGER;
  v_max_reach_qual NUMERIC;
  v_max_reach_cap NUMERIC;
  v_max_reach_eff NUMERIC;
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

  -- Refuse offers that are impossible at the current upgrade cap!
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_max_qual_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_improve_quality' ->> 'max_level')::int, 10);
  v_max_cap_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_expand_capacity' ->> 'max_level')::int, 10);
  v_max_eff_lvl := COALESCE((v_cfg -> 'executive_actions' -> 'ops_boost_efficiency' ->> 'max_level')::int, 10);
  v_max_reach_qual := LEAST(150, v_econ.quality_score + GREATEST(0, v_max_qual_lvl - v_econ.ops_qual_level) * 7);
  v_max_reach_cap := (v_econ.capacity_units + GREATEST(0, v_max_cap_lvl - v_econ.ops_cap_level) * 6) * (1.0 + (5 - 1) * 0.25);
  v_max_reach_eff := LEAST(150, v_econ.efficiency_score + GREATEST(0, v_max_eff_lvl - v_econ.ops_eff_level) * 7);

  IF v_ct.min_quality > v_max_reach_qual OR v_ct.min_capacity > v_max_reach_cap OR v_ct.min_efficiency > v_max_reach_eff THEN
    RAISE EXCEPTION 'contract_requirements_impossible';
  END IF;

  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);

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

-- Minimal explicit grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_sync_my_coop_earnings()',
    'public.rpc_get_my_wallet()',
    'public.rpc_execute_executive_action(uuid, text, uuid)',
    'public.rpc_create_proposal(uuid, text, jsonb, uuid)',
    'public.rpc_execute_proposal(uuid, uuid)',
    'public.rpc_get_company_business_overview(uuid)',
    'public.rpc_claim_contract_reward(uuid, uuid, uuid)',
    'public.rpc_accept_contract(uuid, uuid, uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
