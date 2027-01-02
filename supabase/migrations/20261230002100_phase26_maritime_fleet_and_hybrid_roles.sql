-- Phase 2.6 Migration 21: Global Maritime Fleet (`maritime_fleet`), Option A Catalog,
-- Hybrid Specialty Roles & Company Governance Mode (`one_partner_one_vote` / `ownership_weighted`).
--
-- Design invariants:
--   1. Forward-only migration: preserves game_config_versions 2..5 and all legacy companies intact.
--   2. Option A catalog: new creations allow `maritime_fleet` & `tech_studio` (existing `artisan_roastery` stays playable).
--   3. Bespoke Maritime economy uses `custom_hourly_revenue` / `custom_hourly_opex` on `company_economy_state`
--      so lazy settlement, auto-dividends, safety reserves, and live UI projection remain 100% consistent.
--   4. Hybrid Specialty Model: every active member can act on daily operations (zero deadlocks),
--      while choosing a specialty grants real -15% cost / +15% bonus / stronger convoy synergy.
--   5. Governance Mode: founder picks `one_partner_one_vote` or `ownership_weighted` at creation;
--      voting applies only to strategic proposals (dividends, expansion, policy, closure).
--   6. Every new table enables RLS; every SECURITY DEFINER RPC revokes PUBLIC/anon execute.

-- 1. Schema extensions
ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_sector_id_check;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_sector_id_check
  CHECK (sector_id IN ('tech_studio', 'artisan_roastery', 'clean_manufacturing', 'maritime_fleet'));

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS governance_mode TEXT NOT NULL DEFAULT 'ownership_weighted'
  CHECK (governance_mode IN ('one_partner_one_vote', 'ownership_weighted'));

ALTER TABLE public.company_members
  ADD COLUMN IF NOT EXISTS specialty TEXT NOT NULL DEFAULT 'navigator'
  CHECK (specialty IN ('navigator', 'fleet_engineer', 'trade_broker', 'treasurer'));

ALTER TABLE public.company_members
  ADD COLUMN IF NOT EXISTS specialty_updated_at TIMESTAMPTZ;

ALTER TABLE public.company_economy_state
  ADD COLUMN IF NOT EXISTS custom_hourly_revenue NUMERIC(24,2) DEFAULT NULL
    CHECK (custom_hourly_revenue IS NULL OR custom_hourly_revenue >= 0),
  ADD COLUMN IF NOT EXISTS custom_hourly_opex NUMERIC(24,2) DEFAULT NULL
    CHECK (custom_hourly_opex IS NULL OR custom_hourly_opex >= 0);

-- Extend activity event codes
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
    'solo_capital_contributed',
    'maritime_region_unlocked', 'maritime_ship_bought', 'maritime_route_assigned',
    'maritime_convoy_launched', 'maritime_convoy_joined', 'maritime_convoy_claimed',
    'maritime_fleet_maintained', 'specialty_updated'
  ));

-- 2. Update compute_company_rates to support custom_hourly_revenue/opex cleanly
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
  IF p_econ.custom_hourly_revenue IS NOT NULL THEN
    v_rev := GREATEST(0.00, p_econ.custom_hourly_revenue) * (CASE WHEN p_econ.distress_mode THEN 0.70 ELSE 1.0 END);
    v_fcost := GREATEST(0.00, COALESCE(p_econ.custom_hourly_opex, 0.00)) * (CASE WHEN p_econ.distress_mode THEN 0.75 ELSE 1.0 END);
    RETURN QUERY SELECT
      GREATEST(1::numeric, p_econ.capacity_units)::numeric(16,4),
      GREATEST(1::numeric, p_econ.base_demand_units)::numeric(16,4),
      GREATEST(1::numeric, p_econ.capacity_units)::numeric(16,4),
      10000,
      round(v_rev, 6),
      0.000000::numeric(24,6),
      round(v_fcost, 6),
      round(v_rev - v_fcost, 6);
    RETURN;
  END IF;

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

-- 3. Maritime Fleet tables + RLS + Realtime triggers
CREATE TABLE IF NOT EXISTS public.company_maritime_state (
  company_id UUID PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  unlocked_regions TEXT[] NOT NULL DEFAULT ARRAY['mediterranean']::TEXT[],
  fleet_counts JSONB NOT NULL DEFAULT '{"feeder_freighter":1,"panamax_container":0,"vlcc_tanker":0,"megamax_carrier":0}'::jsonb,
  route_assignments JSONB NOT NULL DEFAULT '{"med_gibraltar":{"feeder_freighter":1}}'::jsonb,
  fleet_condition_bps INTEGER NOT NULL DEFAULT 10000 CHECK (fleet_condition_bps BETWEEN 6500 AND 10000),
  last_maintained_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_convoys_completed INTEGER NOT NULL DEFAULT 0 CHECK (total_convoys_completed >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.company_maritime_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_maritime_state_select_member ON public.company_maritime_state;
CREATE POLICY company_maritime_state_select_member
  ON public.company_maritime_state
  FOR SELECT
  TO authenticated
  USING (app_private.is_active_company_member(company_id, (SELECT auth.uid())));
REVOKE ALL ON TABLE public.company_maritime_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.company_maritime_state TO authenticated;

CREATE TABLE IF NOT EXISTS public.company_maritime_convoys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  route_id TEXT NOT NULL,
  launched_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  joined_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  CHECK (joined_by IS NULL OR joined_by <> launched_by),
  status TEXT NOT NULL CHECK (status IN ('sailing', 'claimed')),
  dispatch_cost NUMERIC(24,2) NOT NULL CHECK (dispatch_cost >= 0),
  base_reward NUMERIC(24,2) NOT NULL CHECK (base_reward > 0),
  synergy_mult NUMERIC(6,3) NOT NULL DEFAULT 1.000 CHECK (synergy_mult >= 1.000 AND synergy_mult <= 3.000),
  demand_mult_snapshot NUMERIC(6,3) NOT NULL DEFAULT 1.000,
  launched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  claimed_at TIMESTAMPTZ,
  claimed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reward_tx_id UUID REFERENCES public.financial_transactions(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_company_maritime_convoys_lookup
  ON public.company_maritime_convoys (company_id, status, launched_at DESC);

ALTER TABLE public.company_maritime_convoys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_maritime_convoys_select_member ON public.company_maritime_convoys;
CREATE POLICY company_maritime_convoys_select_member
  ON public.company_maritime_convoys
  FOR SELECT
  TO authenticated
  USING (app_private.is_active_company_member(company_id, (SELECT auth.uid())));
REVOKE ALL ON TABLE public.company_maritime_convoys FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.company_maritime_convoys TO authenticated;

CREATE OR REPLACE FUNCTION app_private.trg_rt_maritime_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.emit_realtime_invalidation(
    'cb:company:' || NEW.company_id::text,
    'business',
    TG_TABLE_NAME,
    NEW.company_id
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.trg_rt_maritime_invalidation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS rt_inval_maritime_state ON public.company_maritime_state;
CREATE TRIGGER rt_inval_maritime_state
  AFTER INSERT OR UPDATE ON public.company_maritime_state
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_maritime_invalidation();

DROP TRIGGER IF EXISTS rt_inval_maritime_convoys ON public.company_maritime_convoys;
CREATE TRIGGER rt_inval_maritime_convoys
  AFTER INSERT OR UPDATE ON public.company_maritime_convoys
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_maritime_invalidation();

-- 4. Seed game_config_versions v6 (cloning v5 + Option A catalog + Maritime Fleet economy)
UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;

INSERT INTO public.game_config_versions (version_id, is_active, params)
SELECT
  6,
  TRUE,
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          v5.params,
          '{allowed_new_sectors}',
          '["maritime_fleet", "tech_studio"]'::jsonb
        ),
        '{launch_costs,maritime_fleet}',
        '"2500.00"'::jsonb
      ),
      '{hybrid_capital,sectors,maritime_fleet}',
      '{"scale_tier":2,"base_daily_cap":"5000.00","hard_daily_cap":"20000.00"}'::jsonb
    ),
    '{sectors,maritime_fleet}',
    '{"base_rev":"70.00","base_opex":"14.00","fixed_opex":"14.00","unit_price":"10.00","var_cost":"0.00","retainer_enabled":false}'::jsonb
  ) || jsonb_build_object(
    'maritime',
    jsonb_build_object(
      'convoy_duration_seconds', 900,
      'convoy_join_synergy_mult', 1.65,
      'convoy_specialist_synergy_mult', 1.85,
      'specialty_discount_bps', 1500,
      'specialty_bonus_bps', 1500,
      'surge_window_seconds', 14400,
      'regions', jsonb_build_object(
        'mediterranean', jsonb_build_object('unlock_cost', '0.00', 'order', 1, 'min_regions', 0),
        'north_atlantic', jsonb_build_object('unlock_cost', '1800.00', 'order', 2, 'min_regions', 1),
        'panama_corridor', jsonb_build_object('unlock_cost', '5500.00', 'order', 3, 'min_regions', 2),
        'indian_ocean', jsonb_build_object('unlock_cost', '14000.00', 'order', 4, 'min_regions', 3),
        'east_asia', jsonb_build_object('unlock_cost', '35000.00', 'order', 5, 'min_regions', 4),
        'arctic_express', jsonb_build_object('unlock_cost', '85000.00', 'order', 6, 'min_regions', 5)
      ),
      'routes', jsonb_build_object(
        'med_gibraltar', jsonb_build_object('region', 'mediterranean', 'base_mult', 1.00, 'order', 1),
        'med_suez', jsonb_build_object('region', 'mediterranean', 'base_mult', 1.15, 'order', 2),
        'atl_rotterdam_ny', jsonb_build_object('region', 'north_atlantic', 'base_mult', 1.35, 'order', 3),
        'pan_canal_link', jsonb_build_object('region', 'panama_corridor', 'base_mult', 1.55, 'order', 4),
        'pan_pacific_coast', jsonb_build_object('region', 'panama_corridor', 'base_mult', 1.45, 'order', 5),
        'ind_dubai_mumbai', jsonb_build_object('region', 'indian_ocean', 'base_mult', 1.75, 'order', 6),
        'asia_singapore_tokyo', jsonb_build_object('region', 'east_asia', 'base_mult', 2.05, 'order', 7),
        'arc_northern_sea', jsonb_build_object('region', 'arctic_express', 'base_mult', 2.45, 'order', 8)
      ),
      'ships', jsonb_build_object(
        'feeder_freighter', jsonb_build_object('cost', '450.00', 'hourly_rev', '52.00', 'hourly_opex', '10.00', 'teu', 10, 'min_regions', 1, 'xp', 25, 'order', 1),
        'panamax_container', jsonb_build_object('cost', '1800.00', 'hourly_rev', '230.00', 'hourly_opex', '42.00', 'teu', 45, 'min_regions', 2, 'xp', 55, 'order', 2),
        'vlcc_tanker', jsonb_build_object('cost', '6500.00', 'hourly_rev', '920.00', 'hourly_opex', '160.00', 'teu', 160, 'min_regions', 3, 'xp', 110, 'order', 3),
        'megamax_carrier', jsonb_build_object('cost', '22000.00', 'hourly_rev', '3600.00', 'hourly_opex', '560.00', 'teu', 500, 'min_regions', 4, 'xp', 220, 'order', 4)
      )
    )
  )
FROM public.game_config_versions v5
WHERE v5.version_id = 5
ON CONFLICT (version_id) DO UPDATE
SET is_active = EXCLUDED.is_active,
    params = EXCLUDED.params;

UPDATE public.game_config_versions SET is_active = (version_id = 6);

-- 5. Deterministic Maritime helpers
CREATE OR REPLACE FUNCTION app_private.get_maritime_config()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(g.params -> 'maritime', '{}'::jsonb)
  FROM public.game_config_versions g
  WHERE g.version_id = 6;
$$;
REVOKE ALL ON FUNCTION app_private.get_maritime_config() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.compute_maritime_route_demand_mult(
  p_company_id UUID,
  p_route_id TEXT,
  p_now TIMESTAMPTZ DEFAULT clock_timestamp()
)
RETURNS NUMERIC(6,3)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_bucket BIGINT := floor(extract(epoch FROM p_now) / 14400.0)::bigint;
  v_routes TEXT[] := ARRAY[
    'med_gibraltar', 'med_suez', 'atl_rotterdam_ny', 'pan_canal_link',
    'pan_pacific_coast', 'ind_dubai_mumbai', 'asia_singapore_tokyo', 'arc_northern_sea'
  ];
  v_hot_idx INTEGER;
  v_warm_idx INTEGER;
  v_h BIGINT;
BEGIN
  v_hot_idx := 1 + (abs(hashtextextended(p_company_id::text || ':hot:' || v_bucket::text, 0)) % array_length(v_routes, 1))::int;
  IF p_route_id = v_routes[v_hot_idx] THEN
    RETURN 2.200;
  END IF;

  v_warm_idx := 1 + ((v_hot_idx + 2) % array_length(v_routes, 1));
  IF p_route_id = v_routes[v_warm_idx] THEN
    RETURN 1.750;
  END IF;

  v_h := abs(hashtextextended(p_company_id::text || ':' || p_route_id || ':' || v_bucket::text, 0)) % 100;
  IF v_h < 35 THEN
    RETURN 1.350;
  END IF;
  RETURN 1.000;
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_maritime_route_demand_mult(UUID, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.compute_maritime_condition_bps(
  p_state public.company_maritime_state,
  p_now TIMESTAMPTZ DEFAULT clock_timestamp()
)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_elapsed_hours NUMERIC := GREATEST(0, extract(epoch FROM (p_now - p_state.last_maintained_at)) / 3600.0);
  v_wear INTEGER := floor(v_elapsed_hours * 150.0)::int;
BEGIN
  RETURN GREATEST(6500, LEAST(10000, p_state.fleet_condition_bps - v_wear));
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_maritime_condition_bps(public.company_maritime_state, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.compute_maritime_maintenance_cost(
  p_state public.company_maritime_state,
  p_cfg JSONB,
  p_now TIMESTAMPTZ,
  p_discount_bps INTEGER DEFAULT 0
)
RETURNS NUMERIC(24,2)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_cond INTEGER := app_private.compute_maritime_condition_bps(p_state, p_now);
  v_wear_bps INTEGER := GREATEST(0, 10000 - v_cond);
  v_ship_val NUMERIC := 0.00;
  v_key TEXT;
  v_cnt INTEGER;
  v_base NUMERIC;
BEGIN
  IF v_wear_bps <= 0 THEN
    RETURN 0.00;
  END IF;
  FOR v_key IN SELECT jsonb_object_keys(COALESCE(p_cfg -> 'ships', '{}'::jsonb)) LOOP
    v_cnt := GREATEST(0, COALESCE((p_state.fleet_counts ->> v_key)::int, 0));
    v_ship_val := v_ship_val + (v_cnt * COALESCE((p_cfg -> 'ships' -> v_key ->> 'cost')::numeric, 0));
  END LOOP;
  v_base := GREATEST(25.00, v_ship_val * 0.08 * (v_wear_bps::numeric / 3500.0));
  IF p_discount_bps > 0 THEN
    v_base := v_base * (1.0 - (LEAST(5000, p_discount_bps)::numeric / 10000.0));
  END IF;
  RETURN app_private.round_half_even(v_base, 2);
END;
$$;
REVOKE ALL ON FUNCTION app_private.compute_maritime_maintenance_cost(public.company_maritime_state, JSONB, TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.sync_maritime_company_rates(
  p_company_id UUID,
  p_now TIMESTAMPTZ DEFAULT clock_timestamp()
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cfg JSONB := app_private.get_maritime_config();
  v_ms public.company_maritime_state%ROWTYPE;
  v_cond_bps INTEGER;
  v_has_treasurer BOOLEAN := FALSE;
  v_route_key TEXT;
  v_ship_key TEXT;
  v_route_base NUMERIC;
  v_demand_mult NUMERIC;
  v_ship_rev NUMERIC;
  v_ship_opex NUMERIC;
  v_cnt INTEGER;
  v_total_rev NUMERIC(24,2) := 0.00;
  v_total_opex NUMERIC(24,2) := 0.00;
BEGIN
  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id;
  IF NOT FOUND THEN RETURN; END IF;

  v_cond_bps := app_private.compute_maritime_condition_bps(v_ms, p_now);

  SELECT EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = p_company_id
      AND cm.status = 'active'
      AND cm.specialty = 'treasurer'
  ) INTO v_has_treasurer;

  FOR v_route_key IN SELECT jsonb_object_keys(COALESCE(v_ms.route_assignments, '{}'::jsonb)) LOOP
    IF NOT (v_cfg -> 'routes' ? v_route_key) THEN CONTINUE; END IF;
    IF NOT ((v_cfg -> 'routes' -> v_route_key ->> 'region') = ANY(v_ms.unlocked_regions)) THEN CONTINUE; END IF;
    v_route_base := COALESCE((v_cfg -> 'routes' -> v_route_key ->> 'base_mult')::numeric, 1.0);
    v_demand_mult := app_private.compute_maritime_route_demand_mult(p_company_id, v_route_key, p_now);
    FOR v_ship_key IN SELECT jsonb_object_keys(COALESCE(v_ms.route_assignments -> v_route_key, '{}'::jsonb)) LOOP
      v_cnt := GREATEST(0, COALESCE((v_ms.route_assignments -> v_route_key ->> v_ship_key)::int, 0));
      IF v_cnt <= 0 THEN CONTINUE; END IF;
      v_ship_rev := COALESCE((v_cfg -> 'ships' -> v_ship_key ->> 'hourly_rev')::numeric, 0.0);
      v_total_rev := v_total_rev + (v_cnt * v_ship_rev * v_route_base * v_demand_mult * (v_cond_bps::numeric / 10000.0));
    END LOOP;
  END LOOP;

  FOR v_ship_key IN SELECT jsonb_object_keys(COALESCE(v_ms.fleet_counts, '{}'::jsonb)) LOOP
    v_cnt := GREATEST(0, COALESCE((v_ms.fleet_counts ->> v_ship_key)::int, 0));
    v_ship_opex := COALESCE((v_cfg -> 'ships' -> v_ship_key ->> 'hourly_opex')::numeric, 0.0);
    v_total_opex := v_total_opex + (v_cnt * v_ship_opex);
  END LOOP;

  IF v_has_treasurer THEN
    v_total_opex := v_total_opex * 0.85;
  END IF;

  UPDATE public.company_economy_state
  SET custom_hourly_revenue = app_private.round_half_even(v_total_rev, 2),
      custom_hourly_opex = app_private.round_half_even(v_total_opex, 2),
      state_version = state_version + 1
  WHERE company_id = p_company_id;
END;
$$;
REVOKE ALL ON FUNCTION app_private.sync_maritime_company_rates(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- Auto-initialize maritime state whenever a maritime_fleet company becomes active
CREATE OR REPLACE FUNCTION app_private.trg_init_maritime_state_on_activate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.sector_id = 'maritime_fleet' AND NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active' THEN
    INSERT INTO public.company_maritime_state (company_id)
    VALUES (NEW.id)
    ON CONFLICT (company_id) DO NOTHING;
    PERFORM app_private.sync_maritime_company_rates(NEW.id, clock_timestamp());
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.trg_init_maritime_state_on_activate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS init_maritime_state_on_activate ON public.companies;
CREATE TRIGGER init_maritime_state_on_activate
  AFTER UPDATE OF status ON public.companies
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_init_maritime_state_on_activate();

-- 6. Replace rpc_create_company to support `maritime_fleet` + `p_governance_mode`
DROP FUNCTION IF EXISTS public.rpc_create_company(text, text, text, integer, text, text, uuid);
CREATE OR REPLACE FUNCTION public.rpc_create_company(
  p_name TEXT,
  p_sector_id TEXT,
  p_visibility TEXT DEFAULT 'private',
  p_max_members INTEGER DEFAULT 4,
  p_preferred_lang TEXT DEFAULT 'en',
  p_play_style TEXT DEFAULT 'balanced',
  p_operation_id UUID DEFAULT NULL,
  p_governance_mode TEXT DEFAULT 'one_partner_one_vote'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := trim(COALESCE(p_name, ''));
  v_norm_name TEXT := lower(regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g'));
  v_vis TEXT := CASE WHEN p_visibility IN ('private', 'public') THEN p_visibility ELSE 'private' END;
  v_lang TEXT := CASE WHEN p_preferred_lang IN ('en', 'es') THEN p_preferred_lang ELSE 'en' END;
  v_style TEXT := CASE WHEN p_play_style IN ('casual', 'balanced', 'active') THEN p_play_style ELSE 'balanced' END;
  v_gov TEXT := CASE WHEN p_governance_mode IN ('one_partner_one_vote', 'ownership_weighted') THEN p_governance_mode ELSE 'one_partner_one_vote' END;
  v_cfg public.game_config_versions%ROWTYPE;
  v_active_companies INTEGER;
  v_max_companies INTEGER := 3;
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

  IF p_sector_id NOT IN ('tech_studio', 'artisan_roastery', 'clean_manufacturing', 'maritime_fleet') THEN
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
    ARRAY[v_norm_name, p_sector_id, v_vis, p_max_members::text, v_lang, v_style, v_gov]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'create_company', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'create_company', 5, 300);
  PERFORM pg_advisory_xact_lock(hashtextextended('user_comp_limit:' || v_uid::text, 0));

  SELECT * INTO v_cfg FROM public.game_config_versions WHERE is_active = TRUE ORDER BY version_id DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'config_unavailable'; END IF;

  IF v_cfg.params ? 'allowed_new_sectors' AND NOT (v_cfg.params -> 'allowed_new_sectors' ? p_sector_id) THEN
    RAISE EXCEPTION 'sector_not_available_for_new';
  END IF;

  v_max_companies := COALESCE((v_cfg.params ->> 'max_active_companies_per_player')::int, 3);
  SELECT COUNT(*)::int INTO v_active_companies
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.status = 'active'
    AND c.status NOT IN ('closed', 'archived');

  IF v_active_companies >= v_max_companies THEN
    RAISE EXCEPTION 'company_limit_reached';
  END IF;

  v_fee := app_private.round_half_even(COALESCE((v_cfg.params ->> 'company_creation_fee')::numeric, 0.00), 2);
  v_base_rev := app_private.round_half_even(COALESCE((v_cfg.params -> 'sectors' -> p_sector_id ->> 'base_rev')::numeric, 70.00), 2);
  v_base_opex := app_private.round_half_even(COALESCE((v_cfg.params -> 'sectors' -> p_sector_id ->> 'base_opex')::numeric, 14.00), 2);

  INSERT INTO public.companies (
    id, name, normalized_name, sector_id, visibility, status, max_members, member_count,
    config_version, created_by, ownership_finalized, preferred_lang, play_style, governance_mode
  ) VALUES (
    v_comp_id, v_name, v_norm_name, p_sector_id, v_vis, 'recruiting', p_max_members, 1,
    v_cfg.version_id, v_uid, FALSE, v_lang, v_style, v_gov
  );

  INSERT INTO public.company_members (company_id, user_id, ownership_bps, status, lead_desks, specialty)
  VALUES (v_comp_id, v_uid, 10000, 'active', ARRAY['ceo']::TEXT[], 'navigator');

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
    jsonb_build_object('sector_id', p_sector_id, 'max_members', p_max_members, 'governance_mode', v_gov)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', v_comp_id,
    'name', v_name,
    'sector_id', p_sector_id,
    'governance_mode', v_gov,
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

-- 7. Update rpc_vote_proposal to honor governance_mode (`one_partner_one_vote` vs `ownership_weighted`)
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
  v_comp public.companies%ROWTYPE;
  v_prop public.company_proposals%ROWTYPE;
  v_member public.company_members%ROWTYPE;
  v_yes_bps INTEGER;
  v_yes_voters INTEGER;
  v_no_bps INTEGER;
  v_no_voters INTEGER;
  v_total_members INTEGER;
  v_new_status TEXT := 'open';
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_prop FROM public.company_proposals WHERE id = p_proposal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'proposal_not_found'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = v_prop.company_id FOR UPDATE;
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

  SELECT COUNT(*)::int INTO v_total_members
  FROM public.company_members WHERE company_id = v_prop.company_id AND status = 'active';

  SELECT
    COALESCE(SUM(CASE WHEN vote THEN ownership_bps_snapshot ELSE 0 END), 0)::int,
    COALESCE(SUM(CASE WHEN vote THEN 1 ELSE 0 END), 0)::int,
    COALESCE(SUM(CASE WHEN NOT vote THEN ownership_bps_snapshot ELSE 0 END), 0)::int,
    COALESCE(SUM(CASE WHEN NOT vote THEN 1 ELSE 0 END), 0)::int
  INTO v_yes_bps, v_yes_voters, v_no_bps, v_no_voters
  FROM public.company_proposal_votes
  WHERE proposal_id = v_prop.id;

  IF v_comp.governance_mode = 'one_partner_one_vote' THEN
    IF v_yes_voters >= v_prop.required_voters THEN
      v_new_status := 'approved';
    ELSIF (v_total_members - v_no_voters) < v_prop.required_voters THEN
      v_new_status := 'rejected';
    END IF;
  ELSE
    IF v_yes_bps >= v_prop.required_bps AND v_yes_voters >= v_prop.required_voters THEN
      v_new_status := 'approved';
    ELSIF (10000 - v_no_bps) < v_prop.required_bps THEN
      v_new_status := 'rejected';
    END IF;
  END IF;

  IF v_new_status <> 'open' THEN
    UPDATE public.company_proposals SET status = v_new_status WHERE id = v_prop.id;
  END IF;

  PERFORM app_private.log_company_activity(
    v_prop.company_id, v_uid, 'proposal_voted',
    jsonb_build_object('proposal_id', v_prop.id, 'approve', p_approve, 'status', v_new_status, 'governance_mode', v_comp.governance_mode)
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

-- 8. Extend rpc_get_company_capital_bridge_status with governance_mode & specialties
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
  v_my_spec TEXT := 'navigator';
  v_specs JSONB := '[]'::jsonb;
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

  SELECT cm.specialty INTO v_my_spec
  FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.user_id = v_uid AND cm.status = 'active';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'user_id', cm.user_id,
    'handle', p.handle,
    'specialty', cm.specialty
  ) ORDER BY p.handle ASC), '[]'::jsonb)
  INTO v_specs
  FROM public.company_members cm
  JOIN public.profiles p ON p.id = cm.user_id
  WHERE cm.company_id = p_company_id AND cm.status = 'active';

  v_reset_at := ((v_cap.utc_day + 1)::timestamp AT TIME ZONE 'UTC');

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'sector_id', v_comp.sector_id,
    'company_status', v_comp.status,
    'governance_mode', v_comp.governance_mode,
    'my_specialty', COALESCE(v_my_spec, 'navigator'),
    'member_specialties', v_specs,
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

-- 9. Public RPC: set partner specialty (non-blocking bonus role)
CREATE OR REPLACE FUNCTION public.rpc_set_my_specialty(
  p_company_id UUID,
  p_specialty TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_comp public.companies%ROWTYPE;
  v_mem public.company_members%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_specialty NOT IN ('navigator', 'fleet_engineer', 'trade_broker', 'treasurer') THEN
    RAISE EXCEPTION 'invalid_desk';
  END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;

  SELECT * INTO v_mem FROM public.company_members
  WHERE company_id = p_company_id AND user_id = v_uid AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'forbidden'; END IF;

  IF v_mem.specialty = p_specialty THEN
    RETURN jsonb_build_object('ok', true, 'specialty', p_specialty);
  END IF;

  IF v_comp.status IN ('active', 'expanding')
     AND v_mem.specialty_updated_at IS NOT NULL
     AND (v_mem.specialty_updated_at + interval '1 hour') > v_now THEN
    RAISE EXCEPTION 'specialty_on_cooldown';
  END IF;

  UPDATE public.company_members
  SET specialty = p_specialty,
      specialty_updated_at = v_now
  WHERE company_id = p_company_id AND user_id = v_uid;

  IF v_comp.sector_id = 'maritime_fleet' AND v_comp.status IN ('active', 'expanding') THEN
    PERFORM app_private.sync_maritime_company_rates(p_company_id, v_now);
  END IF;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'specialty_updated',
    jsonb_build_object('specialty', p_specialty)
  );

  RETURN jsonb_build_object('ok', true, 'specialty', p_specialty);
END;
$$;

-- 10. Public RPC: Maritime Fleet full overview
CREATE OR REPLACE FUNCTION public.rpc_get_maritime_overview(
  p_company_id UUID
)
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
  v_ms public.company_maritime_state%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_my_spec TEXT := 'navigator';
  v_specs JSONB := '[]'::jsonb;
  v_cond_bps INTEGER;
  v_eng_disc INTEGER := 0;
  v_nav_disc INTEGER := 0;
  v_maint_cost NUMERIC(24,2);
  v_idle JSONB := '{}'::jsonb;
  v_routes JSONB := '[]'::jsonb;
  v_regions JSONB := '[]'::jsonb;
  v_ships JSONB := '[]'::jsonb;
  v_active_convoy JSONB := NULL;
  v_recent_convoys JSONB := '[]'::jsonb;
  v_surge_sec INTEGER;
  v_next_surge_in_sec INTEGER;
  v_ship_key TEXT;
  v_route_key TEXT;
  v_owned INTEGER;
  v_assigned INTEGER;
  v_route_base NUMERIC;
  v_dem NUMERIC;
  v_route_rev NUMERIC;
  v_op_bal NUMERIC(24,2) := 0.00;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.sector_id <> 'maritime_fleet' THEN RAISE EXCEPTION 'invalid_sector'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id;
  SELECT COALESCE(fa.balance, 0.00) INTO v_op_bal FROM public.financial_accounts fa WHERE fa.id = v_econ.operating_account_id;

  INSERT INTO public.company_maritime_state (company_id)
  VALUES (p_company_id)
  ON CONFLICT (company_id) DO NOTHING;

  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id;
  SELECT cm.specialty INTO v_my_spec FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.user_id = v_uid AND cm.status = 'active';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'user_id', cm.user_id, 'handle', p.handle, 'specialty', cm.specialty
  ) ORDER BY p.handle ASC), '[]'::jsonb) INTO v_specs
  FROM public.company_members cm
  JOIN public.profiles p ON p.id = cm.user_id
  WHERE cm.company_id = p_company_id AND cm.status = 'active';

  v_nav_disc := CASE WHEN v_my_spec = 'navigator' THEN COALESCE((v_cfg ->> 'specialty_discount_bps')::int, 1500) ELSE 0 END;
  v_eng_disc := CASE WHEN v_my_spec = 'fleet_engineer' THEN COALESCE((v_cfg ->> 'specialty_discount_bps')::int, 1500) ELSE 0 END;
  v_cond_bps := app_private.compute_maritime_condition_bps(v_ms, v_now);
  v_maint_cost := app_private.compute_maritime_maintenance_cost(v_ms, v_cfg, v_now, v_eng_disc);

  v_surge_sec := COALESCE((v_cfg ->> 'surge_window_seconds')::int, 14400);
  v_next_surge_in_sec := GREATEST(1, v_surge_sec - (floor(extract(epoch FROM v_now))::bigint % v_surge_sec)::int);

  -- Compute idle fleet per ship class
  FOR v_ship_key IN SELECT jsonb_object_keys(COALESCE(v_cfg -> 'ships', '{}'::jsonb)) LOOP
    v_owned := GREATEST(0, COALESCE((v_ms.fleet_counts ->> v_ship_key)::int, 0));
    v_assigned := 0;
    FOR v_route_key IN SELECT jsonb_object_keys(COALESCE(v_ms.route_assignments, '{}'::jsonb)) LOOP
      v_assigned := v_assigned + GREATEST(0, COALESCE((v_ms.route_assignments -> v_route_key ->> v_ship_key)::int, 0));
    END LOOP;
    v_idle := v_idle || jsonb_build_object(v_ship_key, GREATEST(0, v_owned - v_assigned));
  END LOOP;

  -- Build regions catalog with caller's discounted price
  SELECT COALESCE(jsonb_agg(r_obj ORDER BY (r_obj ->> 'order')::int), '[]'::jsonb) INTO v_regions
  FROM (
    SELECT jsonb_build_object(
      'id', k,
      'order', (v ->> 'order')::int,
      'min_regions', (v ->> 'min_regions')::int,
      'unlocked', (k = ANY(v_ms.unlocked_regions)),
      'base_cost', to_char(app_private.round_half_even((v ->> 'unlock_cost')::numeric, 2), 'FM9999999999999999999990.00'),
      'effective_cost', to_char(app_private.round_half_even((v ->> 'unlock_cost')::numeric * (1.0 - v_nav_disc::numeric / 10000.0), 2), 'FM9999999999999999999990.00')
    ) AS r_obj
    FROM jsonb_each(COALESCE(v_cfg -> 'regions', '{}'::jsonb)) AS e(k, v)
  ) t;

  -- Build ships catalog with caller's discounted price
  SELECT COALESCE(jsonb_agg(s_obj ORDER BY (s_obj ->> 'order')::int), '[]'::jsonb) INTO v_ships
  FROM (
    SELECT jsonb_build_object(
      'id', k,
      'order', (v ->> 'order')::int,
      'min_regions', (v ->> 'min_regions')::int,
      'unlocked', (array_length(v_ms.unlocked_regions, 1) >= (v ->> 'min_regions')::int),
      'owned', GREATEST(0, COALESCE((v_ms.fleet_counts ->> k)::int, 0)),
      'idle', GREATEST(0, COALESCE((v_idle ->> k)::int, 0)),
      'base_cost', to_char(app_private.round_half_even((v ->> 'cost')::numeric, 2), 'FM9999999999999999999990.00'),
      'effective_cost', to_char(app_private.round_half_even((v ->> 'cost')::numeric * (1.0 - v_eng_disc::numeric / 10000.0), 2), 'FM9999999999999999999990.00'),
      'hourly_rev', to_char(app_private.round_half_even((v ->> 'hourly_rev')::numeric, 2), 'FM9999999999999999999990.00'),
      'hourly_opex', to_char(app_private.round_half_even((v ->> 'hourly_opex')::numeric, 2), 'FM9999999999999999999990.00'),
      'teu', (v ->> 'teu')::int
    ) AS s_obj
    FROM jsonb_each(COALESCE(v_cfg -> 'ships', '{}'::jsonb)) AS e(k, v)
  ) t;

  -- Build routes list with live demand multipliers & assigned fleet revenue
  SELECT COALESCE(jsonb_agg(rt_obj ORDER BY (rt_obj ->> 'order')::int), '[]'::jsonb) INTO v_routes
  FROM (
    SELECT
      k,
      (v ->> 'order')::int AS ord,
      (v ->> 'region') AS reg,
      COALESCE((v ->> 'base_mult')::numeric, 1.0) AS base_m,
      app_private.compute_maritime_route_demand_mult(p_company_id, k, v_now) AS dem_m
    FROM jsonb_each(COALESCE(v_cfg -> 'routes', '{}'::jsonb)) AS e(k, v)
  ) r
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(
      GREATEST(0, COALESCE((v_ms.route_assignments -> r.k ->> sk)::int, 0))
      * COALESCE((v_cfg -> 'ships' -> sk ->> 'hourly_rev')::numeric, 0.0)
    ), 0.0) AS raw_ship_rev
    FROM jsonb_object_keys(COALESCE(v_cfg -> 'ships', '{}'::jsonb)) AS sk
  ) s
  CROSS JOIN LATERAL (
    SELECT jsonb_build_object(
      'id', r.k,
      'region_id', r.reg,
      'order', r.ord,
      'unlocked', (r.reg = ANY(v_ms.unlocked_regions)),
      'base_mult', to_char(r.base_m, 'FM990.00'),
      'demand_mult', to_char(r.dem_m, 'FM990.00'),
      'is_hot', (r.dem_m >= 2.0),
      'assigned', COALESCE(v_ms.route_assignments -> r.k, '{}'::jsonb),
      'hourly_rev', to_char(
        app_private.round_half_even(s.raw_ship_rev * r.base_m * r.dem_m * (v_cond_bps::numeric / 10000.0), 2),
        'FM9999999999999999999990.00'
      )
    ) AS rt_obj
  ) built;

  -- Active sailing convoy (if any)
  SELECT jsonb_build_object(
    'id', cv.id,
    'route_id', cv.route_id,
    'status', cv.status,
    'launched_by', cv.launched_by,
    'launched_by_handle', pl.handle,
    'joined_by', cv.joined_by,
    'joined_by_handle', pj.handle,
    'dispatch_cost', to_char(cv.dispatch_cost, 'FM9999999999999999999990.00'),
    'base_reward', to_char(cv.base_reward, 'FM9999999999999999999990.00'),
    'synergy_mult', to_char(cv.synergy_mult, 'FM990.00'),
    'estimated_payout', to_char(app_private.round_half_even(cv.base_reward * cv.synergy_mult, 2), 'FM9999999999999999999990.00'),
    'launched_at', to_char(cv.launched_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'completes_at', to_char(cv.completes_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'is_ready', (v_now >= cv.completes_at),
    'can_join', (cv.joined_by IS NULL AND cv.launched_by <> v_uid)
  ) INTO v_active_convoy
  FROM public.company_maritime_convoys cv
  JOIN public.profiles pl ON pl.id = cv.launched_by
  LEFT JOIN public.profiles pj ON pj.id = cv.joined_by
  WHERE cv.company_id = p_company_id AND cv.status = 'sailing'
  ORDER BY cv.launched_at DESC
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', cv.id,
    'route_id', cv.route_id,
    'status', cv.status,
    'launched_by_handle', pl.handle,
    'joined_by_handle', pj.handle,
    'synergy_mult', to_char(cv.synergy_mult, 'FM990.00'),
    'payout', to_char(app_private.round_half_even(cv.base_reward * cv.synergy_mult, 2), 'FM9999999999999999999990.00')
  ) ORDER BY cv.claimed_at DESC), '[]'::jsonb) INTO v_recent_convoys
  FROM (
    SELECT * FROM public.company_maritime_convoys
    WHERE company_id = p_company_id AND status = 'claimed'
    ORDER BY claimed_at DESC LIMIT 5
  ) cv
  JOIN public.profiles pl ON pl.id = cv.launched_by
  LEFT JOIN public.profiles pj ON pj.id = cv.joined_by;

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'server_now', to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'governance_mode', v_comp.governance_mode,
    'my_specialty', COALESCE(v_my_spec, 'navigator'),
    'member_specialties', v_specs,
    'operating_balance', to_char(v_op_bal, 'FM9999999999999999999990.00'),
    'hourly_revenue', to_char(COALESCE(v_econ.custom_hourly_revenue, 0.00), 'FM9999999999999999999990.00'),
    'hourly_opex', to_char(COALESCE(v_econ.custom_hourly_opex, 0.00), 'FM9999999999999999999990.00'),
    'hourly_net', to_char(COALESCE(v_econ.custom_hourly_revenue, 0.00) - COALESCE(v_econ.custom_hourly_opex, 0.00), 'FM9999999999999999999990.00'),
    'unlocked_regions', to_jsonb(v_ms.unlocked_regions),
    'fleet_counts', v_ms.fleet_counts,
    'idle_counts', v_idle,
    'condition_bps', v_cond_bps,
    'maintenance_cost', to_char(v_maint_cost, 'FM9999999999999999999990.00'),
    'next_surge_in_sec', v_next_surge_in_sec,
    'total_convoys_completed', v_ms.total_convoys_completed,
    'regions', v_regions,
    'ships', v_ships,
    'routes', v_routes,
    'active_convoy', v_active_convoy,
    'recent_convoys', v_recent_convoys
  );
END;
$$;

-- 11. Maritime action RPCs
CREATE OR REPLACE FUNCTION public.rpc_maritime_unlock_region(
  p_company_id UUID,
  p_region_id TEXT,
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
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_ms public.company_maritime_state%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_reg_cfg JSONB;
  v_my_spec TEXT := 'navigator';
  v_disc INTEGER := 0;
  v_cost NUMERIC(24,2);
  v_tx_id UUID;
  v_new_xp INTEGER;
  v_new_lvl INTEGER;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash('maritime_unlock_region', v_uid, ARRAY[p_company_id::text, COALESCE(p_region_id, '')]);
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'maritime_unlock_region', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.sector_id <> 'maritime_fleet' THEN RAISE EXCEPTION 'invalid_sector'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);

  INSERT INTO public.company_maritime_state (company_id) VALUES (p_company_id) ON CONFLICT (company_id) DO NOTHING;
  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id FOR UPDATE;

  v_reg_cfg := v_cfg -> 'regions' -> p_region_id;
  IF v_reg_cfg IS NULL THEN RAISE EXCEPTION 'region_locked'; END IF;
  IF p_region_id = ANY(v_ms.unlocked_regions) THEN RAISE EXCEPTION 'region_already_unlocked'; END IF;
  IF array_length(v_ms.unlocked_regions, 1) < COALESCE((v_reg_cfg ->> 'min_regions')::int, 1) THEN
    RAISE EXCEPTION 'region_locked';
  END IF;

  SELECT cm.specialty INTO v_my_spec FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.user_id = v_uid AND cm.status = 'active';
  v_disc := CASE WHEN v_my_spec = 'navigator' THEN COALESCE((v_cfg ->> 'specialty_discount_bps')::int, 1500) ELSE 0 END;
  v_cost := app_private.round_half_even((v_reg_cfg ->> 'unlock_cost')::numeric * (1.0 - v_disc::numeric / 10000.0), 2);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'maritime_region_unlock', v_uid, p_company_id, p_operation_id, 6,
    v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_cost
  );

  UPDATE public.company_maritime_state
  SET unlocked_regions = array_append(unlocked_regions, p_region_id),
      updated_at = v_now
  WHERE company_id = p_company_id;

  v_new_xp := v_econ.company_xp + 120;
  v_new_lvl := app_private.recalculate_company_level(v_new_xp);
  UPDATE public.company_economy_state
  SET company_xp = v_new_xp, company_level = v_new_lvl
  WHERE company_id = p_company_id;

  PERFORM app_private.sync_maritime_company_rates(p_company_id, v_now);
  PERFORM app_private.log_company_activity(p_company_id, v_uid, 'maritime_region_unlocked', jsonb_build_object('region_id', p_region_id, 'cost', v_cost::text));

  v_result := jsonb_build_object('ok', true, 'region_id', p_region_id, 'cost', to_char(v_cost, 'FM9999999999999999999990.00'), 'tx_id', v_tx_id);
  PERFORM app_private.record_operation_receipt(v_uid, p_operation_id, 'maritime_unlock_region', v_canonical_sha, 'completed', v_result, v_tx_id);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_maritime_buy_ship(
  p_company_id UUID,
  p_ship_class TEXT,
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
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_ms public.company_maritime_state%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_ship_cfg JSONB;
  v_my_spec TEXT := 'navigator';
  v_disc INTEGER := 0;
  v_cost NUMERIC(24,2);
  v_tx_id UUID;
  v_best_route TEXT := 'med_gibraltar';
  v_best_score NUMERIC := -1;
  v_r_key TEXT;
  v_r_val JSONB;
  v_r_score NUMERIC;
  v_cur_owned INTEGER;
  v_cur_on_route INTEGER;
  v_route_map JSONB;
  v_new_xp INTEGER;
  v_new_lvl INTEGER;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash('maritime_buy_ship', v_uid, ARRAY[p_company_id::text, COALESCE(p_ship_class, '')]);
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'maritime_buy_ship', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.sector_id <> 'maritime_fleet' THEN RAISE EXCEPTION 'invalid_sector'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);

  INSERT INTO public.company_maritime_state (company_id) VALUES (p_company_id) ON CONFLICT (company_id) DO NOTHING;
  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id FOR UPDATE;

  v_ship_cfg := v_cfg -> 'ships' -> p_ship_class;
  IF v_ship_cfg IS NULL THEN RAISE EXCEPTION 'ship_locked'; END IF;
  IF array_length(v_ms.unlocked_regions, 1) < COALESCE((v_ship_cfg ->> 'min_regions')::int, 1) THEN
    RAISE EXCEPTION 'ship_locked';
  END IF;

  SELECT cm.specialty INTO v_my_spec FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.user_id = v_uid AND cm.status = 'active';
  v_disc := CASE WHEN v_my_spec = 'fleet_engineer' THEN COALESCE((v_cfg ->> 'specialty_discount_bps')::int, 1500) ELSE 0 END;
  v_cost := app_private.round_half_even((v_ship_cfg ->> 'cost')::numeric * (1.0 - v_disc::numeric / 10000.0), 2);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'maritime_ship_purchase', v_uid, p_company_id, p_operation_id, 6,
    v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_cost
  );

  -- Auto-assign the newly bought ship to the highest-multiplier unlocked route
  FOR v_r_key, v_r_val IN SELECT * FROM jsonb_each(COALESCE(v_cfg -> 'routes', '{}'::jsonb)) LOOP
    IF (v_r_val ->> 'region') = ANY(v_ms.unlocked_regions) THEN
      v_r_score := COALESCE((v_r_val ->> 'base_mult')::numeric, 1.0)
        * app_private.compute_maritime_route_demand_mult(p_company_id, v_r_key, v_now);
      IF v_r_score > v_best_score THEN
        v_best_score := v_r_score;
        v_best_route := v_r_key;
      END IF;
    END IF;
  END LOOP;

  v_cur_owned := GREATEST(0, COALESCE((v_ms.fleet_counts ->> p_ship_class)::int, 0)) + 1;
  v_route_map := COALESCE(v_ms.route_assignments -> v_best_route, '{}'::jsonb);
  v_cur_on_route := GREATEST(0, COALESCE((v_route_map ->> p_ship_class)::int, 0)) + 1;

  UPDATE public.company_maritime_state
  SET fleet_counts = jsonb_set(fleet_counts, ARRAY[p_ship_class], to_jsonb(v_cur_owned)),
      route_assignments = jsonb_set(route_assignments, ARRAY[v_best_route], jsonb_set(v_route_map, ARRAY[p_ship_class], to_jsonb(v_cur_on_route))),
      updated_at = v_now
  WHERE company_id = p_company_id;

  v_new_xp := v_econ.company_xp + COALESCE((v_ship_cfg ->> 'xp')::int, 30);
  v_new_lvl := app_private.recalculate_company_level(v_new_xp);
  UPDATE public.company_economy_state SET company_xp = v_new_xp, company_level = v_new_lvl WHERE company_id = p_company_id;

  PERFORM app_private.sync_maritime_company_rates(p_company_id, v_now);
  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'maritime_ship_bought',
    jsonb_build_object('ship_class', p_ship_class, 'route_id', v_best_route, 'cost', v_cost::text)
  );

  v_result := jsonb_build_object(
    'ok', true, 'ship_class', p_ship_class, 'route_id', v_best_route,
    'cost', to_char(v_cost, 'FM9999999999999999999990.00'), 'tx_id', v_tx_id
  );
  PERFORM app_private.record_operation_receipt(v_uid, p_operation_id, 'maritime_buy_ship', v_canonical_sha, 'completed', v_result, v_tx_id);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_maritime_assign_ship(
  p_company_id UUID,
  p_route_id TEXT,
  p_ship_class TEXT,
  p_delta INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_comp public.companies%ROWTYPE;
  v_ms public.company_maritime_state%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_route_cfg JSONB;
  v_owned INTEGER;
  v_total_assigned INTEGER := 0;
  v_route_assigned INTEGER;
  v_r_key TEXT;
  v_route_map JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_delta NOT IN (-1, 1) THEN RAISE EXCEPTION 'invalid_amount'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.sector_id <> 'maritime_fleet' THEN RAISE EXCEPTION 'invalid_sector'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);

  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id FOR UPDATE;
  v_route_cfg := v_cfg -> 'routes' -> p_route_id;
  IF v_route_cfg IS NULL OR NOT ((v_route_cfg ->> 'region') = ANY(v_ms.unlocked_regions)) THEN
    RAISE EXCEPTION 'region_locked';
  END IF;
  IF NOT (v_cfg -> 'ships' ? p_ship_class) THEN
    RAISE EXCEPTION 'ship_locked';
  END IF;

  v_owned := GREATEST(0, COALESCE((v_ms.fleet_counts ->> p_ship_class)::int, 0));
  FOR v_r_key IN SELECT jsonb_object_keys(COALESCE(v_ms.route_assignments, '{}'::jsonb)) LOOP
    v_total_assigned := v_total_assigned + GREATEST(0, COALESCE((v_ms.route_assignments -> v_r_key ->> p_ship_class)::int, 0));
  END LOOP;

  v_route_map := COALESCE(v_ms.route_assignments -> p_route_id, '{}'::jsonb);
  v_route_assigned := GREATEST(0, COALESCE((v_route_map ->> p_ship_class)::int, 0));

  IF p_delta = 1 AND (v_owned - v_total_assigned) <= 0 THEN
    RAISE EXCEPTION 'no_idle_ship';
  END IF;
  IF p_delta = -1 AND v_route_assigned <= 0 THEN
    RAISE EXCEPTION 'no_assigned_ship';
  END IF;

  UPDATE public.company_maritime_state
  SET route_assignments = jsonb_set(route_assignments, ARRAY[p_route_id], jsonb_set(v_route_map, ARRAY[p_ship_class], to_jsonb(v_route_assigned + p_delta))),
      updated_at = v_now
  WHERE company_id = p_company_id;

  PERFORM app_private.sync_maritime_company_rates(p_company_id, v_now);
  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'maritime_route_assigned',
    jsonb_build_object('route_id', p_route_id, 'ship_class', p_ship_class, 'delta', p_delta)
  );

  RETURN jsonb_build_object('ok', true, 'route_id', p_route_id, 'ship_class', p_ship_class, 'assigned', v_route_assigned + p_delta);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_maritime_maintain_fleet(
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
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_ms public.company_maritime_state%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_my_spec TEXT := 'navigator';
  v_disc INTEGER := 0;
  v_cost NUMERIC(24,2);
  v_tx_id UUID;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash('maritime_maintain_fleet', v_uid, ARRAY[p_company_id::text]);
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'maritime_maintain_fleet', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.sector_id <> 'maritime_fleet' THEN RAISE EXCEPTION 'invalid_sector'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);
  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id FOR UPDATE;

  IF app_private.compute_maritime_condition_bps(v_ms, v_now) >= 10000 THEN
    RAISE EXCEPTION 'fleet_already_maintained';
  END IF;

  SELECT cm.specialty INTO v_my_spec FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.user_id = v_uid AND cm.status = 'active';
  v_disc := CASE WHEN v_my_spec = 'fleet_engineer' THEN COALESCE((v_cfg ->> 'specialty_discount_bps')::int, 1500) ELSE 0 END;
  v_cost := app_private.compute_maritime_maintenance_cost(v_ms, v_cfg, v_now, v_disc);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'maritime_fleet_maintenance', v_uid, p_company_id, p_operation_id, 6,
    v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_cost
  );

  UPDATE public.company_maritime_state
  SET fleet_condition_bps = 10000, last_maintained_at = v_now, updated_at = v_now
  WHERE company_id = p_company_id;

  PERFORM app_private.sync_maritime_company_rates(p_company_id, v_now);
  PERFORM app_private.log_company_activity(p_company_id, v_uid, 'maritime_fleet_maintained', jsonb_build_object('cost', v_cost::text));

  v_result := jsonb_build_object('ok', true, 'cost', to_char(v_cost, 'FM9999999999999999999990.00'), 'tx_id', v_tx_id);
  PERFORM app_private.record_operation_receipt(v_uid, p_operation_id, 'maritime_maintain_fleet', v_canonical_sha, 'completed', v_result, v_tx_id);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_maritime_launch_convoy(
  p_company_id UUID,
  p_route_id TEXT,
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
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_ms public.company_maritime_state%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_route_cfg JSONB;
  v_dem NUMERIC;
  v_raw_rev NUMERIC := 0.0;
  v_ship_key TEXT;
  v_route_cnt INTEGER := 0;
  v_route_hr_rev NUMERIC;
  v_base_reward NUMERIC(24,2);
  v_dispatch_cost NUMERIC(24,2);
  v_dur_sec INTEGER;
  v_convoy_id UUID;
  v_tx_id UUID;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash('maritime_launch_convoy', v_uid, ARRAY[p_company_id::text, COALESCE(p_route_id, '')]);
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'maritime_launch_convoy', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.sector_id <> 'maritime_fleet' THEN RAISE EXCEPTION 'invalid_sector'; END IF;
  IF v_comp.status NOT IN ('active', 'expanding') THEN RAISE EXCEPTION 'company_not_active'; END IF;

  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  PERFORM app_private.settle_company_locked(p_company_id, v_now, 72);
  SELECT * INTO v_ms FROM public.company_maritime_state WHERE company_id = p_company_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.company_maritime_convoys WHERE company_id = p_company_id AND status = 'sailing') THEN
    RAISE EXCEPTION 'convoy_already_active';
  END IF;

  v_route_cfg := v_cfg -> 'routes' -> p_route_id;
  IF v_route_cfg IS NULL OR NOT ((v_route_cfg ->> 'region') = ANY(v_ms.unlocked_regions)) THEN
    RAISE EXCEPTION 'region_locked';
  END IF;

  FOR v_ship_key IN SELECT jsonb_object_keys(COALESCE(v_ms.route_assignments -> p_route_id, '{}'::jsonb)) LOOP
    v_route_cnt := v_route_cnt + GREATEST(0, COALESCE((v_ms.route_assignments -> p_route_id ->> v_ship_key)::int, 0));
    v_raw_rev := v_raw_rev + GREATEST(0, COALESCE((v_ms.route_assignments -> p_route_id ->> v_ship_key)::int, 0))
      * COALESCE((v_cfg -> 'ships' -> v_ship_key ->> 'hourly_rev')::numeric, 0.0);
  END LOOP;
  IF v_route_cnt <= 0 THEN RAISE EXCEPTION 'route_has_no_ships'; END IF;

  v_dem := app_private.compute_maritime_route_demand_mult(p_company_id, p_route_id, v_now);
  v_route_hr_rev := v_raw_rev * COALESCE((v_route_cfg ->> 'base_mult')::numeric, 1.0) * v_dem;
  v_base_reward := GREATEST(180.00, app_private.round_half_even(v_route_hr_rev * 4.5, 2));
  v_dispatch_cost := GREATEST(40.00, app_private.round_half_even(v_base_reward * 0.25, 2));
  v_dur_sec := COALESCE((v_cfg ->> 'convoy_duration_seconds')::int, 900);

  v_tx_id := app_private.post_balanced_ledger_tx(
    'maritime_convoy_dispatch', v_uid, p_company_id, p_operation_id, 6,
    v_econ.operating_account_id, '00000000-0000-4000-a000-000000000003', v_dispatch_cost
  );

  INSERT INTO public.company_maritime_convoys (
    company_id, route_id, launched_by, status, dispatch_cost, base_reward,
    synergy_mult, demand_mult_snapshot, launched_at, completes_at
  ) VALUES (
    p_company_id, p_route_id, v_uid, 'sailing', v_dispatch_cost, v_base_reward,
    1.000, v_dem, v_now, v_now + make_interval(secs => v_dur_sec)
  ) RETURNING id INTO v_convoy_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'maritime_convoy_launched',
    jsonb_build_object('route_id', p_route_id, 'base_reward', v_base_reward::text)
  );

  v_result := jsonb_build_object(
    'ok', true, 'convoy_id', v_convoy_id, 'route_id', p_route_id,
    'dispatch_cost', to_char(v_dispatch_cost, 'FM9999999999999999999990.00'),
    'base_reward', to_char(v_base_reward, 'FM9999999999999999999990.00'),
    'completes_at', to_char((v_now + make_interval(secs => v_dur_sec)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
  PERFORM app_private.record_operation_receipt(v_uid, p_operation_id, 'maritime_launch_convoy', v_canonical_sha, 'completed', v_result, v_tx_id);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_maritime_join_convoy(
  p_company_id UUID,
  p_convoy_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cv public.company_maritime_convoys%ROWTYPE;
  v_cfg JSONB := app_private.get_maritime_config();
  v_my_spec TEXT := 'navigator';
  v_mult NUMERIC(6,3);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_cv FROM public.company_maritime_convoys
  WHERE id = p_convoy_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND OR v_cv.status <> 'sailing' THEN RAISE EXCEPTION 'convoy_not_found'; END IF;
  IF v_cv.launched_by = v_uid THEN RAISE EXCEPTION 'convoy_cannot_self_join'; END IF;
  IF v_cv.joined_by IS NOT NULL THEN RAISE EXCEPTION 'convoy_already_joined'; END IF;

  SELECT cm.specialty INTO v_my_spec FROM public.company_members cm
  WHERE cm.company_id = p_company_id AND cm.user_id = v_uid AND cm.status = 'active';

  v_mult := CASE
    WHEN v_my_spec IN ('trade_broker', 'navigator') THEN COALESCE((v_cfg ->> 'convoy_specialist_synergy_mult')::numeric, 1.85)
    ELSE COALESCE((v_cfg ->> 'convoy_join_synergy_mult')::numeric, 1.65)
  END;

  UPDATE public.company_maritime_convoys
  SET joined_by = v_uid, synergy_mult = v_mult
  WHERE id = v_cv.id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'maritime_convoy_joined',
    jsonb_build_object('route_id', v_cv.route_id, 'synergy_mult', v_mult::text)
  );

  RETURN jsonb_build_object(
    'ok', true, 'convoy_id', v_cv.id, 'synergy_mult', to_char(v_mult, 'FM990.00'),
    'estimated_payout', to_char(app_private.round_half_even(v_cv.base_reward * v_mult, 2), 'FM9999999999999999999990.00')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_maritime_claim_convoy(
  p_company_id UUID,
  p_convoy_id UUID,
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
  v_comp public.companies%ROWTYPE;
  v_econ public.company_economy_state%ROWTYPE;
  v_cv public.company_maritime_convoys%ROWTYPE;
  v_payout NUMERIC(24,2);
  v_xp_gain INTEGER;
  v_new_xp INTEGER;
  v_new_lvl INTEGER;
  v_tx_id UUID;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash('maritime_claim_convoy', v_uid, ARRAY[p_company_id::text, p_convoy_id::text]);
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'maritime_claim_convoy', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  SELECT * INTO v_econ FROM public.company_economy_state WHERE company_id = p_company_id FOR UPDATE;
  SELECT * INTO v_cv FROM public.company_maritime_convoys
  WHERE id = p_convoy_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND OR v_cv.status <> 'sailing' THEN RAISE EXCEPTION 'convoy_not_found'; END IF;
  IF v_now < v_cv.completes_at THEN RAISE EXCEPTION 'convoy_not_ready'; END IF;

  v_payout := app_private.round_half_even(v_cv.base_reward * v_cv.synergy_mult, 2);
  v_xp_gain := CASE WHEN v_cv.joined_by IS NOT NULL THEN 140 ELSE 80 END;

  v_tx_id := app_private.post_balanced_ledger_tx(
    'maritime_convoy_reward', v_uid, p_company_id, p_operation_id, 6,
    '00000000-0000-4000-a000-000000000002', v_econ.operating_account_id, v_payout
  );

  UPDATE public.company_maritime_convoys
  SET status = 'claimed', claimed_at = v_now, claimed_by = v_uid, reward_tx_id = v_tx_id
  WHERE id = v_cv.id;

  UPDATE public.company_maritime_state
  SET total_convoys_completed = total_convoys_completed + 1, updated_at = v_now
  WHERE company_id = p_company_id;

  v_new_xp := v_econ.company_xp + v_xp_gain;
  v_new_lvl := app_private.recalculate_company_level(v_new_xp);
  UPDATE public.company_economy_state
  SET company_xp = v_new_xp,
      company_level = v_new_lvl,
      cumulative_operating_profit = cumulative_operating_profit + v_payout,
      reputation_score = LEAST(150, reputation_score + CASE WHEN v_cv.joined_by IS NOT NULL THEN 4 ELSE 2 END),
      state_version = state_version + 1
  WHERE company_id = p_company_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'maritime_convoy_claimed',
    jsonb_build_object('route_id', v_cv.route_id, 'payout', v_payout::text, 'coop_joined', (v_cv.joined_by IS NOT NULL))
  );

  v_result := jsonb_build_object(
    'ok', true, 'convoy_id', v_cv.id,
    'payout', to_char(v_payout, 'FM9999999999999999999990.00'),
    'synergy_mult', to_char(v_cv.synergy_mult, 'FM990.00'),
    'coop_joined', (v_cv.joined_by IS NOT NULL),
    'company_xp', v_new_xp, 'company_level', v_new_lvl,
    'tx_id', v_tx_id
  );
  PERFORM app_private.record_operation_receipt(v_uid, p_operation_id, 'maritime_claim_convoy', v_canonical_sha, 'completed', v_result, v_tx_id);
  RETURN v_result;
END;
$$;

-- 12. Minimal explicit grants
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_create_company(text, text, text, integer, text, text, uuid, text)',
    'public.rpc_vote_proposal(uuid, boolean)',
    'public.rpc_get_company_capital_bridge_status(uuid)',
    'public.rpc_set_my_specialty(uuid, text)',
    'public.rpc_get_maritime_overview(uuid)',
    'public.rpc_maritime_unlock_region(uuid, text, uuid)',
    'public.rpc_maritime_buy_ship(uuid, text, uuid)',
    'public.rpc_maritime_assign_ship(uuid, text, text, integer)',
    'public.rpc_maritime_maintain_fleet(uuid, uuid)',
    'public.rpc_maritime_launch_convoy(uuid, text, uuid)',
    'public.rpc_maritime_join_convoy(uuid, uuid)',
    'public.rpc_maritime_claim_convoy(uuid, uuid, uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
