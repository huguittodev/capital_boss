-- Phase 2.2 Migration 6: Authoritative Social, Company, Invitation, Matchmaking & Moderation RPCs
-- Strict rules:
--   * SECURITY DEFINER with SET search_path = '' and REVOKE ALL FROM PUBLIC
--   * Zero free-text chat, zero client-supplied financial amounts/balances, zero plaintext invite codes stored
--   * All membership joins reuse app_private.add_company_member_locked
--   * All mutating company/join RPCs use durable_operation_receipts + server canonical SHA-256

-- Internal Helpers
CREATE OR REPLACE FUNCTION app_private.are_blocked(p_a UUID, p_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.player_blocks pb
    WHERE (pb.blocker_id = p_a AND pb.blocked_id = p_b)
       OR (pb.blocker_id = p_b AND pb.blocked_id = p_a)
  );
$$;
REVOKE ALL ON FUNCTION app_private.are_blocked(UUID, UUID) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.is_company_manager(p_company_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.companies c
    JOIN public.company_members cm ON cm.company_id = c.id AND cm.user_id = p_user_id
    WHERE c.id = p_company_id
      AND cm.status = 'active'
      AND app_private.is_active_account(p_user_id)
      AND (c.created_by = p_user_id OR 'ceo' = ANY(cm.lead_desks))
  );
$$;
REVOKE ALL ON FUNCTION app_private.is_company_manager(UUID, UUID) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.validate_desks(p_desks TEXT[])
RETURNS TEXT[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_d TEXT;
  v_clean TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF p_desks IS NULL THEN
    RETURN v_clean;
  END IF;
  FOREACH v_d IN ARRAY p_desks LOOP
    IF v_d NOT IN ('ceo', 'operations', 'marketing', 'finance') THEN
      RAISE EXCEPTION 'invalid_desk';
    END IF;
    IF NOT (v_d = ANY(v_clean)) THEN
      v_clean := array_append(v_clean, v_d);
    END IF;
  END LOOP;
  RETURN v_clean;
END;
$$;
REVOKE ALL ON FUNCTION app_private.validate_desks(TEXT[]) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.log_company_activity(
  p_company_id UUID,
  p_actor_id UUID,
  p_event_code TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.company_activity_events (company_id, actor_id, event_code, payload)
  VALUES (p_company_id, p_actor_id, p_event_code, COALESCE(p_payload, '{}'::jsonb));
$$;
REVOKE ALL ON FUNCTION app_private.log_company_activity(UUID, UUID, TEXT, JSONB) FROM PUBLIC;

-- ============================================================
-- A. SOCIAL: SEARCH, FRIENDS, BLOCKS, REPORTS
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_search_players(
  p_query TEXT,
  p_limit INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_q TEXT := lower(btrim(normalize(COALESCE(p_query, ''), NFKC)));
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 20);
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  PERFORM app_private.enforce_rate_limit(v_uid, 'player_search', 30, 60);

  IF char_length(v_q) < 2 OR char_length(v_q) > 20 OR v_q !~ '^[a-z0-9_]+$' THEN
    RETURN jsonb_build_object('ok', true, 'players', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', p.id,
      'handle', p.handle,
      'display_name', p.display_name,
      'avatar_id', p.avatar_id,
      'preferred_lang', p.preferred_lang,
      'play_style', p.play_style,
      'preferred_desk', p.preferred_desk
    ) AS item
    FROM public.profiles p
    WHERE p.id <> v_uid
      AND p.lifecycle_status = 'active'
      AND p.moderation_status = 'clear'
      AND p.normalized_handle LIKE (v_q || '%')
      AND NOT app_private.are_blocked(v_uid, p.id)
    ORDER BY (p.normalized_handle = v_q) DESC, p.normalized_handle ASC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object('ok', true, 'players', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_send_friend_request(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_low UUID;
  v_high UUID;
  v_existing public.friend_requests%ROWTYPE;
  v_req_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN RAISE EXCEPTION 'invalid_target'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF NOT app_private.is_active_account(p_target_user_id) THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF app_private.are_blocked(v_uid, p_target_user_id) THEN RAISE EXCEPTION 'blocked_user'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'friend_request', 20, 300);

  v_low := LEAST(v_uid, p_target_user_id);
  v_high := GREATEST(v_uid, p_target_user_id);
  -- Serialize concurrent crossed A->B / B->A requests cleanly
  PERFORM pg_advisory_xact_lock(hashtextextended('friend_pair:' || v_low::text || ':' || v_high::text, 0));

  IF EXISTS (SELECT 1 FROM public.friendships WHERE user_low = v_low AND user_high = v_high) THEN
    RETURN jsonb_build_object('ok', true, 'status', 'already_friends');
  END IF;

  SELECT * INTO v_existing
  FROM public.friend_requests
  WHERE pair_low = v_low AND pair_high = v_high AND status = 'pending'
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.sender_id = v_uid THEN
      RETURN jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_existing.id, 'already_pending', true);
    ELSE
      -- Crossed request (B->A already pending while A sends A->B) -> auto-accept atomically!
      UPDATE public.friend_requests
      SET status = 'accepted', responded_at = now()
      WHERE id = v_existing.id;

      INSERT INTO public.friendships (user_low, user_high)
      VALUES (v_low, v_high)
      ON CONFLICT DO NOTHING;

      RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'auto_accepted', true, 'request_id', v_existing.id);
    END IF;
  END IF;

  INSERT INTO public.friend_requests (sender_id, recipient_id, status)
  VALUES (v_uid, p_target_user_id, 'pending')
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_req_id);
END;
$$;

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
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_req FROM public.friend_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_req.recipient_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_req.status <> 'pending' THEN RAISE EXCEPTION 'request_not_pending'; END IF;

  IF p_accept THEN
    IF NOT app_private.is_active_account(v_req.sender_id) THEN RAISE EXCEPTION 'target_not_found'; END IF;
    IF app_private.are_blocked(v_uid, v_req.sender_id) THEN RAISE EXCEPTION 'blocked_user'; END IF;

    UPDATE public.friend_requests SET status = 'accepted', responded_at = now() WHERE id = v_req.id;
    INSERT INTO public.friendships (user_low, user_high)
    VALUES (LEAST(v_req.sender_id, v_req.recipient_id), GREATEST(v_req.sender_id, v_req.recipient_id))
    ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'request_id', v_req.id);
  ELSE
    UPDATE public.friend_requests SET status = 'declined', responded_at = now() WHERE id = v_req.id;
    RETURN jsonb_build_object('ok', true, 'status', 'declined', 'request_id', v_req.id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_cancel_friend_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.friend_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_req FROM public.friend_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_req.sender_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_req.status <> 'pending' THEN RAISE EXCEPTION 'request_not_pending'; END IF;

  UPDATE public.friend_requests SET status = 'cancelled', responded_at = now() WHERE id = v_req.id;
  RETURN jsonb_build_object('ok', true, 'status', 'cancelled', 'request_id', v_req.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_remove_friend(p_friend_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_deleted INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  DELETE FROM public.friendships
  WHERE user_low = LEAST(v_uid, p_friend_user_id)
    AND user_high = GREATEST(v_uid, p_friend_user_id);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'removed', (v_deleted > 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_social_overview()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_friends JSONB;
  v_incoming JSONB;
  v_outgoing JSONB;
  v_blocked JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_friends
  FROM (
    SELECT jsonb_build_object(
      'id', p.id, 'handle', p.handle, 'display_name', p.display_name,
      'avatar_id', p.avatar_id, 'preferred_lang', p.preferred_lang,
      'since', f.created_at
    ) AS item
    FROM public.friendships f
    JOIN public.profiles p ON p.id = CASE WHEN f.user_low = v_uid THEN f.user_high ELSE f.user_low END
    WHERE (f.user_low = v_uid OR f.user_high = v_uid)
      AND p.lifecycle_status = 'active'
    ORDER BY p.normalized_handle ASC
    LIMIT 100
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_incoming
  FROM (
    SELECT jsonb_build_object(
      'request_id', fr.id, 'sender_id', p.id,
      'handle', p.handle, 'display_name', p.display_name,
      'avatar_id', p.avatar_id, 'created_at', fr.created_at
    ) AS item
    FROM public.friend_requests fr
    JOIN public.profiles p ON p.id = fr.sender_id
    WHERE fr.recipient_id = v_uid AND fr.status = 'pending' AND p.lifecycle_status = 'active'
    ORDER BY fr.created_at DESC
    LIMIT 50
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_outgoing
  FROM (
    SELECT jsonb_build_object(
      'request_id', fr.id, 'recipient_id', p.id,
      'handle', p.handle, 'display_name', p.display_name,
      'avatar_id', p.avatar_id, 'created_at', fr.created_at
    ) AS item
    FROM public.friend_requests fr
    JOIN public.profiles p ON p.id = fr.recipient_id
    WHERE fr.sender_id = v_uid AND fr.status = 'pending' AND p.lifecycle_status = 'active'
    ORDER BY fr.created_at DESC
    LIMIT 50
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_blocked
  FROM (
    SELECT jsonb_build_object(
      'id', p.id, 'handle', p.handle, 'display_name', p.display_name, 'blocked_at', pb.created_at
    ) AS item
    FROM public.player_blocks pb
    JOIN public.profiles p ON p.id = pb.blocked_id
    WHERE pb.blocker_id = v_uid
    ORDER BY pb.created_at DESC
    LIMIT 100
  ) s;

  RETURN jsonb_build_object(
    'ok', true,
    'friends', v_friends,
    'incoming_requests', v_incoming,
    'outgoing_requests', v_outgoing,
    'blocked_players', v_blocked
  );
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

  INSERT INTO public.player_blocks (blocker_id, blocked_id)
  VALUES (v_uid, p_target_user_id)
  ON CONFLICT DO NOTHING;

  -- Clean social ties & pending invites/proposals; NEVER destroy shared company ownership!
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

CREATE OR REPLACE FUNCTION public.rpc_unblock_player(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  DELETE FROM public.player_blocks WHERE blocker_id = v_uid AND blocked_id = p_target_user_id;
  RETURN jsonb_build_object('ok', true, 'unblocked_id', p_target_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_report_content(
  p_target_kind TEXT,
  p_target_id UUID,
  p_reason_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;
  IF p_target_kind NOT IN ('profile', 'company') THEN RAISE EXCEPTION 'invalid_target'; END IF;
  IF p_reason_code NOT IN ('offensive_name', 'impersonation', 'spam', 'other') THEN RAISE EXCEPTION 'invalid_reason'; END IF;
  IF p_target_kind = 'profile' AND p_target_id = v_uid THEN RAISE EXCEPTION 'invalid_target'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'report_content', 10, 3600);

  INSERT INTO public.content_reports (reporter_id, target_kind, target_id, reason_code)
  VALUES (v_uid, p_target_kind, p_target_id, p_reason_code)
  ON CONFLICT (reporter_id, target_kind, target_id) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'reported', true);
END;
$$;

-- ============================================================
-- B. COOPERATIVE COMPANIES: CREATION, DISCOVERY, DASHBOARD, DESKS, DEPARTURE
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_create_company(
  p_name TEXT,
  p_sector_id TEXT,
  p_visibility TEXT DEFAULT 'private',
  p_max_members INTEGER DEFAULT 4,
  p_preferred_lang TEXT DEFAULT 'en',
  p_play_style TEXT DEFAULT 'balanced',
  p_operation_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := app_private.normalize_display_text(p_name);
  v_norm_name TEXT := lower(app_private.normalize_display_text(p_name));
  v_vis TEXT := CASE WHEN p_visibility = 'public' THEN 'public' ELSE 'private' END;
  v_lang TEXT := CASE WHEN p_preferred_lang = 'es' THEN 'es' ELSE 'en' END;
  v_style TEXT := CASE WHEN p_play_style IN ('casual', 'balanced', 'active') THEN p_play_style ELSE 'balanced' END;
  v_cfg public.game_config_versions%ROWTYPE;
  v_max_companies INTEGER;
  v_active_companies INTEGER;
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

  IF p_sector_id NOT IN ('tech_studio', 'artisan_roastery', 'clean_manufacturing') THEN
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
    'create_company',
    v_uid,
    ARRAY[v_norm_name, p_sector_id, v_vis, p_max_members::text, v_lang, v_style]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'create_company', v_canonical_sha);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'create_company', 5, 300);

  -- Lock per-user company limit consistently with add_company_member_locked
  PERFORM pg_advisory_xact_lock(hashtextextended('user_comp_limit:' || v_uid::text, 0));

  SELECT * INTO v_cfg FROM public.game_config_versions WHERE is_active = TRUE LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'config_unavailable'; END IF;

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
  v_base_rev := app_private.round_half_even(COALESCE((v_cfg.params -> 'sectors' -> p_sector_id ->> 'base_rev')::numeric, 120.00), 2);
  v_base_opex := app_private.round_half_even(COALESCE((v_cfg.params -> 'sectors' -> p_sector_id ->> 'base_opex')::numeric, 40.00), 2);

  INSERT INTO public.companies (
    id, name, normalized_name, sector_id, visibility, status, max_members, member_count,
    config_version, created_by, ownership_finalized, preferred_lang, play_style
  )
  VALUES (
    v_comp_id, v_name, v_norm_name, p_sector_id, v_vis, 'recruiting', p_max_members, 1,
    v_cfg.version_id, v_uid, FALSE, v_lang, v_style
  );

  INSERT INTO public.company_members (company_id, user_id, ownership_bps, status, lead_desks)
  VALUES (v_comp_id, v_uid, 10000, 'active', ARRAY['ceo']::TEXT[]);

  INSERT INTO public.financial_accounts (id, owner_user_id, company_id, account_kind, balance)
  VALUES
    (v_op_acc_id, NULL, v_comp_id, 'company_operating', 0.00),
    (v_res_acc_id, NULL, v_comp_id, 'company_restricted_capital', 0.00);

  INSERT INTO public.company_economy_state (
    company_id, operating_account_id, restricted_capital_account_id,
    base_hourly_revenue, base_hourly_opex
  )
  VALUES (v_comp_id, v_op_acc_id, v_res_acc_id, v_base_rev, v_base_opex);

  IF v_fee > 0 THEN
    SELECT id INTO v_wallet_id FROM public.financial_accounts
    WHERE owner_user_id = v_uid AND account_kind = 'player_wallet';
    v_tx_id := app_private.post_balanced_ledger_tx(
      'company_creation_fee',
      v_uid,
      v_comp_id,
      p_operation_id,
      v_cfg.version_id,
      v_wallet_id,
      '00000000-0000-4000-a000-000000000003',
      v_fee
    );
  END IF;

  PERFORM app_private.log_company_activity(
    v_comp_id, v_uid, 'company_created',
    jsonb_build_object('sector_id', p_sector_id, 'max_members', p_max_members)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', v_comp_id,
    'name', v_name,
    'sector_id', p_sector_id,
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

CREATE OR REPLACE FUNCTION public.rpc_discover_companies(
  p_sector_id TEXT DEFAULT 'any',
  p_preferred_lang TEXT DEFAULT 'any',
  p_play_style TEXT DEFAULT 'any',
  p_limit INTEGER DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 15), 1), 20);
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'sector_id', c.sector_id,
      'status', c.status,
      'member_count', c.member_count,
      'max_members', c.max_members,
      'preferred_lang', c.preferred_lang,
      'play_style', c.play_style,
      'created_at', c.created_at
    ) AS item
    FROM public.companies c
    WHERE c.visibility = 'public'
      AND c.status IN ('recruiting', 'ready')
      AND c.member_count < c.max_members
      AND NOT c.ownership_finalized
      AND (p_sector_id = 'any' OR c.sector_id = p_sector_id)
      AND (p_preferred_lang = 'any' OR c.preferred_lang = p_preferred_lang)
      AND (p_play_style = 'any' OR c.play_style = p_play_style)
      AND NOT EXISTS (
        SELECT 1 FROM public.company_members cm
        WHERE cm.company_id = c.id AND cm.user_id = v_uid AND cm.status = 'active'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.company_members cm
        WHERE cm.company_id = c.id AND cm.status = 'active'
          AND app_private.are_blocked(v_uid, cm.user_id)
      )
    ORDER BY (c.max_members - c.member_count) ASC, c.created_at DESC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object('ok', true, 'companies', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_my_companies()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'sector_id', c.sector_id,
      'visibility', c.visibility,
      'status', c.status,
      'member_count', c.member_count,
      'max_members', c.max_members,
      'ownership_finalized', c.ownership_finalized,
      'preferred_lang', c.preferred_lang,
      'play_style', c.play_style,
      'my_ownership_bps', cm.ownership_bps,
      'my_desks', to_jsonb(cm.lead_desks),
      'is_founder', (c.created_by = v_uid)
    ) AS item
    FROM public.company_members cm
    JOIN public.companies c ON c.id = cm.company_id
    WHERE cm.user_id = v_uid
      AND cm.status = 'active'
      AND c.status NOT IN ('closed', 'archived')
    ORDER BY cm.joined_at DESC
    LIMIT 10
  ) s;

  RETURN jsonb_build_object('ok', true, 'companies', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_company_dashboard(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_comp public.companies%ROWTYPE;
  v_op_bal NUMERIC(24,2) := 0.00;
  v_members JSONB;
  v_activity JSONB;
  v_messages JSONB;
  v_pending_invites JSONB;
  v_invite_codes JSONB;
  v_is_mgr BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id;
  v_is_mgr := app_private.is_company_manager(p_company_id, v_uid);

  SELECT fa.balance INTO v_op_bal
  FROM public.company_economy_state ces
  JOIN public.financial_accounts fa ON fa.id = ces.operating_account_id
  WHERE ces.company_id = p_company_id;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_members
  FROM (
    SELECT jsonb_build_object(
      'user_id', cm.user_id,
      'handle', p.handle,
      'display_name', p.display_name,
      'avatar_id', p.avatar_id,
      'ownership_bps', cm.ownership_bps,
      'lead_desks', to_jsonb(cm.lead_desks),
      'is_founder', (v_comp.created_by = cm.user_id),
      'joined_at', cm.joined_at
    ) AS item
    FROM public.company_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    WHERE cm.company_id = p_company_id AND cm.status = 'active'
    ORDER BY cm.joined_at ASC, cm.user_id ASC
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_activity
  FROM (
    SELECT jsonb_build_object(
      'id', ae.id,
      'event_code', ae.event_code,
      'actor_handle', p.handle,
      'payload', ae.payload,
      'created_at', ae.created_at
    ) AS item
    FROM public.company_activity_events ae
    LEFT JOIN public.profiles p ON p.id = ae.actor_id
    WHERE ae.company_id = p_company_id
    ORDER BY ae.created_at DESC
    LIMIT 25
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_messages
  FROM (
    SELECT jsonb_build_object(
      'id', sm.id,
      'sender_id', sm.sender_id,
      'sender_handle', p.handle,
      'message_code', sm.message_code,
      'created_at', sm.created_at
    ) AS item
    FROM public.company_structured_messages sm
    JOIN public.profiles p ON p.id = sm.sender_id
    WHERE sm.company_id = p_company_id
    ORDER BY sm.created_at DESC
    LIMIT 25
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_pending_invites
  FROM (
    SELECT jsonb_build_object(
      'id', ci.id,
      'invitee_id', ci.invitee_id,
      'invitee_handle', p.handle,
      'offered_ownership_bps', ci.offered_ownership_bps,
      'offered_desks', to_jsonb(ci.offered_desks),
      'expires_at', ci.expires_at
    ) AS item
    FROM public.company_invitations ci
    JOIN public.profiles p ON p.id = ci.invitee_id
    WHERE ci.company_id = p_company_id AND ci.status = 'pending' AND ci.expires_at > now()
    ORDER BY ci.created_at DESC
    LIMIT 20
  ) s;

  IF v_is_mgr THEN
    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_invite_codes
    FROM (
      SELECT jsonb_build_object(
        'id', ic.id,
        'code_hint', ic.code_hint,
        'max_uses', ic.max_uses,
        'uses_count', ic.uses_count,
        'status', ic.status,
        'expires_at', ic.expires_at
      ) AS item
      FROM public.company_invite_codes ic
      WHERE ic.company_id = p_company_id AND ic.status = 'active' AND ic.expires_at > now()
      ORDER BY ic.created_at DESC
      LIMIT 10
    ) s;
  ELSE
    v_invite_codes := '[]'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'company', jsonb_build_object(
      'id', v_comp.id,
      'name', v_comp.name,
      'sector_id', v_comp.sector_id,
      'visibility', v_comp.visibility,
      'status', v_comp.status,
      'member_count', v_comp.member_count,
      'max_members', v_comp.max_members,
      'ownership_finalized', v_comp.ownership_finalized,
      'preferred_lang', v_comp.preferred_lang,
      'play_style', v_comp.play_style,
      'created_by', v_comp.created_by,
      'operating_balance', to_char(COALESCE(v_op_bal, 0.00), 'FM9999999999999999999990.00'),
      'can_manage', v_is_mgr
    ),
    'members', v_members,
    'pending_invitations', v_pending_invites,
    'active_invite_codes', v_invite_codes,
    'activity', v_activity,
    'messages', v_messages
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_assign_company_desks(
  p_company_id UUID,
  p_target_user_id UUID,
  p_desks TEXT[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_company_manager(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  PERFORM 1 FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.company_members
    WHERE company_id = p_company_id AND user_id = p_target_user_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'member_not_found';
  END IF;

  v_clean := app_private.validate_desks(p_desks);

  UPDATE public.company_members
  SET lead_desks = v_clean, last_active_at = now()
  WHERE company_id = p_company_id AND user_id = p_target_user_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'desks_updated',
    jsonb_build_object('target_user_id', p_target_user_id, 'desks', to_jsonb(v_clean))
  );

  RETURN jsonb_build_object('ok', true, 'user_id', p_target_user_id, 'lead_desks', to_jsonb(v_clean));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_company_recruiting(
  p_company_id UUID,
  p_visibility TEXT,
  p_preferred_lang TEXT,
  p_play_style TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_vis TEXT := CASE WHEN p_visibility = 'public' THEN 'public' ELSE 'private' END;
  v_lang TEXT := CASE WHEN p_preferred_lang = 'es' THEN 'es' ELSE 'en' END;
  v_style TEXT := CASE WHEN p_play_style IN ('casual', 'balanced', 'active') THEN p_play_style ELSE 'balanced' END;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_company_manager(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  UPDATE public.companies
  SET visibility = v_vis, preferred_lang = v_lang, play_style = v_style, updated_at = now()
  WHERE id = p_company_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'recruiting_updated',
    jsonb_build_object('visibility', v_vis, 'preferred_lang', v_lang, 'play_style', v_style)
  );

  RETURN jsonb_build_object('ok', true, 'visibility', v_vis, 'preferred_lang', v_lang, 'play_style', v_style);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_leave_recruiting_company(p_company_id UUID)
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
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company_not_found'; END IF;
  IF v_comp.status NOT IN ('recruiting', 'ready') OR v_comp.ownership_finalized THEN
    RAISE EXCEPTION 'departure_requires_governance';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_uid AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'not_a_member';
  END IF;

  UPDATE public.company_members
  SET status = 'left', last_active_at = now()
  WHERE company_id = p_company_id AND user_id = v_uid;

  v_new_count := GREATEST(0, v_comp.member_count - 1);

  IF v_new_count = 0 THEN
    UPDATE public.companies SET member_count = 0, status = 'closed', updated_at = now() WHERE id = p_company_id;
    UPDATE public.company_invitations SET status = 'cancelled', responded_at = now()
    WHERE company_id = p_company_id AND status = 'pending';
    UPDATE public.company_invite_codes SET status = 'revoked'
    WHERE company_id = p_company_id AND status = 'active';
    PERFORM app_private.log_company_activity(p_company_id, v_uid, 'company_closed', '{}'::jsonb);
    RETURN jsonb_build_object('ok', true, 'company_status', 'closed', 'member_count', 0);
  END IF;

  -- Rebalance remaining active recruiting members cleanly to exactly 10,000 bps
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
      status = CASE WHEN v_new_count >= 2 THEN 'ready' ELSE 'recruiting' END,
      updated_at = now()
  WHERE id = p_company_id;

  PERFORM app_private.log_company_activity(p_company_id, v_uid, 'member_left', jsonb_build_object('member_count', v_new_count));

  RETURN jsonb_build_object('ok', true, 'company_status', CASE WHEN v_new_count >= 2 THEN 'ready' ELSE 'recruiting' END, 'member_count', v_new_count);
END;
$$;

-- ============================================================
-- C. DIRECT COMPANY INVITATIONS & PRIVATE INVITE CODES
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_send_company_invitation(
  p_company_id UUID,
  p_invitee_id UUID,
  p_offered_desks TEXT[] DEFAULT ARRAY[]::TEXT[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_comp public.companies%ROWTYPE;
  v_clean_desks TEXT[];
  v_exp_hours NUMERIC := 72;
  v_offered_bps INTEGER;
  v_inv_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_company_manager(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_invitee_id IS NULL OR p_invitee_id = v_uid THEN RAISE EXCEPTION 'invalid_target'; END IF;
  IF NOT app_private.is_active_account(p_invitee_id) THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF app_private.are_blocked(v_uid, p_invitee_id) THEN RAISE EXCEPTION 'blocked_user'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'send_invitation', 15, 300);

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.status NOT IN ('recruiting', 'ready') OR v_comp.ownership_finalized THEN
    RAISE EXCEPTION 'company_not_joinable';
  END IF;
  IF v_comp.member_count >= v_comp.max_members THEN
    RAISE EXCEPTION 'company_full';
  END IF;
  IF EXISTS (SELECT 1 FROM public.company_members WHERE company_id = p_company_id AND user_id = p_invitee_id AND status = 'active') THEN
    RAISE EXCEPTION 'already_member';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = p_company_id AND cm.status = 'active'
      AND app_private.are_blocked(p_invitee_id, cm.user_id)
  ) THEN
    RAISE EXCEPTION 'blocked_user';
  END IF;

  -- Lazily expire stale pending invitation for same invitee before inserting new one
  UPDATE public.company_invitations
  SET status = 'expired', responded_at = now()
  WHERE company_id = p_company_id AND invitee_id = p_invitee_id AND status = 'pending' AND expires_at <= now();

  IF EXISTS (
    SELECT 1 FROM public.company_invitations
    WHERE company_id = p_company_id AND invitee_id = p_invitee_id AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'invitation_already_pending';
  END IF;

  SELECT COALESCE((g.params ->> 'invitation_expiry_hours')::numeric, 72)
  INTO v_exp_hours FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;

  v_clean_desks := app_private.validate_desks(p_offered_desks);
  v_offered_bps := 10000 / (v_comp.member_count + 1);

  INSERT INTO public.company_invitations (
    company_id, inviter_id, invitee_id, expected_member_count, offered_ownership_bps, offered_desks, expires_at
  )
  VALUES (
    p_company_id, v_uid, p_invitee_id, v_comp.member_count, v_offered_bps, v_clean_desks,
    now() + make_interval(hours => GREATEST(1, v_exp_hours::int))
  )
  RETURNING id INTO v_inv_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'invitation_sent',
    jsonb_build_object('invitee_id', p_invitee_id, 'offered_ownership_bps', v_offered_bps)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'invitation_id', v_inv_id,
    'offered_ownership_bps', v_offered_bps,
    'expected_member_count', v_comp.member_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_cancel_company_invitation(p_invitation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.company_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  SELECT * INTO v_inv FROM public.company_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation_not_found'; END IF;
  IF v_inv.inviter_id <> v_uid AND NOT app_private.is_company_manager(v_inv.company_id, v_uid) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF v_inv.status <> 'pending' THEN RAISE EXCEPTION 'invitation_not_pending'; END IF;

  UPDATE public.company_invitations SET status = 'cancelled', responded_at = now() WHERE id = v_inv.id;
  RETURN jsonb_build_object('ok', true, 'status', 'cancelled', 'invitation_id', v_inv.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_respond_company_invitation(
  p_invitation_id UUID,
  p_accept BOOLEAN,
  p_operation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.company_invitations%ROWTYPE;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_join JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'respond_company_invitation',
    v_uid,
    ARRAY[p_invitation_id::text, p_accept::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'respond_company_invitation', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_inv FROM public.company_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation_not_found'; END IF;
  IF v_inv.invitee_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_inv.status <> 'pending' THEN RAISE EXCEPTION 'invitation_not_pending'; END IF;

  IF v_inv.expires_at <= now() THEN
    UPDATE public.company_invitations SET status = 'expired', responded_at = now() WHERE id = v_inv.id;
    RAISE EXCEPTION 'invitation_expired';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.company_invitations SET status = 'declined', responded_at = now() WHERE id = v_inv.id;
    v_result := jsonb_build_object('ok', true, 'status', 'declined', 'invitation_id', v_inv.id);
    PERFORM app_private.record_operation_receipt(
      v_uid, p_operation_id, 'respond_company_invitation', v_canonical_sha, 'completed', v_result, NULL
    );
    RETURN v_result;
  END IF;

  -- Enforce exact offered terms (expected_member_count & offered_ownership_bps)
  v_join := app_private.add_company_member_locked(
    v_inv.company_id,
    v_uid,
    v_inv.offered_desks,
    v_inv.expected_member_count,
    v_inv.offered_ownership_bps,
    FALSE
  );

  UPDATE public.company_invitations SET status = 'accepted', responded_at = now() WHERE id = v_inv.id;

  PERFORM app_private.log_company_activity(
    v_inv.company_id, v_uid, 'invitation_accepted',
    jsonb_build_object('member_count', v_join ->> 'member_count')
  );

  v_result := v_join || jsonb_build_object('status', 'accepted', 'invitation_id', v_inv.id);
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'respond_company_invitation', v_canonical_sha, 'completed', v_result, NULL
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_my_invitations()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_incoming JSONB;
  v_outgoing JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_incoming
  FROM (
    SELECT jsonb_build_object(
      'id', ci.id,
      'company_id', c.id,
      'company_name', c.name,
      'sector_id', c.sector_id,
      'inviter_handle', p.handle,
      'member_count', c.member_count,
      'max_members', c.max_members,
      'offered_ownership_bps', ci.offered_ownership_bps,
      'offered_desks', to_jsonb(ci.offered_desks),
      'expires_at', ci.expires_at
    ) AS item
    FROM public.company_invitations ci
    JOIN public.companies c ON c.id = ci.company_id
    JOIN public.profiles p ON p.id = ci.inviter_id
    WHERE ci.invitee_id = v_uid AND ci.status = 'pending' AND ci.expires_at > now()
    ORDER BY ci.created_at DESC
    LIMIT 30
  ) s;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_outgoing
  FROM (
    SELECT jsonb_build_object(
      'id', ci.id,
      'company_id', c.id,
      'company_name', c.name,
      'invitee_handle', p.handle,
      'offered_ownership_bps', ci.offered_ownership_bps,
      'expires_at', ci.expires_at
    ) AS item
    FROM public.company_invitations ci
    JOIN public.companies c ON c.id = ci.company_id
    JOIN public.profiles p ON p.id = ci.invitee_id
    WHERE ci.inviter_id = v_uid AND ci.status = 'pending' AND ci.expires_at > now()
    ORDER BY ci.created_at DESC
    LIMIT 30
  ) s;

  RETURN jsonb_build_object('ok', true, 'incoming', v_incoming, 'outgoing', v_outgoing);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_create_company_invite_code(
  p_company_id UUID,
  p_max_uses INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_comp public.companies%ROWTYPE;
  v_raw_hex TEXT;
  v_code TEXT;
  v_sha TEXT;
  v_hint TEXT;
  v_exp_hours NUMERIC := 72;
  v_code_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_company_manager(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_max_uses IS NULL OR p_max_uses < 1 OR p_max_uses > 3 THEN RAISE EXCEPTION 'invalid_max_uses'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'create_invite_code', 10, 3600);

  SELECT * INTO v_comp FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF v_comp.status NOT IN ('recruiting', 'ready') OR v_comp.ownership_finalized THEN
    RAISE EXCEPTION 'company_not_joinable';
  END IF;

  SELECT COALESCE((g.params ->> 'invite_code_expiry_hours')::numeric, 72)
  INTO v_exp_hours FROM public.game_config_versions g WHERE g.version_id = v_comp.config_version;

  -- High-entropy code derived strictly from CSPRNG gen_random_uuid() (128+ bits -> 16 uppercase hex chars formatted)
  v_raw_hex := upper(encode(sha256(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text, 'UTF8')), 'hex'));
  v_code := 'CB-' || substr(v_raw_hex, 1, 4) || '-' || substr(v_raw_hex, 5, 4) || '-' || substr(v_raw_hex, 9, 4);
  v_sha := encode(sha256(convert_to(v_code, 'UTF8')), 'hex');
  v_hint := substr(v_raw_hex, 9, 4);

  INSERT INTO public.company_invite_codes (company_id, created_by, code_sha256, code_hint, max_uses, expires_at)
  VALUES (
    p_company_id, v_uid, v_sha, v_hint, p_max_uses,
    now() + make_interval(hours => GREATEST(1, v_exp_hours::int))
  )
  RETURNING id INTO v_code_id;

  -- Raw code is returned ONCE; database stores ONLY code_sha256 + 4-char hint!
  RETURN jsonb_build_object(
    'ok', true,
    'code_id', v_code_id,
    'invite_code', v_code,
    'code_hint', v_hint,
    'max_uses', p_max_uses,
    'expires_at', now() + make_interval(hours => GREATEST(1, v_exp_hours::int))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_revoke_company_invite_code(p_code_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ic public.company_invite_codes%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  SELECT * INTO v_ic FROM public.company_invite_codes WHERE id = p_code_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'code_not_found'; END IF;
  IF NOT app_private.is_company_manager(v_ic.company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;

  UPDATE public.company_invite_codes SET status = 'revoked' WHERE id = v_ic.id;
  RETURN jsonb_build_object('ok', true, 'code_id', v_ic.id, 'status', 'revoked');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_redeem_company_invite_code(
  p_code TEXT,
  p_operation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_norm TEXT := upper(btrim(COALESCE(p_code, '')));
  v_sha TEXT;
  v_ic public.company_invite_codes%ROWTYPE;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_join JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  IF v_norm !~ '^CB-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$' THEN
    PERFORM app_private.enforce_rate_limit(v_uid, 'redeem_invite_code', 10, 300);
    RAISE EXCEPTION 'invalid_invite_code';
  END IF;

  v_sha := encode(sha256(convert_to(v_norm, 'UTF8')), 'hex');
  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'redeem_invite_code',
    v_uid,
    ARRAY[v_sha]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'redeem_invite_code', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'redeem_invite_code', 10, 300);

  SELECT * INTO v_ic FROM public.company_invite_codes WHERE code_sha256 = v_sha FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_invite_code'; END IF;
  IF v_ic.status <> 'active' THEN RAISE EXCEPTION 'invite_code_inactive'; END IF;
  IF v_ic.expires_at <= now() THEN
    UPDATE public.company_invite_codes SET status = 'expired' WHERE id = v_ic.id;
    RAISE EXCEPTION 'invite_code_expired';
  END IF;
  IF v_ic.uses_count >= v_ic.max_uses THEN
    UPDATE public.company_invite_codes SET status = 'exhausted' WHERE id = v_ic.id;
    RAISE EXCEPTION 'invite_code_exhausted';
  END IF;

  v_join := app_private.add_company_member_locked(
    v_ic.company_id, v_uid, ARRAY[]::TEXT[], NULL, NULL, FALSE
  );

  UPDATE public.company_invite_codes
  SET uses_count = uses_count + 1,
      status = CASE WHEN uses_count + 1 >= max_uses THEN 'exhausted' ELSE 'active' END
  WHERE id = v_ic.id;

  PERFORM app_private.log_company_activity(
    v_ic.company_id, v_uid, 'invite_code_redeemed',
    jsonb_build_object('code_hint', v_ic.code_hint)
  );

  v_result := v_join || jsonb_build_object('redeemed', true);
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'redeem_invite_code', v_canonical_sha, 'completed', v_result, NULL
  );
  RETURN v_result;
END;
$$;

-- ============================================================
-- D. ASYNCHRONOUS MATCHMAKING (ON-DEMAND, DETERMINISTIC SCORING)
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_start_matchmaking(
  p_preferred_sector TEXT DEFAULT 'any',
  p_preferred_desk TEXT DEFAULT 'any',
  p_preferred_size INTEGER DEFAULT 4,
  p_preferred_lang TEXT DEFAULT 'en',
  p_play_style TEXT DEFAULT 'balanced'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sector TEXT := CASE WHEN p_preferred_sector IN ('any', 'tech_studio', 'artisan_roastery', 'clean_manufacturing') THEN p_preferred_sector ELSE 'any' END;
  v_desk TEXT := CASE WHEN p_preferred_desk IN ('any', 'ceo', 'operations', 'marketing', 'finance') THEN p_preferred_desk ELSE 'any' END;
  v_size INTEGER := LEAST(GREATEST(COALESCE(p_preferred_size, 4), 2), 4);
  v_lang TEXT := CASE WHEN p_preferred_lang IN ('en', 'es', 'any') THEN p_preferred_lang ELSE 'en' END;
  v_style TEXT := CASE WHEN p_play_style IN ('casual', 'balanced', 'active') THEN p_play_style ELSE 'balanced' END;
  v_match RECORD;
  v_req public.matchmaking_requests%ROWTYPE;
  v_exp_hours INTEGER := 48;
  v_found BOOLEAN := FALSE;
  v_bps INTEGER := NULL;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'matchmaking', 10, 300);

  -- Lazily expire existing requests for caller
  UPDATE public.matchmaking_requests
  SET status = 'expired', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available') AND expires_at <= now();

  -- Replace any active search cleanly (1 active request per player)
  UPDATE public.matchmaking_requests
  SET status = 'cancelled', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available');

  -- Deterministic scoring over eligible public recruiting companies (NO silent join!)
  SELECT
    c.id AS company_id,
    c.name AS company_name,
    c.sector_id,
    c.member_count,
    c.max_members,
    (
      CASE WHEN v_sector = 'any' OR c.sector_id = v_sector THEN 35 ELSE 0 END +
      CASE WHEN v_lang = 'any' OR c.preferred_lang = v_lang THEN 30 ELSE 0 END +
      CASE WHEN c.play_style = v_style THEN 20 ELSE 5 END +
      CASE WHEN c.max_members = v_size THEN 15 ELSE 5 END
    )::int AS score
  INTO v_match
  FROM public.companies c
  WHERE c.visibility = 'public'
    AND c.status IN ('recruiting', 'ready')
    AND c.member_count < c.max_members
    AND NOT c.ownership_finalized
    AND NOT EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = c.id AND cm.user_id = v_uid AND cm.status = 'active'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = c.id AND cm.status = 'active'
        AND app_private.are_blocked(v_uid, cm.user_id)
    )
  ORDER BY score DESC, (c.max_members - c.member_count) ASC, c.created_at ASC, c.id ASC
  LIMIT 1;

  IF FOUND THEN
    v_found := TRUE;
    v_bps := 10000 / (v_match.member_count + 1);
  END IF;

  INSERT INTO public.matchmaking_requests (
    user_id, preferred_sector, preferred_desk, preferred_size, preferred_lang, play_style,
    status, proposed_company_id, proposed_member_count, proposed_ownership_bps, compatibility_score,
    expires_at
  )
  VALUES (
    v_uid, v_sector, v_desk, v_size, v_lang, v_style,
    CASE WHEN v_found THEN 'proposal_available' ELSE 'searching' END,
    CASE WHEN v_found THEN v_match.company_id ELSE NULL END,
    CASE WHEN v_found THEN v_match.member_count ELSE NULL END,
    v_bps,
    CASE WHEN v_found THEN v_match.score ELSE NULL END,
    now() + make_interval(hours => v_exp_hours)
  )
  RETURNING * INTO v_req;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'status', v_req.status,
    'expires_at', v_req.expires_at,
    'proposal', CASE WHEN v_found THEN jsonb_build_object(
      'company_id', v_match.company_id,
      'company_name', v_match.company_name,
      'sector_id', v_match.sector_id,
      'member_count', v_match.member_count,
      'max_members', v_match.max_members,
      'offered_ownership_bps', v_bps,
      'compatibility_score', v_match.score
    ) ELSE NULL END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_matchmaking_status()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.matchmaking_requests%ROWTYPE;
  v_comp public.companies%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  UPDATE public.matchmaking_requests
  SET status = 'expired', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available') AND expires_at <= now();

  SELECT * INTO v_req
  FROM public.matchmaking_requests
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available')
  ORDER BY created_at DESC LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'active', false);
  END IF;

  IF v_req.status = 'proposal_available' AND v_req.proposed_company_id IS NOT NULL THEN
    SELECT * INTO v_comp FROM public.companies WHERE id = v_req.proposed_company_id;
    RETURN jsonb_build_object(
      'ok', true,
      'active', true,
      'request_id', v_req.id,
      'status', v_req.status,
      'expires_at', v_req.expires_at,
      'proposal', jsonb_build_object(
        'company_id', v_comp.id,
        'company_name', v_comp.name,
        'sector_id', v_comp.sector_id,
        'member_count', v_comp.member_count,
        'max_members', v_comp.max_members,
        'offered_ownership_bps', v_req.proposed_ownership_bps,
        'compatibility_score', v_req.compatibility_score
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'active', true,
    'request_id', v_req.id,
    'status', v_req.status,
    'expires_at', v_req.expires_at,
    'proposal', NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_accept_matchmaking_proposal(
  p_request_id UUID,
  p_operation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.matchmaking_requests%ROWTYPE;
  v_canonical_sha TEXT;
  v_replay JSONB;
  v_join JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'invalid_operation_id'; END IF;
  IF NOT app_private.is_active_account(v_uid) THEN RAISE EXCEPTION 'account_restricted'; END IF;

  v_canonical_sha := app_private.compute_canonical_payload_hash(
    'accept_matchmaking',
    v_uid,
    ARRAY[p_request_id::text]
  );
  v_replay := app_private.check_or_replay_operation(v_uid, p_operation_id, 'accept_matchmaking', v_canonical_sha);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_req FROM public.matchmaking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'match_not_found'; END IF;
  IF v_req.user_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_req.status <> 'proposal_available' OR v_req.proposed_company_id IS NULL THEN
    RAISE EXCEPTION 'match_not_available';
  END IF;
  IF v_req.expires_at <= now() THEN
    UPDATE public.matchmaking_requests SET status = 'expired', updated_at = now() WHERE id = v_req.id;
    RAISE EXCEPTION 'match_expired';
  END IF;

  v_join := app_private.add_company_member_locked(
    v_req.proposed_company_id,
    v_uid,
    CASE WHEN v_req.preferred_desk = 'any' THEN ARRAY[]::TEXT[] ELSE ARRAY[v_req.preferred_desk] END,
    v_req.proposed_member_count,
    v_req.proposed_ownership_bps,
    TRUE
  );

  UPDATE public.matchmaking_requests SET status = 'accepted', updated_at = now() WHERE id = v_req.id;
  PERFORM app_private.log_company_activity(
    v_req.proposed_company_id, v_uid, 'matchmaking_joined',
    jsonb_build_object('compatibility_score', v_req.compatibility_score)
  );

  v_result := v_join || jsonb_build_object('request_id', v_req.id, 'status', 'accepted');
  PERFORM app_private.record_operation_receipt(
    v_uid, p_operation_id, 'accept_matchmaking', v_canonical_sha, 'completed', v_result, NULL
  );
  RETURN v_result;
END;
$$;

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

-- ============================================================
-- E. STRUCTURED COMMUNICATION (NO FREE TEXT)
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_send_structured_message(
  p_company_id UUID,
  p_message_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF NOT app_private.is_active_company_member(p_company_id, v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_message_code NOT IN (
    'ready_to_start', 'lets_expand', 'need_more_capital', 'focus_production',
    'focus_sales', 'review_finances', 'good_work', 'away_temporarily'
  ) THEN
    RAISE EXCEPTION 'invalid_message_code';
  END IF;

  PERFORM app_private.enforce_rate_limit(v_uid, 'structured_msg', 15, 60);

  INSERT INTO public.company_structured_messages (company_id, sender_id, message_code)
  VALUES (p_company_id, v_uid, p_message_code)
  RETURNING id INTO v_msg_id;

  PERFORM app_private.log_company_activity(
    p_company_id, v_uid, 'structured_message',
    jsonb_build_object('message_code', p_message_code)
  );

  RETURN jsonb_build_object('ok', true, 'message_id', v_msg_id, 'message_code', p_message_code);
END;
$$;

-- ============================================================
-- F. EXTEND ACCOUNT DELETION REQUEST FOR SOCIAL CLEANUP
-- ============================================================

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
    SELECT 1 FROM public.company_members cm
    WHERE cm.user_id = v_uid AND cm.status = 'active'
  );

  -- Clean up social graph & active pending requests while preserving immutable financial history!
  DELETE FROM public.friendships WHERE user_low = v_uid OR user_high = v_uid;
  UPDATE public.friend_requests SET status = 'cancelled', responded_at = now()
  WHERE (sender_id = v_uid OR recipient_id = v_uid) AND status = 'pending';
  UPDATE public.company_invitations SET status = 'cancelled', responded_at = now()
  WHERE (inviter_id = v_uid OR invitee_id = v_uid) AND status = 'pending';
  UPDATE public.matchmaking_requests SET status = 'cancelled', updated_at = now()
  WHERE user_id = v_uid AND status IN ('searching', 'proposal_available');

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

-- Explicit minimal EXECUTE grants (REVOKE ALL FROM PUBLIC first!)
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.rpc_search_players(text, integer)',
    'public.rpc_send_friend_request(uuid)',
    'public.rpc_respond_friend_request(uuid, boolean)',
    'public.rpc_cancel_friend_request(uuid)',
    'public.rpc_remove_friend(uuid)',
    'public.rpc_get_social_overview()',
    'public.rpc_block_player(uuid)',
    'public.rpc_unblock_player(uuid)',
    'public.rpc_report_content(text, uuid, text)',
    'public.rpc_create_company(text, text, text, integer, text, text, uuid)',
    'public.rpc_discover_companies(text, text, text, integer)',
    'public.rpc_get_my_companies()',
    'public.rpc_get_company_dashboard(uuid)',
    'public.rpc_assign_company_desks(uuid, uuid, text[])',
    'public.rpc_update_company_recruiting(uuid, text, text, text)',
    'public.rpc_leave_recruiting_company(uuid)',
    'public.rpc_send_company_invitation(uuid, uuid, text[])',
    'public.rpc_cancel_company_invitation(uuid)',
    'public.rpc_respond_company_invitation(uuid, boolean, uuid)',
    'public.rpc_get_my_invitations()',
    'public.rpc_create_company_invite_code(uuid, integer)',
    'public.rpc_revoke_company_invite_code(uuid)',
    'public.rpc_redeem_company_invite_code(text, uuid)',
    'public.rpc_start_matchmaking(text, text, integer, text, text)',
    'public.rpc_get_matchmaking_status()',
    'public.rpc_accept_matchmaking_proposal(uuid, uuid)',
    'public.rpc_cancel_matchmaking(uuid)',
    'public.rpc_send_structured_message(uuid, text)',
    'public.rpc_request_account_deletion()'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO authenticated';
  END LOOP;
END;
$$;
