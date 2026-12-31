-- Phase 2.3.4: Close staging allowlist boundary gaps for revoked active company members
-- and matchmaking cancellation.
--
-- Security invariants:
--   - `app_private.is_active_company_member` now enforces `app_private.is_active_account(p_user_id)`,
--     which checks both `app_private.is_staging_access_allowed(p_user_id)` and active/unrestricted profile status.
--   - `public.rpc_cancel_matchmaking` now checks `app_private.is_active_account(v_uid)` before mutating rows.
--   - Preserves explicit `REVOKE`/`GRANT` boundaries and `SET search_path = ''`.

CREATE OR REPLACE FUNCTION app_private.is_active_company_member(p_company_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT app_private.is_active_account(p_user_id)
    AND EXISTS (
      SELECT 1
      FROM public.company_members cm
      JOIN public.profiles p ON p.id = cm.user_id
      WHERE cm.company_id = p_company_id
        AND cm.user_id = p_user_id
        AND cm.status = 'active'
        AND p.lifecycle_status = 'active'
    );
$$;

REVOKE ALL ON FUNCTION app_private.is_active_company_member(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.is_active_company_member(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_cancel_matchmaking(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.matchmaking_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN
    RAISE EXCEPTION 'staging_access_denied';
  END IF;

  SELECT * INTO v_req FROM public.matchmaking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'match_not_found'; END IF;
  IF v_req.user_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_req.status NOT IN ('searching', 'proposal_available') THEN
    RAISE EXCEPTION 'match_not_active';
  END IF;

  UPDATE public.matchmaking_requests SET status = 'cancelled', updated_at = now() WHERE id = v_req.id;
  RETURN jsonb_build_object('ok', true, 'request_id', v_req.id, 'status', 'cancelled');
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_cancel_matchmaking(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_matchmaking(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
