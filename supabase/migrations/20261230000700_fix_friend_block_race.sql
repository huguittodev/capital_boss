-- Phase 2.2 Migration 7: Serialize friend_pair mutations between accept & block (caught by C21 real PG17 race!)
-- Guarantees rpc_respond_friend_request and rpc_block_player acquire the exact same friend_pair advisory lock.

CREATE OR REPLACE FUNCTION public.rpc_respond_friend_request(
  p_request_id UUID,
  p_accept BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.friend_requests%ROWTYPE;
  v_low UUID;
  v_high UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_req FROM public.friend_requests WHERE id = p_request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_req.recipient_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;

  v_low := LEAST(v_req.sender_id, v_req.recipient_id);
  v_high := GREATEST(v_req.sender_id, v_req.recipient_id);
  -- Global lock order: friend_pair advisory -> friend_requests row -> friendships
  PERFORM pg_advisory_xact_lock(hashtextextended('friend_pair:' || v_low::text || ':' || v_high::text, 0));

  SELECT * INTO v_req FROM public.friend_requests WHERE id = p_request_id FOR UPDATE;
  IF v_req.status <> 'pending' THEN RAISE EXCEPTION 'request_not_pending'; END IF;

  IF p_accept THEN
    IF NOT app_private.is_active_account(v_req.sender_id) THEN RAISE EXCEPTION 'target_not_found'; END IF;
    IF app_private.are_blocked(v_uid, v_req.sender_id) THEN RAISE EXCEPTION 'blocked_user'; END IF;

    UPDATE public.friend_requests SET status = 'accepted', responded_at = now() WHERE id = v_req.id;
    INSERT INTO public.friendships (user_low, user_high)
    VALUES (v_low, v_high)
    ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'request_id', v_req.id);
  ELSE
    UPDATE public.friend_requests SET status = 'declined', responded_at = now() WHERE id = v_req.id;
    RETURN jsonb_build_object('ok', true, 'status', 'declined', 'request_id', v_req.id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_block_player(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_low UUID;
  v_high UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN RAISE EXCEPTION 'invalid_target'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN RAISE EXCEPTION 'target_not_found'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'block_player', 30, 300);

  v_low := LEAST(v_uid, p_target_user_id);
  v_high := GREATEST(v_uid, p_target_user_id);
  -- Same friend_pair advisory lock prevents concurrent accept from committing a friendship after block!
  PERFORM pg_advisory_xact_lock(hashtextextended('friend_pair:' || v_low::text || ':' || v_high::text, 0));

  INSERT INTO public.player_blocks (blocker_id, blocked_id)
  VALUES (v_uid, p_target_user_id)
  ON CONFLICT DO NOTHING;

  DELETE FROM public.friendships WHERE user_low = v_low AND user_high = v_high;

  UPDATE public.friend_requests
  SET status = 'cancelled', responded_at = now()
  WHERE pair_low = v_low AND pair_high = v_high AND status = 'pending';

  UPDATE public.company_invitations
  SET status = 'cancelled', responded_at = now()
  WHERE status = 'pending'
    AND (
      (inviter_id = v_uid AND invitee_id = p_target_user_id)
      OR (inviter_id = p_target_user_id AND invitee_id = v_uid)
    );

  UPDATE public.matchmaking_requests mr
  SET status = 'searching',
      proposed_company_id = NULL,
      proposed_member_count = NULL,
      proposed_ownership_bps = NULL,
      compatibility_score = NULL,
      updated_at = now()
  WHERE mr.status = 'proposal_available'
    AND mr.user_id IN (v_uid, p_target_user_id)
    AND EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = mr.proposed_company_id
        AND cm.status = 'active'
        AND cm.user_id IN (v_uid, p_target_user_id)
    );

  RETURN jsonb_build_object('ok', true, 'blocked_id', p_target_user_id);
END;
$$;
