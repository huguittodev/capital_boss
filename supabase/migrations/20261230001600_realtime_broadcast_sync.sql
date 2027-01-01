-- Phase 2.3.5.1 (P1): Server-triggered lightweight private Realtime Broadcast invalidations.
--
-- Architecture (Option D — Hybrid Event-Driven):
--   - Authoritative database triggers emit minimal invalidation events (`scope`, `event`, `company_id`, `ts`)
--     to strictly authorized private topics:
--       * `cb:user:<uuid>`    (social, invitations, matchmaking, hub company status, dividend wallet notice)
--       * `cb:company:<uuid>` (membership, desks, activation consents, messages, activity, economy, contracts, proposals)
--   - ZERO financial balances, emails, handles, or private records are ever placed in broadcast payloads.
--   - Clients NEVER have INSERT policy on `realtime.messages` (cannot spoof or publish broadcasts).
--   - Authorization reuses `app_private.is_active_account` and `app_private.is_active_company_member`,
--     which enforce the staging allowlist, active profile status, and active company membership.
--   - Transaction-scoped deduplication collapses multi-table writes inside one RPC into 1 broadcast per (topic, scope).
--   - Compatibility:
--       * NEVER executes `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY` (already enabled on Supabase Cloud;
--         altering fails with 42501 `must be owner of table messages`).
--       * Guards policy creation and `realtime.send(...)` calls so bare PostgreSQL test instances apply cleanly.

CREATE OR REPLACE FUNCTION app_private.can_receive_realtime_topic(
  p_topic TEXT,
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_uid UUID;
  v_company_id UUID;
BEGIN
  IF p_topic IS NULL OR p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF p_topic ~ '^cb:user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_target_uid := substring(p_topic FROM 9)::uuid;
    RETURN (v_target_uid = p_user_id) AND app_private.is_active_account(p_user_id);
  END IF;

  IF p_topic ~ '^cb:company:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_company_id := substring(p_topic FROM 12)::uuid;
    RETURN app_private.is_active_company_member(v_company_id, p_user_id);
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION app_private.can_receive_realtime_topic(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.can_receive_realtime_topic(TEXT, UUID) TO authenticated;

-- RLS policy for private broadcast reception ONLY (NO INSERT policy -> clients cannot publish/spoof).
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS cb_realtime_receive_broadcast ON realtime.messages';
    EXECUTE $pol$
      CREATE POLICY cb_realtime_receive_broadcast
        ON realtime.messages
        FOR SELECT
        TO authenticated
        USING (
          realtime.messages.extension = 'broadcast'
          AND app_private.can_receive_realtime_topic(
            (SELECT realtime.topic()),
            (SELECT auth.uid())
          )
        )
    $pol$;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.emit_realtime_invalidation(
  p_topic TEXT,
  p_scope TEXT,
  p_event TEXT,
  p_company_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seen TEXT;
  v_key TEXT;
  v_ts BIGINT;
BEGIN
  IF p_topic IS NULL OR p_scope IS NULL OR p_event IS NULL THEN
    RETURN;
  END IF;

  IF to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NULL THEN
    RETURN;
  END IF;

  v_key := p_topic || '|' || p_scope;
  v_seen := COALESCE(current_setting('cb.rt_emitted', true), ',');
  IF position(',' || v_key || ',' IN v_seen) > 0 THEN
    RETURN;
  END IF;

  PERFORM set_config('cb.rt_emitted', v_seen || v_key || ',', true);
  v_ts := floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint;

  BEGIN
    PERFORM realtime.send(
      jsonb_build_object(
        'scope', p_scope,
        'event', p_event,
        'company_id', p_company_id,
        'ts', v_ts
      ),
      'invalidate',
      p_topic,
      TRUE
    );
  EXCEPTION
    WHEN OTHERS THEN
      -- Realtime notification failures must never abort authoritative game/financial writes.
      NULL;
  END;
END;
$$;

REVOKE ALL ON FUNCTION app_private.emit_realtime_invalidation(TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.notify_company_members_hub(
  p_company_id UUID,
  p_scope TEXT,
  p_event TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member RECORD;
BEGIN
  IF p_company_id IS NULL THEN
    RETURN;
  END IF;

  FOR v_member IN
    SELECT cm.user_id
    FROM public.company_members cm
    WHERE cm.company_id = p_company_id
      AND cm.status = 'active'
  LOOP
    PERFORM app_private.emit_realtime_invalidation(
      'cb:user:' || v_member.user_id::text,
      p_scope,
      p_event,
      p_company_id
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION app_private.notify_company_members_hub(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- 1. Social invalidations (friend requests, friendships, blocks)
CREATE OR REPLACE FUNCTION app_private.trg_rt_social_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'friend_requests' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.sender_id::text, 'social', 'friend_request', NULL);
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.recipient_id::text, 'social', 'friend_request', NULL);
      RETURN OLD;
    END IF;
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.sender_id::text, 'social', 'friend_request', NULL);
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.recipient_id::text, 'social', 'friend_request', NULL);
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'friendships' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.user_low::text, 'social', 'friendship', NULL);
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.user_high::text, 'social', 'friendship', NULL);
      RETURN OLD;
    END IF;
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.user_low::text, 'social', 'friendship', NULL);
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.user_high::text, 'social', 'friendship', NULL);
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'player_blocks' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.blocker_id::text, 'social', 'block_updated', NULL);
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.blocked_id::text, 'social', 'block_updated', NULL);
      RETURN OLD;
    END IF;
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.blocker_id::text, 'social', 'block_updated', NULL);
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.blocked_id::text, 'social', 'block_updated', NULL);
    RETURN NEW;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION app_private.trg_rt_social_invalidation() FROM PUBLIC, anon, authenticated;

-- 2. Hub invalidations (company invitations, matchmaking requests)
CREATE OR REPLACE FUNCTION app_private.trg_rt_hub_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'company_invitations' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.invitee_id::text, 'hub', 'company_invitation', OLD.company_id);
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.inviter_id::text, 'hub', 'company_invitation', OLD.company_id);
      PERFORM app_private.emit_realtime_invalidation('cb:company:' || OLD.company_id::text, 'company', 'company_invitation', OLD.company_id);
      RETURN OLD;
    END IF;
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.invitee_id::text, 'hub', 'company_invitation', NEW.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.inviter_id::text, 'hub', 'company_invitation', NEW.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || NEW.company_id::text, 'company', 'company_invitation', NEW.company_id);
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'matchmaking_requests' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM app_private.emit_realtime_invalidation('cb:user:' || OLD.user_id::text, 'hub', 'matchmaking', OLD.proposed_company_id);
      RETURN OLD;
    END IF;
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || NEW.user_id::text, 'hub', 'matchmaking', NEW.proposed_company_id);
    RETURN NEW;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION app_private.trg_rt_hub_invalidation() FROM PUBLIC, anon, authenticated;

-- 3. Company & membership invalidations
CREATE OR REPLACE FUNCTION app_private.trg_rt_company_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cid UUID;
  v_uid UUID;
BEGIN
  IF TG_TABLE_NAME = 'companies' THEN
    v_cid := COALESCE(NEW.id, OLD.id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'company_updated', v_cid);
    IF TG_OP = 'UPDATE' AND (
      OLD.status IS DISTINCT FROM NEW.status
      OR OLD.ownership_finalized IS DISTINCT FROM NEW.ownership_finalized
    ) THEN
      PERFORM app_private.notify_company_members_hub(v_cid, 'hub', 'company_status_changed');
    END IF;
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_members' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    v_uid := COALESCE(NEW.user_id, OLD.user_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'member_updated', v_cid);
    PERFORM app_private.emit_realtime_invalidation('cb:user:' || v_uid::text, 'hub', 'member_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_activation_consents' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'activation_consent', v_cid);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'business', 'activation_consent', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_invite_codes' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'invite_code_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_structured_messages' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'structured_message', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_activity_events' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'company', 'activity_event', v_cid);
    IF TG_OP = 'INSERT' AND NEW.event_code = 'dividend_paid' THEN
      PERFORM app_private.notify_company_members_hub(v_cid, 'account', 'dividend_paid');
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION app_private.trg_rt_company_invalidation() FROM PUBLIC, anon, authenticated;

-- 4. Cooperative gameplay invalidations (economy state, contracts, governance proposals & votes)
CREATE OR REPLACE FUNCTION app_private.trg_rt_gameplay_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cid UUID;
  v_pid UUID;
BEGIN
  IF TG_TABLE_NAME = 'company_economy_state' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    IF TG_OP = 'UPDATE' THEN
      -- Emit ONLY on meaningful gameplay state changes (suppress timestamp-only churn).
      IF OLD.state_version IS NOT DISTINCT FROM NEW.state_version
        AND OLD.sim_version IS NOT DISTINCT FROM NEW.sim_version
        AND OLD.company_level IS NOT DISTINCT FROM NEW.company_level
        AND OLD.expansion_tier IS NOT DISTINCT FROM NEW.expansion_tier
        AND OLD.distress_mode IS NOT DISTINCT FROM NEW.distress_mode
        AND OLD.strategic_focus IS NOT DISTINCT FROM NEW.strategic_focus
        AND OLD.active_campaign_code IS NOT DISTINCT FROM NEW.active_campaign_code
        AND OLD.budget_ops IS NOT DISTINCT FROM NEW.budget_ops
        AND OLD.budget_mkt IS NOT DISTINCT FROM NEW.budget_mkt
        AND OLD.budget_ceo IS NOT DISTINCT FROM NEW.budget_ceo
        AND OLD.ops_cap_level IS NOT DISTINCT FROM NEW.ops_cap_level
        AND OLD.ops_eff_level IS NOT DISTINCT FROM NEW.ops_eff_level
        AND OLD.ops_qual_level IS NOT DISTINCT FROM NEW.ops_qual_level
        AND OLD.mkt_pr_level IS NOT DISTINCT FROM NEW.mkt_pr_level
        AND OLD.fin_opt_level IS NOT DISTINCT FROM NEW.fin_opt_level
      THEN
        RETURN NEW;
      END IF;
    END IF;
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'business', 'economy_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_contracts' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'contracts', 'contract_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_proposals' THEN
    v_cid := COALESCE(NEW.company_id, OLD.company_id);
    PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'business', 'proposal_updated', v_cid);
    RETURN COALESCE(NEW, OLD);
  ELSIF TG_TABLE_NAME = 'company_proposal_votes' THEN
    v_pid := COALESCE(NEW.proposal_id, OLD.proposal_id);
    SELECT p.company_id INTO v_cid FROM public.company_proposals p WHERE p.id = v_pid;
    IF v_cid IS NOT NULL THEN
      PERFORM app_private.emit_realtime_invalidation('cb:company:' || v_cid::text, 'business', 'proposal_voted', v_cid);
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION app_private.trg_rt_gameplay_invalidation() FROM PUBLIC, anon, authenticated;

-- Bind triggers (idempotent drop + create)
DROP TRIGGER IF EXISTS rt_inval_friend_requests ON public.friend_requests;
CREATE TRIGGER rt_inval_friend_requests AFTER INSERT OR UPDATE OR DELETE ON public.friend_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_social_invalidation();

DROP TRIGGER IF EXISTS rt_inval_friendships ON public.friendships;
CREATE TRIGGER rt_inval_friendships AFTER INSERT OR UPDATE OR DELETE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_social_invalidation();

DROP TRIGGER IF EXISTS rt_inval_player_blocks ON public.player_blocks;
CREATE TRIGGER rt_inval_player_blocks AFTER INSERT OR UPDATE OR DELETE ON public.player_blocks
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_social_invalidation();

DROP TRIGGER IF EXISTS rt_inval_company_invitations ON public.company_invitations;
CREATE TRIGGER rt_inval_company_invitations AFTER INSERT OR UPDATE OR DELETE ON public.company_invitations
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_hub_invalidation();

DROP TRIGGER IF EXISTS rt_inval_matchmaking_requests ON public.matchmaking_requests;
CREATE TRIGGER rt_inval_matchmaking_requests AFTER INSERT OR UPDATE OR DELETE ON public.matchmaking_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_hub_invalidation();

DROP TRIGGER IF EXISTS rt_inval_companies ON public.companies;
CREATE TRIGGER rt_inval_companies AFTER INSERT OR UPDATE OR DELETE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_company_invalidation();

DROP TRIGGER IF EXISTS rt_inval_company_members ON public.company_members;
CREATE TRIGGER rt_inval_company_members AFTER INSERT OR UPDATE OR DELETE ON public.company_members
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_company_invalidation();

DROP TRIGGER IF EXISTS rt_inval_activation_consents ON public.company_activation_consents;
CREATE TRIGGER rt_inval_activation_consents AFTER INSERT OR UPDATE OR DELETE ON public.company_activation_consents
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_company_invalidation();

DROP TRIGGER IF EXISTS rt_inval_invite_codes ON public.company_invite_codes;
CREATE TRIGGER rt_inval_invite_codes AFTER INSERT OR UPDATE OR DELETE ON public.company_invite_codes
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_company_invalidation();

DROP TRIGGER IF EXISTS rt_inval_structured_messages ON public.company_structured_messages;
CREATE TRIGGER rt_inval_structured_messages AFTER INSERT OR UPDATE OR DELETE ON public.company_structured_messages
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_company_invalidation();

DROP TRIGGER IF EXISTS rt_inval_activity_events ON public.company_activity_events;
CREATE TRIGGER rt_inval_activity_events AFTER INSERT ON public.company_activity_events
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_company_invalidation();

DROP TRIGGER IF EXISTS rt_inval_economy_state ON public.company_economy_state;
CREATE TRIGGER rt_inval_economy_state AFTER INSERT OR UPDATE ON public.company_economy_state
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_gameplay_invalidation();

DROP TRIGGER IF EXISTS rt_inval_contracts ON public.company_contracts;
CREATE TRIGGER rt_inval_contracts AFTER INSERT OR UPDATE OR DELETE ON public.company_contracts
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_gameplay_invalidation();

DROP TRIGGER IF EXISTS rt_inval_proposals ON public.company_proposals;
CREATE TRIGGER rt_inval_proposals AFTER INSERT OR UPDATE OR DELETE ON public.company_proposals
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_gameplay_invalidation();

DROP TRIGGER IF EXISTS rt_inval_proposal_votes ON public.company_proposal_votes;
CREATE TRIGGER rt_inval_proposal_votes AFTER INSERT OR UPDATE OR DELETE ON public.company_proposal_votes
  FOR EACH ROW EXECUTE FUNCTION app_private.trg_rt_gameplay_invalidation();

NOTIFY pgrst, 'reload schema';
