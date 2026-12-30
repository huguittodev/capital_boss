-- Phase 2.1.2 Migration 2: Explicit Grants, RLS Policies, Profile Provisioning & Account Lifecycle
-- Incorporates 2026 Supabase security requirements:
--   * No automatic Data API table exposure -> explicit minimal GRANTs only
--   * ENABLE ROW LEVEL SECURITY on every exposed table
--   * TO authenticated + (select auth.uid()) — ZERO auth.role(), ZERO user_metadata
--   * SECURITY DEFINER revoked from PUBLIC with SET search_path = ''

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Private auth helpers (non-exposed schema; minimal EXECUTE granted to authenticated for RLS)
CREATE OR REPLACE FUNCTION app_private.is_active_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.lifecycle_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION app_private.is_active_company_member(p_company_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    WHERE cm.company_id = p_company_id
      AND cm.user_id = p_user_id
      AND cm.status = 'active'
      AND p.lifecycle_status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION app_private.is_active_account(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.is_active_company_member(UUID, UUID) FROM PUBLIC;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_active_account(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_active_company_member(UUID, UUID) TO authenticated;

-- Explicit minimal table privileges (ZERO direct INSERT/UPDATE/DELETE on financial tables!)
GRANT SELECT (id, handle, display_name, avatar_id, preferred_lang, lifecycle_status, moderation_status, created_at)
  ON public.profiles TO authenticated;
GRANT SELECT ON public.player_blocks TO authenticated;
GRANT INSERT (blocker_id, blocked_id) ON public.player_blocks TO authenticated;
GRANT DELETE ON public.player_blocks TO authenticated;
GRANT INSERT (reporter_id, target_kind, target_id, reason_code) ON public.content_reports TO authenticated;
GRANT SELECT ON public.financial_accounts TO authenticated;
GRANT SELECT ON public.financial_transactions TO authenticated;
GRANT SELECT ON public.financial_ledger_entries TO authenticated;
GRANT SELECT ON public.idempotency_records TO authenticated;
GRANT SELECT ON public.companies TO authenticated;
GRANT SELECT ON public.company_members TO authenticated;
GRANT SELECT ON public.company_economy_state TO authenticated;

-- Enable RLS on EVERY table in public
ALTER TABLE public.reserved_handles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_config_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_economy_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_funding_claims ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (
    (select auth.uid()) = id
    OR (
      lifecycle_status = 'active'
      AND moderation_status = 'clear'
      AND app_private.is_active_account((select auth.uid()))
    )
  );

CREATE POLICY blocks_select_own ON public.player_blocks FOR SELECT TO authenticated
  USING ((select auth.uid()) = blocker_id AND app_private.is_active_account((select auth.uid())));
CREATE POLICY blocks_insert_own ON public.player_blocks FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = blocker_id AND app_private.is_active_account((select auth.uid())));
CREATE POLICY blocks_delete_own ON public.player_blocks FOR DELETE TO authenticated
  USING ((select auth.uid()) = blocker_id AND app_private.is_active_account((select auth.uid())));

CREATE POLICY reports_insert_own ON public.content_reports FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = reporter_id AND app_private.is_active_account((select auth.uid())));

CREATE POLICY companies_select ON public.companies FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND (
      (visibility = 'public' AND status IN ('recruiting', 'active'))
      OR app_private.is_active_company_member(id, (select auth.uid()))
    )
  );

CREATE POLICY company_members_select ON public.company_members FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

CREATE POLICY company_economy_select ON public.company_economy_state FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

CREATE POLICY financial_accounts_select ON public.financial_accounts FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND (
      (account_kind = 'player_wallet' AND owner_user_id = (select auth.uid()))
      OR (company_id IS NOT NULL AND app_private.is_active_company_member(company_id, (select auth.uid())))
    )
  );

CREATE POLICY financial_tx_select ON public.financial_transactions FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND (
      actor_user_id = (select auth.uid())
      OR (company_id IS NOT NULL AND app_private.is_active_company_member(company_id, (select auth.uid())))
    )
  );

CREATE POLICY ledger_entries_select ON public.financial_ledger_entries FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND EXISTS (
      SELECT 1 FROM public.financial_accounts fa
      WHERE fa.id = account_id
        AND (
          (fa.account_kind = 'player_wallet' AND fa.owner_user_id = (select auth.uid()))
          OR (fa.company_id IS NOT NULL AND app_private.is_active_company_member(fa.company_id, (select auth.uid())))
        )
    )
  );

CREATE POLICY idempotency_select_own ON public.idempotency_records FOR SELECT TO authenticated
  USING ((select auth.uid()) = actor_id AND app_private.is_active_account((select auth.uid())));

-- Profile Provisioning RPC (idempotent, concurrent-safe, zero free money granted!)
CREATE OR REPLACE FUNCTION public.rpc_provision_profile(
  p_handle TEXT,
  p_display_name TEXT,
  p_preferred_lang TEXT DEFAULT 'en'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_handle TEXT := btrim(p_handle);
  v_norm TEXT := lower(btrim(p_handle));
  v_display TEXT := btrim(p_display_name);
  v_lang TEXT := CASE WHEN p_preferred_lang IN ('en', 'es') THEN p_preferred_lang ELSE 'en' END;
  v_existing public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  -- Serialize same-user concurrent provisioning
  PERFORM pg_advisory_xact_lock(hashtextextended('profile_prov:' || v_uid::text, 0));

  SELECT * INTO v_existing FROM public.profiles WHERE id = v_uid;
  IF FOUND THEN
    IF v_existing.lifecycle_status <> 'active' THEN
      RAISE EXCEPTION 'account_restricted';
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'created', false,
      'id', v_existing.id,
      'handle', v_existing.handle,
      'display_name', v_existing.display_name,
      'preferred_lang', v_existing.preferred_lang,
      'lifecycle_status', v_existing.lifecycle_status
    );
  END IF;

  IF char_length(v_norm) < 3 OR char_length(v_norm) > 20 OR v_norm !~ '^[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'invalid_handle';
  END IF;

  IF EXISTS (SELECT 1 FROM public.reserved_handles r WHERE r.normalized_handle = v_norm) THEN
    RAISE EXCEPTION 'reserved_handle';
  END IF;

  IF char_length(v_display) < 2 OR char_length(v_display) > 32
     OR v_display ~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]' THEN
    RAISE EXCEPTION 'invalid_display_name';
  END IF;

  INSERT INTO public.profiles (id, handle, normalized_handle, display_name, preferred_lang)
  VALUES (v_uid, v_handle, v_norm, v_display, v_lang)
  RETURNING * INTO v_existing;

  -- Create authoritative zero-balance wallet atomically (no starter cash minted!)
  INSERT INTO public.financial_accounts (owner_user_id, company_id, account_kind, balance)
  VALUES (v_uid, NULL, 'player_wallet', 0.00);

  RETURN jsonb_build_object(
    'ok', true,
    'created', true,
    'id', v_existing.id,
    'handle', v_existing.handle,
    'display_name', v_existing.display_name,
    'preferred_lang', v_existing.preferred_lang,
    'lifecycle_status', v_existing.lifecycle_status
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'handle_unavailable';
END;
$$;

-- Safe profile update RPC (never alters lifecycle_status, moderation_status, or handles)
CREATE OR REPLACE FUNCTION public.rpc_update_profile(
  p_display_name TEXT,
  p_avatar_id TEXT DEFAULT 'default_01',
  p_preferred_lang TEXT DEFAULT 'en'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_display TEXT := btrim(p_display_name);
  v_updated public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;
  IF NOT app_private.is_active_account(v_uid) THEN
    RAISE EXCEPTION 'account_restricted';
  END IF;
  IF char_length(v_display) < 2 OR char_length(v_display) > 32
     OR v_display ~ E'[\\x00-\\x1F\\x7F\\u200B-\\u200F\\u202A-\\u202E\\uFEFF]' THEN
    RAISE EXCEPTION 'invalid_display_name';
  END IF;

  UPDATE public.profiles
  SET display_name = v_display,
      avatar_id = p_avatar_id,
      preferred_lang = CASE WHEN p_preferred_lang IN ('en', 'es') THEN p_preferred_lang ELSE preferred_lang END,
      updated_at = now()
  WHERE id = v_uid
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_updated.id,
    'handle', v_updated.handle,
    'display_name', v_updated.display_name,
    'avatar_id', v_updated.avatar_id,
    'preferred_lang', v_updated.preferred_lang
  );
END;
$$;

-- Canonical string-serialized wallet read (prevents JS safe-integer precision loss!)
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;
  IF NOT app_private.is_active_account(v_uid) THEN
    RAISE EXCEPTION 'account_restricted';
  END IF;

  SELECT * INTO v_acc
  FROM public.financial_accounts
  WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found';
  END IF;

  RETURN jsonb_build_object(
    'account_id', v_acc.id,
    'balance', to_char(v_acc.balance, 'FM9999999999999999999990.00'),
    'updated_at', v_acc.updated_at
  );
END;
$$;

-- Safe account deletion request (preserves shared companies & financial ledger history!)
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found';
  END IF;

  IF v_prof.lifecycle_status IN ('deletion_requested', 'deleted') THEN
    RETURN jsonb_build_object('ok', true, 'already_requested', true, 'lifecycle_status', v_prof.lifecycle_status);
  END IF;

  -- Check if active member in any shared company (Phase 2.2 departure workflow handles graceful buyout)
  IF EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.user_id = v_uid AND cm.status = 'active'
  ) THEN
    -- Still immediately revoke account access & anonymize public identity while flagging membership departure needed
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
      'pending_company_departure', true
    );
  END IF;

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
    'pending_company_departure', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_provision_profile(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_update_profile(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_get_my_wallet() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_request_account_deletion() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_provision_profile(TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_profile(TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_my_wallet() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_account_deletion() TO authenticated;
