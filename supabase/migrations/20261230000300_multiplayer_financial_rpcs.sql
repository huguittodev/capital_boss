-- Phase 2.1.3 Migration 3: Transactional Ledger, Reconciliation, Lazy Settlement & Concurrency-Safe RPCs
-- Strict rules:
--   * Deterministic lock ordering (ORDER BY account_id ASC FOR UPDATE) prevents deadlocks
--   * Advisory tx lock on (actor_id, operation_id) guarantees concurrent idempotency safety
--   * Zero client-supplied prices, timestamps, or balances in public RPCs
--   * settlement_remainder NUMERIC(24,8) guarantees exact cent equivalence across subdivisions

-- Internal balanced double-entry ledger posting helper (deterministic account lock order!)
CREATE OR REPLACE FUNCTION app_private.post_balanced_ledger_tx(
  p_category TEXT,
  p_actor_user_id UUID,
  p_company_id UUID,
  p_operation_id UUID,
  p_config_version INTEGER,
  p_debit_account_id UUID,
  p_credit_account_id UUID,
  p_amount NUMERIC(24,2)
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx_id UUID := gen_random_uuid();
  v_amt NUMERIC(24,2) := app_private.round_half_even(p_amount, 2);
  v_debit_kind TEXT;
  v_credit_kind TEXT;
  v_debit_bal NUMERIC(24,2);
  v_credit_bal NUMERIC(24,2);
  v_first UUID;
  v_second UUID;
BEGIN
  IF v_amt <= 0 OR v_amt > 9999999999999999.99 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;
  IF p_debit_account_id = p_credit_account_id THEN
    RAISE EXCEPTION 'same_account_transfer_forbidden';
  END IF;

  -- Deterministic lock order by UUID prevents deadlocks on opposite-direction transfers
  IF p_debit_account_id < p_credit_account_id THEN
    v_first := p_debit_account_id;
    v_second := p_credit_account_id;
  ELSE
    v_first := p_credit_account_id;
    v_second := p_debit_account_id;
  END IF;

  PERFORM 1 FROM public.financial_accounts WHERE id = v_first FOR UPDATE;
  PERFORM 1 FROM public.financial_accounts WHERE id = v_second FOR UPDATE;

  SELECT account_kind, balance INTO v_debit_kind, v_debit_bal
  FROM public.financial_accounts WHERE id = p_debit_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'debit_account_not_found';
  END IF;

  SELECT account_kind, balance INTO v_credit_kind, v_credit_bal
  FROM public.financial_accounts WHERE id = p_credit_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'credit_account_not_found';
  END IF;

  -- Accounting convention:
  --   Non-system asset accounts (player_wallet, company_operating, company_restricted_capital):
  --     credit INCREASES spendable balance, debit DECREASES spendable balance (must stay >= 0).
  --   System counterpart accounts (system_funding, system_revenue, system_expense):
  --     balance tracks signed net ledger position (debit increases outflow, credit increases inflow).
  IF v_debit_kind NOT LIKE 'system_%' AND v_debit_bal < v_amt THEN
    RAISE EXCEPTION 'insufficient_funds';
  END IF;

  INSERT INTO public.financial_transactions (id, category, actor_user_id, company_id, operation_id, config_version)
  VALUES (v_tx_id, p_category, p_actor_user_id, p_company_id, p_operation_id, p_config_version);

  INSERT INTO public.financial_ledger_entries (tx_id, account_id, direction, amount)
  VALUES
    (v_tx_id, p_debit_account_id, 'debit', v_amt),
    (v_tx_id, p_credit_account_id, 'credit', v_amt);

  UPDATE public.financial_accounts
  SET balance = CASE WHEN account_kind LIKE 'system_%' THEN balance + v_amt ELSE balance - v_amt END,
      updated_at = now()
  WHERE id = p_debit_account_id;

  UPDATE public.financial_accounts
  SET balance = CASE WHEN account_kind LIKE 'system_%' THEN balance - v_amt ELSE balance + v_amt END,
      updated_at = now()
  WHERE id = p_credit_account_id;

  RETURN v_tx_id;
END;
$$;
REVOKE ALL ON FUNCTION app_private.post_balanced_ledger_tx(TEXT, UUID, UUID, UUID, INTEGER, UUID, UUID, NUMERIC) FROM PUBLIC;

-- Ledger reconciliation utility (internal only — never silently mutates balances!)
CREATE OR REPLACE FUNCTION app_private.reconcile_financial_ledger()
RETURNS TABLE (
  issue_kind TEXT,
  entity_id UUID,
  detail TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  -- 1. Materialized balance vs ledger sum
  SELECT
    'balance_mismatch'::text,
    fa.id,
    'materialized=' || fa.balance::text || ' ledger=' || COALESCE(SUM(
      CASE
        WHEN fa.account_kind LIKE 'system_%' THEN
          CASE WHEN le.direction = 'debit' THEN le.amount ELSE -le.amount END
        ELSE
          CASE WHEN le.direction = 'credit' THEN le.amount ELSE -le.amount END
      END
    ), 0.00)::text
  FROM public.financial_accounts fa
  LEFT JOIN public.financial_ledger_entries le ON le.account_id = fa.id
  GROUP BY fa.id, fa.account_kind, fa.balance
  HAVING fa.balance <> COALESCE(SUM(
    CASE
      WHEN fa.account_kind LIKE 'system_%' THEN
        CASE WHEN le.direction = 'debit' THEN le.amount ELSE -le.amount END
      ELSE
        CASE WHEN le.direction = 'credit' THEN le.amount ELSE -le.amount END
    END
  ), 0.00)

  UNION ALL

  -- 2. Unbalanced transactions
  SELECT
    'unbalanced_tx'::text,
    ft.id,
    'entries=' || COUNT(le.id)::text
  FROM public.financial_transactions ft
  LEFT JOIN public.financial_ledger_entries le ON le.tx_id = ft.id
  GROUP BY ft.id
  HAVING COUNT(le.id) < 2
     OR COALESCE(SUM(CASE WHEN le.direction = 'debit' THEN le.amount ELSE 0 END), 0)
        <> COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount ELSE 0 END), 0)

  UNION ALL

  -- 3. Negative non-system balances
  SELECT
    'negative_balance'::text,
    fa.id,
    'balance=' || fa.balance::text
  FROM public.financial_accounts fa
  WHERE fa.account_kind NOT LIKE 'system_%' AND fa.balance < 0;
$$;
REVOKE ALL ON FUNCTION app_private.reconcile_financial_ledger() FROM PUBLIC;

-- Exact deterministic lazy settlement helper (caller MUST hold lock on company_economy_state)
CREATE OR REPLACE FUNCTION app_private.settle_company_locked(
  p_company_id UUID,
  p_now TIMESTAMPTZ,
  p_cap_hours NUMERIC DEFAULT 24
)
RETURNS NUMERIC(24,2)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_econ public.company_economy_state%ROWTYPE;
  v_raw_elapsed NUMERIC;
  v_capped_elapsed NUMERIC;
  v_mkt_sec NUMERIC := 0;
  v_base_sec NUMERIC;
  v_gross_exact NUMERIC(24,8);
  v_opex_exact NUMERIC(24,8);
  v_net_exact NUMERIC(24,8);
  v_credit NUMERIC(24,2);
  v_new_rem NUMERIC(24,8);
  v_cap_sec NUMERIC := GREATEST(0, p_cap_hours * 3600.0);
  v_cfg_ver INTEGER;
BEGIN
  SELECT * INTO v_econ
  FROM public.company_economy_state
  WHERE company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'company_not_found';
  END IF;

  -- Never move cursor backward on clock jitter
  v_raw_elapsed := EXTRACT(EPOCH FROM (p_now - v_econ.last_settled_at));
  IF v_raw_elapsed <= 0 THEN
    RETURN 0.00;
  END IF;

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

  -- Floor to exact cent while retaining exact fractional-cent remainder (prevents refresh inflation/loss!)
  v_credit := floor(v_net_exact * 100.0) / 100.0;
  v_new_rem := v_net_exact - v_credit;

  IF v_credit > 0 THEN
    SELECT config_version INTO v_cfg_ver FROM public.companies WHERE id = p_company_id;
    PERFORM app_private.post_balanced_ledger_tx(
      'lazy_settlement_net',
      NULL,
      p_company_id,
      NULL,
      v_cfg_ver,
      '00000000-0000-4000-a000-000000000002', -- system_revenue
      v_econ.operating_account_id,
      v_credit
    );
  END IF;

  -- Advance cursor strictly to p_now so repeated refreshes CANNOT bypass accumulation cap!
  UPDATE public.company_economy_state
  SET last_settled_at = p_now,
      settlement_remainder = v_new_rem,
      marketing_bonus_bps = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN 0 ELSE marketing_bonus_bps END,
      marketing_ends_at = CASE WHEN marketing_ends_at IS NOT NULL AND marketing_ends_at <= p_now THEN NULL ELSE marketing_ends_at END,
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  RETURN v_credit;
END;
$$;
REVOKE ALL ON FUNCTION app_private.settle_company_locked(UUID, TIMESTAMPTZ, NUMERIC) FROM PUBLIC;

-- Authoritative company settlement RPC (uses server clock_timestamp() exclusively)
CREATE OR REPLACE FUNCTION public.rpc_settle_company(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_credited NUMERIC(24,2);
  v_bal NUMERIC(24,2);
  v_cap NUMERIC;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT COALESCE((g.params ->> 'settlement_cap_hours')::numeric, 24)
  INTO v_cap
  FROM public.companies c
  JOIN public.game_config_versions g ON g.version_id = c.config_version
  WHERE c.id = p_company_id;

  v_credited := app_private.settle_company_locked(p_company_id, v_now, v_cap);

  SELECT fa.balance INTO v_bal
  FROM public.company_economy_state ces
  JOIN public.financial_accounts fa ON fa.id = ces.operating_account_id
  WHERE ces.company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'credited', to_char(v_credited, 'FM9999999999999999999990.00'),
    'operating_balance', to_char(v_bal, 'FM9999999999999999999990.00'),
    'settled_at', v_now
  );
END;
$$;

-- Authoritative, idempotent, concurrency-safe company spend RPC (client NEVER supplies price!)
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
  v_existing public.idempotency_records%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cfg_ver INTEGER;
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
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  -- Serialize concurrent identical operation_id submissions for this actor
  PERFORM pg_advisory_xact_lock(hashtextextended('idem:' || v_uid::text || ':' || p_operation_id::text, 0));

  SELECT * INTO v_existing
  FROM public.idempotency_records
  WHERE actor_id = v_uid AND operation_id = p_operation_id;

  IF FOUND THEN
    IF v_existing.command_name <> ('company_spend:' || p_action_code)
       OR v_existing.payload_hash <> p_payload_hash THEN
      RAISE EXCEPTION 'idempotency_payload_mismatch';
    END IF;
    RETURN v_existing.response_json;
  END IF;

  -- Verify membership inside same tx before touching economy state
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT c.config_version, g.params INTO v_cfg_ver, v_params
  FROM public.companies c
  JOIN public.game_config_versions g ON g.version_id = c.config_version
  WHERE c.id = p_company_id;

  v_action := v_params -> 'actions' -> p_action_code;
  IF v_action IS NULL THEN
    RAISE EXCEPTION 'unknown_action_code';
  END IF;

  v_cost := app_private.round_half_even((v_action ->> 'cost')::numeric, 2);
  v_rev_mult := COALESCE((v_action ->> 'rev_mult')::numeric, 1.0);
  v_opex_mult := COALESCE((v_action ->> 'opex_mult')::numeric, 1.0);
  v_cap_hours := COALESCE((v_params ->> 'settlement_cap_hours')::numeric, 24);

  -- Lock economy state first, then settle lazily using server clock_timestamp()
  SELECT * INTO v_econ
  FROM public.company_economy_state
  WHERE company_id = p_company_id
  FOR UPDATE;

  v_settled := app_private.settle_company_locked(p_company_id, clock_timestamp(), v_cap_hours);

  -- Post balanced debit (operating account ONLY — restricted capital can NEVER be spent/withdrawn here!)
  v_tx_id := app_private.post_balanced_ledger_tx(
    'company_spend_' || p_action_code,
    v_uid,
    p_company_id,
    p_operation_id,
    v_cfg_ver,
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
    'cost_charged', to_char(v_cost, 'FM9999999999999999999990.00'),
    'settled_before_spend', to_char(v_settled, 'FM9999999999999999999990.00'),
    'operating_balance', to_char(v_bal, 'FM9999999999999999999990.00')
  );

  INSERT INTO public.idempotency_records (actor_id, operation_id, command_name, payload_hash, status, response_json, tx_id)
  VALUES (v_uid, p_operation_id, 'company_spend:' || p_action_code, p_payload_hash, 'completed', v_result, v_tx_id);

  RETURN v_result;
END;
$$;

-- Concurrency-safe company membership slot join + exact 10,000 bps rebalance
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
  v_comp public.companies%ROWTYPE;
  v_new_count INTEGER;
  v_base_bps INTEGER;
  v_rem INTEGER;
  v_idx INTEGER := 0;
  v_rec RECORD;
  v_existing public.idempotency_records%ROWTYPE;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('idem:' || v_uid::text || ':' || p_operation_id::text, 0));
  SELECT * INTO v_existing FROM public.idempotency_records WHERE actor_id = v_uid AND operation_id = p_operation_id;
  IF FOUND THEN
    RETURN v_existing.response_json;
  END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.status NOT IN ('recruiting', 'active') THEN RAISE EXCEPTION 'company_not_joinable'; END IF;

  IF EXISTS (SELECT 1 FROM public.company_members WHERE company_id = p_company_id AND user_id = v_uid AND status = 'active') THEN
    RAISE EXCEPTION 'already_member';
  END IF;

  IF v_comp.member_count >= v_comp.max_members THEN
    RAISE EXCEPTION 'company_full';
  END IF;

  v_new_count := v_comp.member_count + 1;
  INSERT INTO public.company_members (company_id, user_id, ownership_bps, status)
  VALUES (p_company_id, v_uid, 1, 'active');

  -- Deterministic equal basis-point rebalance (sum MUST equal 10000!)
  v_base_bps := 10000 / v_new_count;
  v_rem := 10000 - (v_base_bps * v_new_count);
  FOR v_rec IN
    SELECT user_id FROM public.company_members
    WHERE company_id = p_company_id AND status = 'active'
    ORDER BY joined_at ASC, user_id ASC
  LOOP
    v_idx := v_idx + 1;
    UPDATE public.company_members
    SET ownership_bps = v_base_bps + CASE WHEN v_idx <= v_rem THEN 1 ELSE 0 END
    WHERE company_id = p_company_id AND user_id = v_rec.user_id;
  END LOOP;

  UPDATE public.companies
  SET member_count = v_new_count,
      status = CASE WHEN v_new_count >= 2 THEN 'active' ELSE status END,
      updated_at = now()
  WHERE id = p_company_id;

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', p_company_id,
    'member_count', v_new_count,
    'ownership_bps', v_base_bps
  );

  INSERT INTO public.idempotency_records (actor_id, operation_id, command_name, payload_hash, status, response_json)
  VALUES (v_uid, p_operation_id, 'join_company_slot', md5(p_company_id::text), 'completed', v_result);

  RETURN v_result;
END;
$$;

-- Safe retrieval of caller's own operation result (cross-user replay blocked!)
CREATE OR REPLACE FUNCTION public.rpc_get_operation_result(p_operation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rec public.idempotency_records%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_rec
  FROM public.idempotency_records
  WHERE actor_id = v_uid AND operation_id = p_operation_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'command_name', v_rec.command_name,
    'status', v_rec.status,
    'response_json', v_rec.response_json,
    'tx_id', v_rec.tx_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_settle_company(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_execute_company_spend(UUID, TEXT, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_join_company_slot(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_get_operation_result(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_settle_company(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_execute_company_spend(UUID, TEXT, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_join_company_slot(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_operation_result(UUID) TO authenticated;
