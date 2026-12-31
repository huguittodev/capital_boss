-- Phase 2.3.4 (Pre-Deploy Security Check): Fail-closed default when staging_access_config row is missing or NULL.
--
-- Security invariant:
--   - If `app_private.staging_access_config` row `id = 1` is missing or `enforce_allowlist` is NULL,
--     `app_private.is_staging_access_allowed` defaults to `enforce_allowlist = TRUE` (fail-closed).
--   - Local development keeps its explicit `(1, FALSE)` row from migration `001200`, so all local test
--     suites continue passing while Cloud Staging enforces `TRUE` from before migration 1 runs.

CREATE OR REPLACE FUNCTION app_private.is_staging_access_allowed(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enforce BOOLEAN := TRUE;
  v_email TEXT;
  v_app_meta JSONB;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT c.enforce_allowlist
    INTO v_enforce
  FROM app_private.staging_access_config c
  WHERE c.id = 1;

  IF NOT FOUND THEN
    v_enforce := TRUE;
  END IF;

  IF NOT COALESCE(v_enforce, TRUE) THEN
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

NOTIFY pgrst, 'reload schema';
