-- Phase 2.6.1 Migration 22: Co-op Launch Seed Funding & Anti-Soft-Lock System (Option 1)
--
-- Design invariants:
--   1. Forward-only migration: preserves game_config_versions 1..6 and all existing companies/wallets intact.
--   2. Starter Work Order raised from $500.00 -> $1,250.00 (15s, once per account) to match 50% of
--      Global Maritime Fleet ($2,500.00 total = $1,250.00 each for 2 founders).
--   3. Capped Solo -> Co-op Personal Wallet Seed Top-Up (`rpc_fund_coop_wallet_from_solo`):
--        - Bounded by BOTH resulting Co-op wallet ceiling ($1,250.00) AND UTC daily cap ($1,250.00/day).
--        - Advisory xact lock + balanced double-entry ledger tx (`solo_wallet_seed`) + idempotency receipt.
--        - Zero possibility for Solo billionaires to inject millions into Co-op Wallet.
--   4. Repeatable Anti-Soft-Lock Backup Gig (`rpc_start_backup_gig`, `rpc_claim_backup_gig`):
--        - 30s quick harbor dispatch paying +$350.00, clamped so wallet never exceeds $1,250.00.
--        - Strictly gated to players who already claimed the one-time Starter Work Order, have NO
--          operational Co-op company (`active`, `expanding`, `hibernating`), have `wallet_balance < $1,250.00`,
--          and have claimed < 4 backup gigs in the current UTC day.
--        - Recruiting/ready lobbies do NOT block backup gigs so founders raising launch capital never deadlock.
--   5. Every new table enables RLS; every SECURITY DEFINER RPC sets `search_path = ''` and revokes PUBLIC/anon.

-- 1. Seed game_config_versions v7 by cloning v6
UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE AND version_id <> 7;

INSERT INTO public.game_config_versions (version_id, is_active, params)
SELECT
  7,
  TRUE,
  jsonb_set(
    v6.params,
    '{starter_work_order_reward}',
    '"1250.00"'::jsonb,
    TRUE
  ) || jsonb_build_object(
    'coop_seed_funding',
    jsonb_build_object(
      'enabled', TRUE,
      'wallet_ceiling', '1250.00',
      'daily_cap', '1250.00',
      'min_amount', '1.00',
      'backup_gig_enabled', TRUE,
      'backup_gig_reward', '350.00',
      'backup_gig_duration_seconds', 30,
      'backup_gig_daily_cap_count', 4
    )
  )
FROM public.game_config_versions v6
WHERE v6.version_id = 6
ON CONFLICT (version_id) DO UPDATE
SET is_active = TRUE,
    params = EXCLUDED.params;

UPDATE public.game_config_versions SET is_active = (version_id = 7);

-- 2. Immutable audit table for capped Solo -> Co-op Personal Wallet seed top-ups
CREATE TABLE IF NOT EXISTS public.player_wallet_seed_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  utc_day DATE NOT NULL,
  amount NUMERIC(24,2) NOT NULL CHECK (amount > 0.00 AND amount <= 9999999999999999.99),
  wallet_balance_before NUMERIC(24,2) NOT NULL CHECK (wallet_balance_before >= 0.00),
  wallet_balance_after NUMERIC(24,2) NOT NULL CHECK (wallet_balance_after >= 0.00),
  tx_id UUID NOT NULL UNIQUE REFERENCES public.financial_transactions(id),
  operation_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_player_wallet_seed_transfers_user_day
  ON public.player_wallet_seed_transfers (user_id, utc_day);

REVOKE ALL ON TABLE public.player_wallet_seed_transfers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.player_wallet_seed_transfers TO authenticated;
ALTER TABLE public.player_wallet_seed_transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_wallet_seed_transfers_select_own ON public.player_wallet_seed_transfers;
CREATE POLICY player_wallet_seed_transfers_select_own
  ON public.player_wallet_seed_transfers
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id AND app_private.is_active_account((select auth.uid())));

-- 3. Repeatable anti-soft-lock quick harbor dispatch backup gigs
CREATE TABLE IF NOT EXISTS public.player_backup_gigs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  utc_day DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'claimed', 'cancelled')),
  reward_amount NUMERIC(24,2) NOT NULL CHECK (reward_amount > 0.00),
  started_at TIMESTAMPTZ NOT NULL,
  completes_at TIMESTAMPTZ NOT NULL,
  claimed_at TIMESTAMPTZ,
  tx_id UUID UNIQUE REFERENCES public.financial_transactions(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_player_backup_gigs_user_day
  ON public.player_backup_gigs (user_id, utc_day, status);

CREATE UNIQUE INDEX IF NOT EXISTS ux_player_backup_gigs_one_in_progress
  ON public.player_backup_gigs (user_id)
  WHERE status = 'in_progress';

REVOKE ALL ON TABLE public.player_backup_gigs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.player_backup_gigs TO authenticated;
ALTER TABLE public.player_backup_gigs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_backup_gigs_select_own ON public.player_backup_gigs;
CREATE POLICY player_backup_gigs_select_own
  ON public.player_backup_gigs
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id AND app_private.is_active_account((select auth.uid())));

-- 4. Private helpers
CREATE OR REPLACE FUNCTION app_private.get_coop_seed_config()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(g.params -> 'coop_seed_funding', '{}'::jsonb)
  FROM public.game_config_versions g
  WHERE g.is_active = TRUE
  ORDER BY g.version_id DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION app_private.get_coop_seed_config() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.has_operational_coop_company(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_members cm
    JOIN public.companies c ON c.id = cm.company_id
    WHERE cm.user_id = p_user_id
      AND cm.status = 'active'
      AND c.status IN ('active', 'expanding', 'hibernating')
  );
$$;
REVOKE ALL ON FUNCTION app_private.has_operational_coop_company(UUID) FROM PUBLIC, anon, authenticated;

-- 5. Public RPC: get Co-op seed funding & anti-soft-lock backup gig status
CREATE OR REPLACE FUNCTION public.rpc_get_coop_seed_funding_status()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_utc_day DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_cfg JSONB := app_private.get_coop_seed_config();
  v_enabled BOOLEAN := COALESCE((v_cfg ->> 'enabled')::boolean, FALSE);
  v_wallet_ceiling NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'wallet_ceiling')::numeric, 1250.00), 2);
  v_daily_cap NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'daily_cap')::numeric, 1250.00), 2);
  v_min_amount NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'min_amount')::numeric, 1.00), 2);
  v_gig_enabled BOOLEAN := COALESCE((v_cfg ->> 'backup_gig_enabled')::boolean, FALSE);
  v_gig_reward NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'backup_gig_reward')::numeric, 350.00), 2);
  v_gig_dur_sec INTEGER := GREATEST(1, COALESCE((v_cfg ->> 'backup_gig_duration_seconds')::int, 30));
  v_gig_daily_cap_count INTEGER := GREATEST(1, COALESCE((v_cfg ->> 'backup_gig_daily_cap_count')::int, 4));
  v_wallet_bal NUMERIC(24,2) := 0.00;
  v_used_today NUMERIC(24,2) := 0.00;
  v_daily_remaining NUMERIC(24,2);
  v_ceiling_remaining NUMERIC(24,2);
  v_max_fundable NUMERIC(24,2);
  v_starter_claimed BOOLEAN := FALSE;
  v_has_operational BOOLEAN := FALSE;
  v_gigs_claimed_today INTEGER := 0;
  v_active_gig public.player_backup_gigs%ROWTYPE;
  v_has_active_gig BOOLEAN := FALSE;
  v_next_gig_reward NUMERIC(24,2);
  v_gig_eligible BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT COALESCE(fa.balance, 0.00)
  INTO v_wallet_bal
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id = v_uid
    AND fa.account_kind = 'player_wallet';
  v_wallet_bal := COALESCE(v_wallet_bal, 0.00);

  SELECT COALESCE(SUM(t.amount), 0.00)
  INTO v_used_today
  FROM public.player_wallet_seed_transfers t
  WHERE t.user_id = v_uid
    AND t.utc_day = v_utc_day;
  v_used_today := app_private.round_half_even(COALESCE(v_used_today, 0.00), 2);

  v_daily_remaining := GREATEST(0.00, v_daily_cap - v_used_today);
  v_ceiling_remaining := GREATEST(0.00, v_wallet_ceiling - v_wallet_bal);
  v_max_fundable := app_private.round_half_even(LEAST(v_daily_remaining, v_ceiling_remaining), 2);

  SELECT EXISTS (
    SELECT 1 FROM public.onboarding_funding_claims WHERE user_id = v_uid
  ) INTO v_starter_claimed;

  v_has_operational := app_private.has_operational_coop_company(v_uid);

  SELECT COUNT(*)::int
  INTO v_gigs_claimed_today
  FROM public.player_backup_gigs g
  WHERE g.user_id = v_uid
    AND g.utc_day = v_utc_day
    AND g.status = 'claimed';

  SELECT *
  INTO v_active_gig
  FROM public.player_backup_gigs g
  WHERE g.user_id = v_uid
    AND g.status = 'in_progress'
  LIMIT 1;
  v_has_active_gig := FOUND;

  v_next_gig_reward := app_private.round_half_even(LEAST(v_gig_reward, GREATEST(0.00, v_ceiling_remaining)), 2);
  v_gig_eligible := v_gig_enabled
    AND v_starter_claimed
    AND (NOT v_has_operational)
    AND (
      v_has_active_gig
      OR (v_wallet_bal < v_wallet_ceiling AND v_gigs_claimed_today < v_gig_daily_cap_count)
    );

  RETURN jsonb_build_object(
    'ok', true,
    'enabled', v_enabled,
    'server_now', v_now,
    'utc_day', to_char(v_utc_day, 'YYYY-MM-DD'),
    'wallet_balance', to_char(v_wallet_bal, 'FM9999999999999999999990.00'),
    'wallet_ceiling', to_char(v_wallet_ceiling, 'FM9999999999999999999990.00'),
    'daily_cap', to_char(v_daily_cap, 'FM9999999999999999999990.00'),
    'min_amount', to_char(v_min_amount, 'FM9999999999999999999990.00'),
    'used_today', to_char(v_used_today, 'FM9999999999999999999990.00'),
    'daily_remaining', to_char(v_daily_remaining, 'FM9999999999999999999990.00'),
    'max_fundable', to_char(v_max_fundable, 'FM9999999999999999999990.00'),
    'starter_claimed', v_starter_claimed,
    'has_operational_company', v_has_operational,
    'backup_gig', jsonb_build_object(
      'enabled', v_gig_enabled,
      'eligible', v_gig_eligible,
      'reward_amount', to_char(v_next_gig_reward, 'FM9999999999999999999990.00'),
      'duration_seconds', v_gig_dur_sec,
      'claimed_today', v_gigs_claimed_today,
      'daily_cap_count', v_gig_daily_cap_count,
      'active_gig', CASE WHEN v_has_active_gig THEN jsonb_build_object(
        'id', v_active_gig.id,
        'status', v_active_gig.status,
        'reward_amount', to_char(v_active_gig.reward_amount, 'FM9999999999999999999990.00'),
        'started_at', v_active_gig.started_at,
        'completes_at', v_active_gig.completes_at,
        'claimed_at', v_active_gig.claimed_at,
        'is_ready', (v_now >= v_active_gig.completes_at)
      ) ELSE NULL END
    )
  );
END;
$$;

-- 6. Public RPC: capped Solo -> Co-op Personal Wallet seed top-up
CREATE OR REPLACE FUNCTION public.rpc_fund_coop_wallet_from_solo(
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
  v_utc_day DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_cfg JSONB := app_private.get_coop_seed_config();
  v_enabled BOOLEAN := COALESCE((v_cfg ->> 'enabled')::boolean, FALSE);
  v_wallet_ceiling NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'wallet_ceiling')::numeric, 1250.00), 2);
  v_daily_cap NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'daily_cap')::numeric, 1250.00), 2);
  v_min_amount NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'min_amount')::numeric, 1.00), 2);
  v_amt NUMERIC(24,2);
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_wallet_id UUID;
  v_wallet_bal NUMERIC(24,2);
  v_used_today NUMERIC(24,2);
  v_daily_remaining NUMERIC(24,2);
  v_ceiling_remaining NUMERIC(24,2);
  v_max_fundable NUMERIC(24,2);
  v_cfg_ver INTEGER;
  v_tx_id UUID;
  v_new_bal NUMERIC(24,2);
  v_new_used NUMERIC(24,2);
  v_new_daily_rem NUMERIC(24,2);
  v_new_max NUMERIC(24,2);
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT v_enabled THEN RAISE EXCEPTION 'solo_bridge_disabled'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 9999999999999999.99 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  v_amt := app_private.round_half_even(p_amount, 2);
  IF v_amt < v_min_amount THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'fund_coop_wallet_from_solo',
    v_uid,
    ARRAY[to_char(v_amt, 'FM9999999999999999999990.00')]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'fund_coop_wallet_from_solo', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('wallet_seed:' || v_uid::text || ':' || v_utc_day::text, 0));
  PERFORM app_private.enforce_rate_limit(v_uid, 'wallet_seed_funding', 15, 60);

  SELECT fa.id, fa.balance
  INTO v_wallet_id, v_wallet_bal
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id = v_uid
    AND fa.account_kind = 'player_wallet'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found';
  END IF;

  SELECT COALESCE(SUM(t.amount), 0.00)
  INTO v_used_today
  FROM public.player_wallet_seed_transfers t
  WHERE t.user_id = v_uid
    AND t.utc_day = v_utc_day;
  v_used_today := app_private.round_half_even(COALESCE(v_used_today, 0.00), 2);

  v_ceiling_remaining := GREATEST(0.00, v_wallet_ceiling - v_wallet_bal);
  v_daily_remaining := GREATEST(0.00, v_daily_cap - v_used_today);
  v_max_fundable := app_private.round_half_even(LEAST(v_daily_remaining, v_ceiling_remaining), 2);

  IF v_ceiling_remaining <= 0.00 THEN
    RAISE EXCEPTION 'seed_wallet_ceiling_reached';
  END IF;
  IF v_daily_remaining <= 0.00 THEN
    RAISE EXCEPTION 'seed_daily_cap_reached';
  END IF;
  IF v_amt > v_max_fundable THEN
    RAISE EXCEPTION 'seed_amount_exceeds_limit';
  END IF;

  SELECT g.version_id INTO v_cfg_ver
  FROM public.game_config_versions g
  WHERE g.is_active = TRUE
  ORDER BY g.version_id DESC
  LIMIT 1;
  v_cfg_ver := COALESCE(v_cfg_ver, 7);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'solo_wallet_seed',
    v_uid,
    NULL,
    p_operation_id,
    v_cfg_ver,
    '00000000-0000-4000-a000-000000000001',
    v_wallet_id,
    v_amt
  );

  SELECT fa.balance INTO v_new_bal
  FROM public.financial_accounts fa
  WHERE fa.id = v_wallet_id;

  INSERT INTO public.player_wallet_seed_transfers (
    user_id, utc_day, amount, wallet_balance_before, wallet_balance_after, tx_id, operation_id
  )
  VALUES (
    v_uid, v_utc_day, v_amt, v_wallet_bal, v_new_bal, v_tx_id, p_operation_id
  );

  v_new_used := app_private.round_half_even(v_used_today + v_amt, 2);
  v_new_daily_rem := GREATEST(0.00, v_daily_cap - v_new_used);
  v_new_max := app_private.round_half_even(LEAST(v_new_daily_rem, GREATEST(0.00, v_wallet_ceiling - v_new_bal)), 2);

  PERFORM app_private.emit_realtime_invalidation(
    'cb:user:' || v_uid::text,
    'account',
    'solo_wallet_seed',
    NULL
  );

  v_result := jsonb_build_object(
    'ok', true,
    'tx_id', v_tx_id,
    'amount', to_char(v_amt, 'FM9999999999999999999990.00'),
    'wallet_balance', to_char(COALESCE(v_new_bal, 0.00), 'FM9999999999999999999990.00'),
    'wallet_ceiling', to_char(v_wallet_ceiling, 'FM9999999999999999999990.00'),
    'daily_cap', to_char(v_daily_cap, 'FM9999999999999999999990.00'),
    'used_today', to_char(v_new_used, 'FM9999999999999999999990.00'),
    'daily_remaining', to_char(v_new_daily_rem, 'FM9999999999999999999990.00'),
    'max_fundable', to_char(v_new_max, 'FM9999999999999999999990.00'),
    'utc_day', to_char(v_utc_day, 'YYYY-MM-DD')
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'fund_coop_wallet_from_solo', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 7. Public RPC: start repeatable anti-soft-lock quick harbor dispatch backup gig
CREATE OR REPLACE FUNCTION public.rpc_start_backup_gig()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_utc_day DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_cfg JSONB := app_private.get_coop_seed_config();
  v_gig_enabled BOOLEAN := COALESCE((v_cfg ->> 'backup_gig_enabled')::boolean, FALSE);
  v_wallet_ceiling NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'wallet_ceiling')::numeric, 1250.00), 2);
  v_base_reward NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'backup_gig_reward')::numeric, 350.00), 2);
  v_dur_sec INTEGER := GREATEST(1, COALESCE((v_cfg ->> 'backup_gig_duration_seconds')::int, 30));
  v_daily_cap_count INTEGER := GREATEST(1, COALESCE((v_cfg ->> 'backup_gig_daily_cap_count')::int, 4));
  v_wallet_bal NUMERIC(24,2) := 0.00;
  v_gigs_claimed_today INTEGER := 0;
  v_reward NUMERIC(24,2);
  v_gig public.player_backup_gigs%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF NOT v_gig_enabled THEN RAISE EXCEPTION 'backup_gig_not_eligible'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('backup_gig:' || v_uid::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.onboarding_funding_claims WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'starter_order_available';
  END IF;

  IF app_private.has_operational_coop_company(v_uid) THEN
    RAISE EXCEPTION 'backup_gig_not_eligible';
  END IF;

  SELECT * INTO v_gig
  FROM public.player_backup_gigs g
  WHERE g.user_id = v_uid
    AND g.status = 'in_progress'
  FOR UPDATE;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'server_now', v_now,
      'id', v_gig.id,
      'status', v_gig.status,
      'reward_amount', to_char(v_gig.reward_amount, 'FM9999999999999999999990.00'),
      'started_at', v_gig.started_at,
      'completes_at', v_gig.completes_at,
      'is_ready', (v_now >= v_gig.completes_at)
    );
  END IF;

  SELECT COALESCE(fa.balance, 0.00)
  INTO v_wallet_bal
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id = v_uid
    AND fa.account_kind = 'player_wallet';
  v_wallet_bal := COALESCE(v_wallet_bal, 0.00);

  IF v_wallet_bal >= v_wallet_ceiling THEN
    RAISE EXCEPTION 'seed_wallet_ceiling_reached';
  END IF;

  SELECT COUNT(*)::int
  INTO v_gigs_claimed_today
  FROM public.player_backup_gigs g
  WHERE g.user_id = v_uid
    AND g.utc_day = v_utc_day
    AND g.status = 'claimed';

  IF v_gigs_claimed_today >= v_daily_cap_count THEN
    RAISE EXCEPTION 'backup_gig_daily_cap_reached';
  END IF;

  v_reward := app_private.round_half_even(LEAST(v_base_reward, GREATEST(0.01, v_wallet_ceiling - v_wallet_bal)), 2);

  INSERT INTO public.player_backup_gigs (
    user_id, utc_day, status, reward_amount, started_at, completes_at
  )
  VALUES (
    v_uid, v_utc_day, 'in_progress', v_reward, v_now, v_now + make_interval(secs => v_dur_sec)
  )
  RETURNING * INTO v_gig;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', v_now,
    'id', v_gig.id,
    'status', v_gig.status,
    'reward_amount', to_char(v_gig.reward_amount, 'FM9999999999999999999990.00'),
    'started_at', v_gig.started_at,
    'completes_at', v_gig.completes_at,
    'is_ready', FALSE
  );
END;
$$;

-- 8. Public RPC: claim completed backup gig (clamped to wallet_ceiling)
CREATE OR REPLACE FUNCTION public.rpc_claim_backup_gig(p_operation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_utc_day DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_cfg JSONB := app_private.get_coop_seed_config();
  v_wallet_ceiling NUMERIC(24,2) := app_private.round_half_even(COALESCE((v_cfg ->> 'wallet_ceiling')::numeric, 1250.00), 2);
  v_daily_cap_count INTEGER := GREATEST(1, COALESCE((v_cfg ->> 'backup_gig_daily_cap_count')::int, 4));
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_gig public.player_backup_gigs%ROWTYPE;
  v_gigs_claimed_today INTEGER := 0;
  v_wallet_id UUID;
  v_wallet_bal NUMERIC(24,2);
  v_payout NUMERIC(24,2);
  v_cfg_ver INTEGER;
  v_tx_id UUID;
  v_new_bal NUMERIC(24,2);
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'claim_backup_gig',
    v_uid,
    ARRAY[v_uid::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'claim_backup_gig', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('backup_gig:' || v_uid::text, 0));

  SELECT * INTO v_gig
  FROM public.player_backup_gigs g
  WHERE g.user_id = v_uid
    AND g.status = 'in_progress'
  FOR UPDATE;

  IF NOT FOUND OR v_now < v_gig.completes_at THEN
    RAISE EXCEPTION 'backup_gig_not_ready';
  END IF;

  IF app_private.has_operational_coop_company(v_uid) THEN
    RAISE EXCEPTION 'backup_gig_not_eligible';
  END IF;

  SELECT COUNT(*)::int
  INTO v_gigs_claimed_today
  FROM public.player_backup_gigs g
  WHERE g.user_id = v_uid
    AND g.utc_day = v_utc_day
    AND g.status = 'claimed';

  IF v_gigs_claimed_today >= v_daily_cap_count THEN
    RAISE EXCEPTION 'backup_gig_daily_cap_reached';
  END IF;

  SELECT fa.id, fa.balance
  INTO v_wallet_id, v_wallet_bal
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id = v_uid
    AND fa.account_kind = 'player_wallet'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found';
  END IF;

  v_payout := app_private.round_half_even(LEAST(v_gig.reward_amount, GREATEST(0.00, v_wallet_ceiling - v_wallet_bal)), 2);
  IF v_payout <= 0.00 THEN
    RAISE EXCEPTION 'seed_wallet_ceiling_reached';
  END IF;

  SELECT g.version_id INTO v_cfg_ver
  FROM public.game_config_versions g
  WHERE g.is_active = TRUE
  ORDER BY g.version_id DESC
  LIMIT 1;
  v_cfg_ver := COALESCE(v_cfg_ver, 7);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'backup_work_order',
    v_uid,
    NULL,
    p_operation_id,
    v_cfg_ver,
    '00000000-0000-4000-a000-000000000001',
    v_wallet_id,
    v_payout
  );

  UPDATE public.player_backup_gigs
  SET status = 'claimed',
      reward_amount = v_payout,
      claimed_at = v_now,
      tx_id = v_tx_id
  WHERE id = v_gig.id;

  SELECT fa.balance INTO v_new_bal
  FROM public.financial_accounts fa
  WHERE fa.id = v_wallet_id;

  PERFORM app_private.emit_realtime_invalidation(
    'cb:user:' || v_uid::text,
    'account',
    'backup_work_order',
    NULL
  );

  v_result := jsonb_build_object(
    'ok', true,
    'gig_id', v_gig.id,
    'tx_id', v_tx_id,
    'reward_amount', to_char(v_payout, 'FM9999999999999999999990.00'),
    'wallet_balance', to_char(COALESCE(v_new_bal, 0.00), 'FM9999999999999999999990.00'),
    'claimed_today', v_gigs_claimed_today + 1
  );

  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'claim_backup_gig', v_canonical_sha, 'completed', v_result, v_tx_id
  );
  RETURN v_result;
END;
$$;

-- 9. Minimal explicit grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_get_coop_seed_funding_status()',
    'public.rpc_fund_coop_wallet_from_solo(numeric, uuid)',
    'public.rpc_start_backup_gig()',
    'public.rpc_claim_backup_gig(uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
