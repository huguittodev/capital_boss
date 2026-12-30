-- Phase 2.2 Migration 5: Social Graph, Companies, Invitations, Invite Codes, Matchmaking & Structured Comms
-- Zero free-text chat, zero arbitrary image uploads, zero plaintext invite codes.

-- 1. Friend Requests (canonical unordered pair prevents crossed duplicate pending requests)
CREATE TABLE public.friend_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  pair_low UUID GENERATED ALWAYS AS (LEAST(sender_id, recipient_id)) STORED,
  pair_high UUID GENERATED ALWAYS AS (GREATEST(sender_id, recipient_id)) STORED,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ,
  CHECK (sender_id <> recipient_id)
);
CREATE UNIQUE INDEX idx_friend_requests_unique_pending_pair
  ON public.friend_requests (pair_low, pair_high)
  WHERE status = 'pending';
CREATE INDEX idx_friend_requests_recipient_pending
  ON public.friend_requests (recipient_id, created_at DESC)
  WHERE status = 'pending';
CREATE INDEX idx_friend_requests_sender_pending
  ON public.friend_requests (sender_id, created_at DESC)
  WHERE status = 'pending';

-- 2. Friendships (canonical unordered pair)
CREATE TABLE public.friendships (
  user_low UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  user_high UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_low, user_high),
  CHECK (user_low < user_high)
);
CREATE INDEX idx_friendships_high ON public.friendships (user_high, user_low);

-- 3. Direct Company Invitations (captures exact offered terms to detect stale offers)
CREATE TABLE public.company_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  inviter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  invitee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  expected_member_count INTEGER NOT NULL CHECK (expected_member_count BETWEEN 1 AND 3),
  offered_ownership_bps INTEGER NOT NULL CHECK (offered_ownership_bps BETWEEN 1 AND 10000),
  offered_desks TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ,
  CHECK (inviter_id <> invitee_id)
);
CREATE UNIQUE INDEX idx_company_invitations_unique_pending
  ON public.company_invitations (company_id, invitee_id)
  WHERE status = 'pending';
CREATE INDEX idx_company_invitations_invitee_pending
  ON public.company_invitations (invitee_id, expires_at ASC)
  WHERE status = 'pending';
CREATE INDEX idx_company_invitations_company_pending
  ON public.company_invitations (company_id, created_at DESC)
  WHERE status = 'pending';

-- 4. Private Invitation Codes (stores ONLY SHA-256 digest + 4-char hint; never plaintext code!)
CREATE TABLE public.company_invite_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  code_sha256 TEXT NOT NULL UNIQUE CHECK (code_sha256 ~ '^[a-f0-9]{64}$'),
  code_hint TEXT NOT NULL CHECK (char_length(code_hint) = 4),
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses BETWEEN 1 AND 3),
  uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0 AND uses_count <= max_uses),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'exhausted', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_company_invite_codes_company_active
  ON public.company_invite_codes (company_id, created_at DESC)
  WHERE status = 'active';

-- 5. Asynchronous Matchmaking Requests (max 1 active request per player)
CREATE TABLE public.matchmaking_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  preferred_sector TEXT NOT NULL DEFAULT 'any' CHECK (preferred_sector IN ('any', 'tech_studio', 'artisan_roastery', 'clean_manufacturing')),
  preferred_desk TEXT NOT NULL DEFAULT 'any' CHECK (preferred_desk IN ('any', 'ceo', 'operations', 'marketing', 'finance')),
  preferred_size INTEGER NOT NULL DEFAULT 4 CHECK (preferred_size BETWEEN 2 AND 4),
  preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'es', 'any')),
  play_style TEXT NOT NULL DEFAULT 'balanced' CHECK (play_style IN ('casual', 'balanced', 'active')),
  status TEXT NOT NULL DEFAULT 'searching' CHECK (status IN ('searching', 'proposal_available', 'accepted', 'cancelled', 'expired')),
  proposed_company_id UUID REFERENCES public.companies(id) ON DELETE RESTRICT,
  proposed_member_count INTEGER,
  proposed_ownership_bps INTEGER,
  compatibility_score INTEGER CHECK (compatibility_score IS NULL OR compatibility_score BETWEEN 0 AND 100),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_matchmaking_one_active_per_user
  ON public.matchmaking_requests (user_id)
  WHERE status IN ('searching', 'proposal_available');
CREATE INDEX idx_matchmaking_active_search
  ON public.matchmaking_requests (status, expires_at)
  WHERE status IN ('searching', 'proposal_available');

-- 6. Structured Communication (ZERO free-text chat! Predefined localized codes only!)
CREATE TABLE public.company_structured_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  message_code TEXT NOT NULL CHECK (message_code IN (
    'ready_to_start',
    'lets_expand',
    'need_more_capital',
    'focus_production',
    'focus_sales',
    'review_finances',
    'good_work',
    'away_temporarily'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_company_messages_recent
  ON public.company_structured_messages (company_id, created_at DESC);

-- 7. Company Activity Feed (separate from financial ledger; structured event_code + small payload)
CREATE TABLE public.company_activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  event_code TEXT NOT NULL CHECK (event_code IN (
    'company_created',
    'member_joined',
    'member_left',
    'invitation_sent',
    'invitation_accepted',
    'invite_code_redeemed',
    'matchmaking_joined',
    'desks_updated',
    'recruiting_updated',
    'company_closed',
    'structured_message'
  )),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_company_activity_recent
  ON public.company_activity_events (company_id, created_at DESC);

-- Hot-path discovery & handle-prefix indexes
CREATE INDEX idx_profiles_norm_handle_prefix
  ON public.profiles (normalized_handle text_pattern_ops)
  WHERE lifecycle_status = 'active' AND moderation_status = 'clear';

CREATE INDEX idx_companies_discoverable
  ON public.companies (sector_id, preferred_lang, created_at DESC)
  WHERE visibility = 'public' AND status IN ('recruiting', 'ready');

-- Strict deny-by-default privileges on ALL new tables (mutations strictly via RPCs!)
REVOKE ALL ON TABLE
  public.friend_requests,
  public.friendships,
  public.company_invitations,
  public.company_invite_codes,
  public.matchmaking_requests,
  public.company_structured_messages,
  public.company_activity_events
FROM PUBLIC, anon, authenticated;

-- Route player_blocks & content_reports mutations strictly through authoritative rate-limited RPCs
REVOKE INSERT, DELETE ON TABLE public.player_blocks FROM authenticated;
REVOKE INSERT ON TABLE public.content_reports FROM authenticated;
DROP POLICY IF EXISTS blocks_insert_own ON public.player_blocks;
DROP POLICY IF EXISTS blocks_delete_own ON public.player_blocks;
DROP POLICY IF EXISTS reports_insert_own ON public.content_reports;

GRANT SELECT ON TABLE
  public.friend_requests,
  public.friendships,
  public.company_invitations,
  public.matchmaking_requests,
  public.company_structured_messages,
  public.company_activity_events
TO authenticated;
-- Deliberately do NOT expose code_sha256 to authenticated clients via direct SELECT
GRANT SELECT (id, company_id, created_by, code_hint, max_uses, uses_count, status, expires_at, created_at)
  ON TABLE public.company_invite_codes TO authenticated;

-- Enable RLS on EVERY new table
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matchmaking_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_structured_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_activity_events ENABLE ROW LEVEL SECURITY;

-- Minimal SELECT policies (TO authenticated + (select auth.uid()) + active account check)
CREATE POLICY friend_requests_select_participant ON public.friend_requests
  FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND ((select auth.uid()) = sender_id OR (select auth.uid()) = recipient_id)
  );

CREATE POLICY friendships_select_participant ON public.friendships
  FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND ((select auth.uid()) = user_low OR (select auth.uid()) = user_high)
  );

CREATE POLICY company_invitations_select_participant ON public.company_invitations
  FOR SELECT TO authenticated
  USING (
    app_private.is_active_account((select auth.uid()))
    AND (
      (select auth.uid()) = invitee_id
      OR (select auth.uid()) = inviter_id
      OR app_private.is_active_company_member(company_id, (select auth.uid()))
    )
  );

CREATE POLICY company_invite_codes_select_member ON public.company_invite_codes
  FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

CREATE POLICY matchmaking_select_own ON public.matchmaking_requests
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id AND app_private.is_active_account((select auth.uid())));

CREATE POLICY company_messages_select_member ON public.company_structured_messages
  FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));

CREATE POLICY company_activity_select_member ON public.company_activity_events
  FOR SELECT TO authenticated
  USING (app_private.is_active_company_member(company_id, (select auth.uid())));
