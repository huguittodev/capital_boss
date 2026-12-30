-- Phase 2.3.5 Migration 10: Profits, Exact-Cent Dividends, Lightweight Governance & Business Overview
-- Incremental migration preserving Migrations 1-9.

-- 1. Governance proposals & votes tables
CREATE TABLE public.company_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  proposer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  proposal_type TEXT NOT NULL CHECK (proposal_type IN (
    'dividend_distribution', 'major_expansion', 'reassign_desks', 'company_closure'
  )),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  config_version INTEGER NOT NULL REFERENCES public.game_config_versions(version_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'rejected', 'expired', 'executed', 'cancelled')),
  required_bps INTEGER NOT NULL CHECK (required_bps BETWEEN 5000 AND 10000),
  required_voters INTEGER NOT NULL CHECK (required_voters BETWEEN 2 AND 4),
  expires_at TIMESTAMPTZ NOT NULL,
  executed_at TIMESTAMPTZ,
  execution_tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_company_proposals_lookup
  ON public.company_proposals (company_id, status, created_at DESC);

CREATE TABLE public.company_proposal_votes (
  proposal_id UUID NOT NULL REFERENCES public.company_proposals(id) ON DELETE RESTRICT,
  voter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  vote BOOLEAN NOT NULL,
  ownership_bps_snapshot INTEGER NOT NULL CHECK (ownership_bps_snapshot BETWEEN 1 AND 10000),
  voted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (proposal_id, voter_id)
);

REVOKE ALL ON TABLE public.company_proposals, public.company_proposal_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.company_proposals, public.company_proposal_votes TO authenticated;
ALTER TABLE public.company_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_proposal_votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY company_proposals_select_member ON public.company_proposals
  FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

CREATE POLICY company_proposal_votes_select_member ON public.company_proposal_votes
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.company_proposals p
    WHERE p.id = proposal_id AND app_private.is_active_company_member(p.company_id, (select auth.uid()))
  ));

-- 2. Create governance proposal (strict payload allowlist, records proposer YES vote atomically)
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
  v_clean_payload JSONB := '{}'::jsonb;
  v_desks TEXT[];
  v_target_uid UUID;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF p_proposal_type NOT IN ('dividend_distribution', 'major_expansion', 'reassign_desks', 'company_closure') THEN
    RAISE EXCEPTION 'invalid_proposal_type';
  END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'create_proposal', 10, 300);

  -- Strict payload allowlist validation
  IF p_proposal_type = 'dividend_distribution' THEN
    IF p_payload IS NULL OR NOT (p_payload ? 'amount') THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    v_amt := app_private.round_half_even((p_payload ->> 'amount')::numeric, 2);
    IF v_amt <= 0 OR v_amt > 999999999999.00 THEN RAISE EXCEPTION 'invalid_amount'; END IF;
    v_clean_payload := jsonb_build_object('amount', to_char(v_amt, 'FM9999999999999999999990.00'));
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

  -- Voting thresholds: 2-player unanimous (prevents unilateral raiding); 3-4 player qualified majority (>=60% & >=2 voters)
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

  -- Record proposer's explicit YES vote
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

-- 3. Vote on open proposal (duplicate-safe, auto-approves or auto-rejects deterministically)
CREATE OR REPLACE FUNCTION public.rpc_vote_proposal(
  p_proposal_id UUID,
  p_approve BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_prop public.company_proposals%ROWTYPE;
  v_member public.company_members%ROWTYPE;
  v_yes_bps INTEGER;
  v_yes_voters INTEGER;
  v_no_bps INTEGER;
  v_new_status TEXT := 'open';
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_prop FROM public.company_proposals WHERE id = p_proposal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'proposal_not_found'; END IF;

  PERFORM 1 FROM public.companies WHERE id = v_prop.company_id FOR UPDATE;
  SELECT * INTO v_prop FROM public.company_proposals WHERE id = p_proposal_id FOR UPDATE;

  SELECT * INTO v_member FROM public.company_members
  WHERE company_id = v_prop.company_id AND user_id = v_uid AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'forbidden'; END IF;

  IF v_prop.status <> 'open' THEN RAISE EXCEPTION 'proposal_not_open'; END IF;
  IF v_prop.expires_at <= v_now THEN
    UPDATE public.company_proposals SET status = 'expired' WHERE id = v_prop.id;
    RAISE EXCEPTION 'proposal_expired';
  END IF;

  IF EXISTS (SELECT 1 FROM public.company_proposal_votes WHERE proposal_id = v_prop.id AND voter_id = v_uid) THEN
    RAISE EXCEPTION 'already_voted';
  END IF;

  INSERT INTO public.company_proposal_votes (proposal_id, voter_id, vote, ownership_bps_snapshot)
  VALUES (v_prop.id, v_uid, p_approve, v_member.ownership_bps);

  SELECT
    COALESCE(SUM(CASE WHEN vote THEN ownership_bps_snapshot ELSE 0 END), 0)::int,
    COALESCE(SUM(CASE WHEN vote THEN 1 ELSE 0 END), 0)::int,
    COALESCE(SUM(CASE WHEN NOT vote THEN ownership_bps_snapshot ELSE 0 END), 0)::int
  INTO v_yes_bps, v_yes_voters, v_no_bps
  FROM public.company_proposal_votes
  WHERE proposal_id = v_prop.id;

  IF v_yes_bps >= v_prop.required_bps AND v_yes_voters >= v_prop.required_voters THEN
    v_new_status := 'approved';
  ELSIF (10000 - v_no_bps) < v_prop.required_bps THEN
    v_new_status := 'rejected';
  END IF;

  IF v_new_status <> 'open' THEN
    UPDATE public.company_proposals SET status = v_new_status WHERE id = v_prop.id;
  END IF;

  PERFORM app_private.log_company_activity(
    v_prop.company_id, v_uid, 'proposal_voted',
    jsonb_build_object('proposal_id', v_prop.id, 'approve', p_approve, 'status', v_new_status)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'proposal_id', v_prop.id,
    'status', v_new_status,
    'yes_bps', v_yes_bps,
    'yes_voters', v_yes_voters
  );
END;
$$;

-- 4. Execute approved proposal atomically (exactly-once + exact-cent dividend distribution!)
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
  v_total_cents BIGINT;
  v_allocated_cents BIGINT := 0;
  v_member RECORD;
  v_share_cents BIGINT;
  v_rem_cents BIGINT;
  v_entries JSONB := '[]'::jsonb;
  v_tx_id UUID := NULL;
  v_exp_cost NUMERIC(24,2);
  v_target_uid UUID;
  v_desks TEXT[];
  v_result JSONB;
  v_idx INTEGER := 0;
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

  -- Lock company via proposal lookup then company -> economy -> proposal (consistent lock order!)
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

  -- Settle company FIRST so balances & profits are completely up to date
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
    -- CRITICAL: Starter capital can NEVER be withdrawn as dividends! Only realized cumulative profit!
    v_distributable := GREATEST(0.00, LEAST(
      v_op_bal - v_reserve,
      v_econ.cumulative_operating_profit - v_econ.cumulative_dividends_paid
    ));
    IF v_amount > v_distributable THEN
      RAISE EXCEPTION 'insufficient_distributable_earnings';
    END IF;

    -- Exact-cent deterministic allocation (largest remainder -> founder/tenure/UUID tie-break)
    v_total_cents := (v_amount * 100)::bigint;
    v_entries := jsonb_build_array(
      jsonb_build_object('account_id', v_econ.operating_account_id, 'direction', 'debit', 'amount', to_char(v_amount, 'FM9999999999999999999990.00'))
    );

    -- Exact-cent deterministic allocation (largest remainder -> ownership/tenure/UUID tie-break) without temp tables
    WITH alloc AS (
      SELECT
        cm.user_id,
        fa.id AS wallet_id,
        cm.ownership_bps,
        cm.joined_at,
        floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)::bigint AS base_cents,
        ((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)
          - floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0) AS frac
      FROM public.company_members cm
      JOIN public.financial_accounts fa ON fa.owner_user_id = cm.user_id AND fa.account_kind = 'player_wallet'
      WHERE cm.company_id = v_comp.id AND cm.status = 'active'
    )
    SELECT COALESCE(SUM(base_cents), 0)::bigint INTO v_allocated_cents FROM alloc;
    v_rem_cents := v_total_cents - v_allocated_cents;

    FOR v_member IN
      WITH alloc AS (
        SELECT
          cm.user_id,
          fa.id AS wallet_id,
          cm.ownership_bps,
          cm.joined_at,
          floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)::bigint AS base_cents,
          ((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0)
            - floor((v_total_cents::numeric * cm.ownership_bps::numeric) / 10000.0) AS frac
        FROM public.company_members cm
        JOIN public.financial_accounts fa ON fa.owner_user_id = cm.user_id AND fa.account_kind = 'player_wallet'
        WHERE cm.company_id = v_comp.id AND cm.status = 'active'
      )
      SELECT * FROM alloc
      ORDER BY frac DESC, ownership_bps DESC, joined_at ASC, user_id ASC
    LOOP
      v_idx := v_idx + 1;
      v_share_cents := v_member.base_cents + CASE WHEN v_idx <= v_rem_cents THEN 1 ELSE 0 END;
      IF v_share_cents > 0 THEN
        v_entries := v_entries || jsonb_build_array(
          jsonb_build_object('account_id', v_member.wallet_id, 'direction', 'credit', 'amount', to_char(v_share_cents / 100.0, 'FM9999999999999999999990.00'))
        );
        v_alloc_map := v_alloc_map || jsonb_build_array(
          jsonb_build_object('user_id', v_member.user_id, 'amount', to_char(v_share_cents / 100.0, 'FM9999999999999999999990.00'))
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

-- 5. Compact authoritative business overview RPC (single round-trip for Supabase Free egress!)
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
  v_sector_cfg JSONB;
  v_rates RECORD;
  v_op_bal NUMERIC(24,2);
  v_res_bal NUMERIC(24,2);
  v_reserve NUMERIC(24,2);
  v_distributable NUMERIC(24,2);
  v_fp TEXT;
  v_accepted_ids JSONB;
  v_proposals JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT g.params INTO v_cfg FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;
  v_sector_cfg := v_cfg -> 'sectors' -> v_comp.sector_id;

  SELECT balance INTO v_op_bal FROM public.financial_accounts WHERE id = v_econ.operating_account_id;
  SELECT balance INTO v_res_bal FROM public.financial_accounts WHERE id = v_econ.restricted_capital_account_id;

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
    ORDER BY p.created_at DESC LIMIT 15
  ) s;

  RETURN jsonb_build_object(
    'ok', true,
    'sim_version', v_econ.sim_version,
    'company_level', v_econ.company_level,
    'company_xp', v_econ.company_xp,
    'expansion_tier', v_econ.expansion_tier,
    'distress_mode', v_econ.distress_mode,
    'strategic_focus', v_econ.strategic_focus,
    'strategic_focus_ends_at', v_econ.strategic_focus_ends_at,
    'active_campaign_code', v_econ.active_campaign_code,
    'marketing_ends_at', v_econ.marketing_ends_at,
    'campaign_cooldown_until', v_econ.campaign_cooldown_until,
    'capacity_units', v_rates.effective_capacity,
    'effective_demand', v_rates.effective_demand,
    'fulfilled_units', v_rates.fulfilled_units,
    'utilization_bps', v_rates.utilization_bps,
    'quality_score', v_econ.quality_score,
    'efficiency_score', v_econ.efficiency_score,
    'reputation_score', v_econ.reputation_score,
    'cost_opt_bps', v_econ.cost_opt_bps,
    'hourly_revenue', to_char(app_private.round_half_even(v_rates.hourly_revenue, 2), 'FM9999999999999999999990.00'),
    'hourly_var_cost', to_char(app_private.round_half_even(v_rates.hourly_var_cost, 2), 'FM9999999999999999999990.00'),
    'hourly_fixed_cost', to_char(app_private.round_half_even(v_rates.hourly_fixed_cost, 2), 'FM9999999999999999999990.00'),
    'hourly_net', to_char(app_private.round_half_even(v_rates.hourly_net, 2), 'FM9999999999999999999990.00'),
    'operating_balance', to_char(v_op_bal, 'FM9999999999999999999990.00'),
    'restricted_balance', to_char(v_res_bal, 'FM9999999999999999999990.00'),
    'required_reserve', to_char(v_reserve, 'FM9999999999999999999990.00'),
    'distributable_earnings', to_char(v_distributable, 'FM9999999999999999999990.00'),
    'cumulative_operating_profit', to_char(v_econ.cumulative_operating_profit, 'FM9999999999999999999990.00'),
    'cumulative_dividends_paid', to_char(v_econ.cumulative_dividends_paid, 'FM9999999999999999999990.00'),
    'contracts_completed_count', v_econ.contracts_completed_count,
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
    'proposals', v_proposals
  );
END;
$$;

-- 6. Extend account deletion request to cancel open proposals authored by the deleting user
CREATE OR REPLACE FUNCTION public.rpc_request_account_deletion()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.profiles%ROWTYPE;
  v_tomb TEXT;
  v_has_company BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
  IF v_prof.lifecycle_status IN ('deletion_requested', 'deleted') THEN
    RETURN jsonb_build_object('ok', true, 'already_requested', true, 'lifecycle_status', v_prof.lifecycle_status);
  END IF;

  v_has_company := EXISTS (
    SELECT 1 FROM public.company_members cm WHERE cm.user_id = v_uid AND cm.status = 'active'
  );

  DELETE FROM public.friendships WHERE user_low = v_uid OR user_high = v_uid;
  UPDATE public.friend_requests SET status = 'cancelled', responded_at = now()
  WHERE (sender_id = v_uid OR recipient_id = v_uid) AND status = 'pending';
  UPDATE public.company_invitations SET status = 'cancelled', responded_at = now()
  WHERE (inviter_id = v_uid OR invitee_id = v_uid) AND status = 'pending';
  UPDATE public.matchmaking_requests SET status = 'cancelled', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available');
  UPDATE public.company_proposals SET status = 'cancelled'
  WHERE proposer_id = v_uid AND status = 'open';

  v_tomb := 'del_' || left(replace(v_uid::text, '-', ''), 12);
  UPDATE public.profiles
  SET handle = v_tomb,
      normalized_handle = v_tomb,
      display_name = 'Deleted Player',
      lifecycle_status = 'deletion_requested',
      moderation_status = 'restricted',
      deleted_at = now(),
      updated_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'already_requested', false,
    'lifecycle_status', 'deletion_requested',
    'pending_company_departure', v_has_company
  );
END;
$$;

-- Minimal explicit EXECUTE grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_create_proposal(uuid, text, jsonb, uuid)',
    'public.rpc_vote_proposal(uuid, boolean)',
    'public.rpc_execute_proposal(uuid, uuid)',
    'public.rpc_get_company_business_overview(uuid)',
    'public.rpc_request_account_deletion()'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;
