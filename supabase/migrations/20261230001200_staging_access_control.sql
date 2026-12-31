-- Phase 2.3.3: Server-enforced staging access allowlist (fail-closed when enabled).
--
-- Security design:
--   - Tables live strictly in unexposed `app_private` schema with ZERO grants to anon/authenticated/PUBLIC.
--   - Authorization checks ONLY `auth.users.email` (lowercase) or server-only `auth.users.raw_app_meta_data`.
--   - NEVER uses user-editable `raw_user_meta_data`.
--   - Local development defaults to `enforce_allowlist = FALSE` so existing local test suites run seamlessly.
--   - On Cloud Staging, operators enable `enforce_allowlist = TRUE` and insert authorized tester emails directly
--     from the Supabase Dashboard SQL Editor (no client-facing admin RPC is exposed).

CREATE TABLE IF NOT EXISTS app_private.staging_access_config (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  enforce_allowlist BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO app_private.staging_access_config (id, enforce_allowlist)
VALUES (1, FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS app_private.staging_allowed_identities (
  email TEXT PRIMARY KEY CHECK (email = lower(email) AND position('@' in email) > 1),
  role_label TEXT NOT NULL DEFAULT 'tester',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE app_private.staging_access_config FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE app_private.staging_allowed_identities FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.is_staging_access_allowed(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enforce BOOLEAN := FALSE;
  v_email TEXT;
  v_app_meta JSONB;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT COALESCE(c.enforce_allowlist, FALSE)
    INTO v_enforce
  FROM app_private.staging_access_config c
  WHERE c.id = 1;

  IF NOT COALESCE(v_enforce, FALSE) THEN
    RETURN TRUE;
  END IF;

  SELECT lower(u.email), u.raw_app_meta_data
    INTO v_email, v_app_meta
  FROM auth.users u
  WHERE u.id = p_user_id;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF COALESCE((v_app_meta ->> 'staging_authorized')::boolean, FALSE) THEN
    RETURN TRUE;
  END IF;

  IF v_email IS NOT NULL AND EXISTS (
    SELECT 1
    FROM app_private.staging_allowed_identities a
    WHERE a.email = v_email
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION app_private.is_staging_access_allowed(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.is_staging_access_allowed(UUID) TO authenticated;

-- Update is_active_account to enforce staging allowlist when enabled
CREATE OR REPLACE FUNCTION app_private.is_active_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT app_private.is_staging_access_allowed(p_user_id)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = p_user_id
        AND p.lifecycle_status = 'active'
        AND p.moderation_status <> 'restricted'
    );
$$;

REVOKE ALL ON FUNCTION app_private.is_active_account(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.is_active_account(UUID) TO authenticated;

-- Gate rpc_provision_profile with server-enforced staging access allowlist
-- (preserving exact advisory lock, NFKC normalization, display sanitizer, and return contract from 20261230000400)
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
  v_handle TEXT := btrim(normalize(COALESCE(p_handle, ''), NFKC));
  v_norm TEXT := lower(btrim(normalize(COALESCE(p_handle, ''), NFKC)));
  v_display TEXT := app_private.normalize_display_text(p_display_name);
  v_lang TEXT := CASE WHEN p_preferred_lang IN ('en', 'es') THEN p_preferred_lang ELSE 'en' END;
  v_existing public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  IF NOT app_private.is_staging_access_allowed(v_uid) THEN
    RAISE EXCEPTION 'staging_access_denied';
  END IF;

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
      'avatar_id', v_existing.avatar_id,
      'preferred_lang', v_existing.preferred_lang,
      'play_style', v_existing.play_style,
      'preferred_desk', v_existing.preferred_desk,
      'lifecycle_status', v_existing.lifecycle_status,
      'moderation_status', v_existing.moderation_status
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

  INSERT INTO public.financial_accounts (owner_user_id, company_id, account_kind, balance)
  VALUES (v_uid, NULL, 'player_wallet', 0.00);

  RETURN jsonb_build_object(
    'ok', true,
    'created', true,
    'id', v_existing.id,
    'handle', v_existing.handle,
    'display_name', v_existing.display_name,
    'avatar_id', v_existing.avatar_id,
    'preferred_lang', v_existing.preferred_lang,
    'play_style', v_existing.play_style,
    'preferred_desk', v_existing.preferred_desk,
    'lifecycle_status', v_existing.lifecycle_status,
    'moderation_status', v_existing.moderation_status
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'handle_unavailable';
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_provision_profile(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_provision_profile(TEXT, TEXT, TEXT) TO authenticated;

-- Gate profiles_select RLS policy with staging access check as defense in depth
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (
    app_private.is_staging_access_allowed((SELECT auth.uid()))
    AND (
      (SELECT auth.uid()) = id
      OR (
        lifecycle_status = 'active'
        AND moderation_status = 'clear'
        AND app_private.is_active_account((SELECT auth.uid()))
      )
    )
  );

NOTIFY pgrst, 'reload schema';
