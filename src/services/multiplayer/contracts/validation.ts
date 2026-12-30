import type {
  ActivityEventCode,
  CanonicalMoneyString,
  CompanyDashboard,
  CompanyStatus,
  CompanySummary,
  CooperativeDesk,
  CooperativeSectorId,
  DiscoverableCompany,
  MatchmakingProposal,
  MatchmakingState,
  MultiplayerProfile,
  MultiplayerWalletSnapshot,
  MyInvitationsOverview,
  PendingCompanyInvitation,
  PlayStyle,
  PublicPlayerSummary,
  SocialOverview,
  StructuredMessageCode,
} from './types';

const CANONICAL_MONEY_REGEX = /^-?\d{1,22}\.\d{2}$/;
const HANDLE_REGEX = /^[a-z0-9_]{3,20}$/;
const INVITE_CODE_REGEX = /^CB-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/;
const UNSAFE_DISPLAY_CHARS = /[\x00-\x1F\x7F\u200B-\u200F\u202A-\u202E\uFEFF]/;

const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'support',
  'moderator',
  'mod',
  'capitalboss',
  'capital_boss',
  'wildmind',
  'wildmindgames',
  'system',
  'official',
  'staff',
  'security',
  'root',
  'help',
]);

const VALID_SECTORS = new Set<CooperativeSectorId>(['tech_studio', 'artisan_roastery', 'clean_manufacturing']);
const VALID_DESKS = new Set<CooperativeDesk>(['ceo', 'operations', 'marketing', 'finance']);
const VALID_STYLES = new Set<PlayStyle>(['casual', 'balanced', 'active']);
const VALID_STATUSES = new Set<CompanyStatus>([
  'recruiting',
  'ready',
  'active',
  'expanding',
  'hibernating',
  'dissolving',
  'closed',
  'archived',
]);
const VALID_MSG_CODES = new Set<StructuredMessageCode>([
  'ready_to_start',
  'lets_expand',
  'need_more_capital',
  'focus_production',
  'focus_sales',
  'review_finances',
  'good_work',
  'away_temporarily',
]);
const VALID_EVENT_CODES = new Set<ActivityEventCode>([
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
  'structured_message',
]);

/** Generates an RFC-4122 v4 operation identifier using CSPRNG when available. */
export function createOperationId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array } };
  if (typeof g.crypto?.randomUUID === 'function') {
    return g.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof g.crypto?.getRandomValues === 'function') {
    g.crypto.getRandomValues(bytes);
  } else {
    throw new Error('csprng_unavailable');
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Formats basis points (0..10000) into a clean human-friendly percentage string without exposing "bps". */
export function formatOwnershipPercent(bps: number, locale: string = 'en'): string {
  const clamped = Math.max(0, Math.min(10000, Math.round(Number.isFinite(bps) ? bps : 0)));
  const pct = clamped / 100;
  const isWhole = clamped % 100 === 0;
  const raw = isWhole ? String(pct) : pct.toFixed(2).replace(/0$/, '');
  return `${locale.startsWith('es') ? raw.replace('.', ',') : raw}%`;
}

/** Strictly validates server-returned canonical decimal money strings (rejects JS numbers/scientific notation). */
export function isCanonicalMoneyString(value: unknown): value is CanonicalMoneyString {
  return typeof value === 'string' && CANONICAL_MONEY_REGEX.test(value);
}

export function validateHandleInput(raw: string):
  | { readonly ok: true; readonly normalized: string }
  | { readonly ok: false; readonly reason: 'invalid_handle' | 'reserved_handle' } {
  const normalized = raw.trim().toLowerCase();
  if (!HANDLE_REGEX.test(normalized)) {
    return { ok: false, reason: 'invalid_handle' };
  }
  if (RESERVED_HANDLES.has(normalized)) {
    return { ok: false, reason: 'reserved_handle' };
  }
  return { ok: true, normalized };
}

export function validateDisplayNameInput(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length >= 2 && trimmed.length <= 32 && !UNSAFE_DISPLAY_CHARS.test(trimmed);
}

export function validateCompanyNameInput(raw: string):
  | { readonly ok: true; readonly cleaned: string }
  | { readonly ok: false; readonly reason: 'invalid_company_name' | 'reserved_company_name' } {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (
    cleaned.length < 3 ||
    cleaned.length > 40 ||
    UNSAFE_DISPLAY_CHARS.test(cleaned) ||
    /[<>]/.test(cleaned)
  ) {
    return { ok: false, reason: 'invalid_company_name' };
  }
  if (RESERVED_HANDLES.has(cleaned.toLowerCase().replace(/ /g, '_'))) {
    return { ok: false, reason: 'reserved_company_name' };
  }
  return { ok: true, cleaned };
}

export function validateInviteCodeInput(raw: string):
  | { readonly ok: true; readonly normalized: string }
  | { readonly ok: false } {
  const normalized = raw.trim().toUpperCase();
  return INVITE_CODE_REGEX.test(normalized) ? { ok: true, normalized } : { ok: false };
}

function asPlayStyle(val: unknown): PlayStyle {
  return typeof val === 'string' && VALID_STYLES.has(val as PlayStyle) ? (val as PlayStyle) : 'balanced';
}

function asSector(val: unknown): CooperativeSectorId | null {
  return typeof val === 'string' && VALID_SECTORS.has(val as CooperativeSectorId)
    ? (val as CooperativeSectorId)
    : null;
}

function asStatus(val: unknown): CompanyStatus | null {
  return typeof val === 'string' && VALID_STATUSES.has(val as CompanyStatus) ? (val as CompanyStatus) : null;
}

function asDesks(val: unknown): CooperativeDesk[] {
  if (!Array.isArray(val)) return [];
  return val.filter((d): d is CooperativeDesk => typeof d === 'string' && VALID_DESKS.has(d as CooperativeDesk));
}

function asPreferredDesk(val: unknown): CooperativeDesk | 'any' {
  return typeof val === 'string' && VALID_DESKS.has(val as CooperativeDesk) ? (val as CooperativeDesk) : 'any';
}

export function parseProfileResponse(raw: unknown): MultiplayerProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.handle !== 'string' || typeof r.display_name !== 'string') {
    return null;
  }
  const lang = r.preferred_lang === 'es' ? 'es' : 'en';
  const lifecycle =
    r.lifecycle_status === 'restricted' ||
    r.lifecycle_status === 'deletion_requested' ||
    r.lifecycle_status === 'disabled' ||
    r.lifecycle_status === 'deleted'
      ? r.lifecycle_status
      : 'active';
  const mod =
    r.moderation_status === 'flagged' || r.moderation_status === 'restricted'
      ? r.moderation_status
      : 'clear';
  return {
    id: r.id,
    handle: r.handle,
    displayName: r.display_name,
    avatarId: typeof r.avatar_id === 'string' ? r.avatar_id : 'default_01',
    preferredLang: lang,
    playStyle: asPlayStyle(r.play_style),
    preferredDesk: asPreferredDesk(r.preferred_desk),
    lifecycleStatus: lifecycle,
    moderationStatus: mod,
  };
}

export function parseWalletSnapshotResponse(
  raw: unknown,
  syncedAtMs: number = Date.now(),
): MultiplayerWalletSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.account_id !== 'string' || !isCanonicalMoneyString(r.balance)) return null;
  return {
    accountId: r.account_id,
    balance: r.balance,
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : new Date(syncedAtMs).toISOString(),
    syncedAtMs,
  };
}

export function parsePlayerSearchResponse(raw: unknown): PublicPlayerSummary[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const arr = (raw as Record<string, unknown>).players;
  if (!Array.isArray(arr)) return null;
  const out: PublicPlayerSummary[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || typeof p.handle !== 'string' || typeof p.display_name !== 'string') continue;
    out.push({
      id: p.id,
      handle: p.handle,
      displayName: p.display_name,
      avatarId: typeof p.avatar_id === 'string' ? p.avatar_id : 'default_01',
      preferredLang: p.preferred_lang === 'es' ? 'es' : 'en',
      playStyle: asPlayStyle(p.play_style),
      preferredDesk: asPreferredDesk(p.preferred_desk),
    });
  }
  return out;
}

export function parseSocialOverviewResponse(raw: unknown): SocialOverview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    !Array.isArray(r.friends) ||
    !Array.isArray(r.incoming_requests) ||
    !Array.isArray(r.outgoing_requests) ||
    !Array.isArray(r.blocked_players)
  ) {
    return null;
  }
  return {
    friends: r.friends
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.id === 'string' && typeof x.handle === 'string' && typeof x.display_name === 'string')
      .map((x) => ({
        id: String(x.id),
        handle: String(x.handle),
        displayName: String(x.display_name),
        avatarId: typeof x.avatar_id === 'string' ? x.avatar_id : 'default_01',
        preferredLang: x.preferred_lang === 'es' ? 'es' : 'en',
        since: typeof x.since === 'string' ? x.since : '',
      })),
    incomingRequests: r.incoming_requests
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.request_id === 'string' && typeof x.sender_id === 'string' && typeof x.handle === 'string')
      .map((x) => ({
        requestId: String(x.request_id),
        userId: String(x.sender_id),
        handle: String(x.handle),
        displayName: typeof x.display_name === 'string' ? x.display_name : String(x.handle),
        avatarId: typeof x.avatar_id === 'string' ? x.avatar_id : 'default_01',
        createdAt: typeof x.created_at === 'string' ? x.created_at : '',
      })),
    outgoingRequests: r.outgoing_requests
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.request_id === 'string' && typeof x.recipient_id === 'string' && typeof x.handle === 'string')
      .map((x) => ({
        requestId: String(x.request_id),
        userId: String(x.recipient_id),
        handle: String(x.handle),
        displayName: typeof x.display_name === 'string' ? x.display_name : String(x.handle),
        avatarId: typeof x.avatar_id === 'string' ? x.avatar_id : 'default_01',
        createdAt: typeof x.created_at === 'string' ? x.created_at : '',
      })),
    blockedPlayers: r.blocked_players
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.id === 'string' && typeof x.handle === 'string')
      .map((x) => ({
        id: String(x.id),
        handle: String(x.handle),
        displayName: typeof x.display_name === 'string' ? x.display_name : String(x.handle),
        blockedAt: typeof x.blocked_at === 'string' ? x.blocked_at : '',
      })),
  };
}

export function parseMyCompaniesResponse(raw: unknown): CompanySummary[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const arr = (raw as Record<string, unknown>).companies;
  if (!Array.isArray(arr)) return null;
  const out: CompanySummary[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const sector = asSector(c.sector_id);
    const status = asStatus(c.status);
    if (typeof c.id !== 'string' || typeof c.name !== 'string' || !sector || !status) continue;
    if (typeof c.member_count !== 'number' || typeof c.max_members !== 'number' || typeof c.my_ownership_bps !== 'number') {
      continue;
    }
    out.push({
      id: c.id,
      name: c.name,
      sectorId: sector,
      visibility: c.visibility === 'public' ? 'public' : 'private',
      status,
      memberCount: c.member_count,
      maxMembers: c.max_members,
      ownershipFinalized: Boolean(c.ownership_finalized),
      preferredLang: c.preferred_lang === 'es' ? 'es' : 'en',
      playStyle: asPlayStyle(c.play_style),
      myOwnershipBps: c.my_ownership_bps,
      myDesks: asDesks(c.my_desks),
      isFounder: Boolean(c.is_founder),
    });
  }
  return out;
}

export function parseDiscoverCompaniesResponse(raw: unknown): DiscoverableCompany[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const arr = (raw as Record<string, unknown>).companies;
  if (!Array.isArray(arr)) return null;
  const out: DiscoverableCompany[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const sector = asSector(c.sector_id);
    const status = asStatus(c.status);
    if (typeof c.id !== 'string' || typeof c.name !== 'string' || !sector || !status) continue;
    if (typeof c.member_count !== 'number' || typeof c.max_members !== 'number') continue;
    out.push({
      id: c.id,
      name: c.name,
      sectorId: sector,
      status,
      memberCount: c.member_count,
      maxMembers: c.max_members,
      preferredLang: c.preferred_lang === 'es' ? 'es' : 'en',
      playStyle: asPlayStyle(c.play_style),
      createdAt: typeof c.created_at === 'string' ? c.created_at : '',
    });
  }
  return out;
}

export function parseCompanyDashboardResponse(raw: unknown): CompanyDashboard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const c = r.company as Record<string, unknown> | undefined;
  if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') return null;
  const sector = asSector(c.sector_id);
  const status = asStatus(c.status);
  if (!sector || !status || !isCanonicalMoneyString(c.operating_balance)) return null;
  if (!Array.isArray(r.members) || !Array.isArray(r.activity) || !Array.isArray(r.messages)) return null;

  return {
    company: {
      id: c.id,
      name: c.name,
      sectorId: sector,
      visibility: c.visibility === 'public' ? 'public' : 'private',
      status,
      memberCount: typeof c.member_count === 'number' ? c.member_count : 0,
      maxMembers: typeof c.max_members === 'number' ? c.max_members : 4,
      ownershipFinalized: Boolean(c.ownership_finalized),
      preferredLang: c.preferred_lang === 'es' ? 'es' : 'en',
      playStyle: asPlayStyle(c.play_style),
      createdBy: typeof c.created_by === 'string' ? c.created_by : '',
      operatingBalance: c.operating_balance,
      canManage: Boolean(c.can_manage),
    },
    members: r.members
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.user_id === 'string' && typeof x.handle === 'string' && typeof x.ownership_bps === 'number')
      .map((x) => ({
        userId: String(x.user_id),
        handle: String(x.handle),
        displayName: typeof x.display_name === 'string' ? x.display_name : String(x.handle),
        avatarId: typeof x.avatar_id === 'string' ? x.avatar_id : 'default_01',
        ownershipBps: Number(x.ownership_bps),
        leadDesks: asDesks(x.lead_desks),
        isFounder: Boolean(x.is_founder),
        joinedAt: typeof x.joined_at === 'string' ? x.joined_at : '',
      })),
    pendingInvitations: Array.isArray(r.pending_invitations)
      ? r.pending_invitations
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .filter((x) => typeof x.id === 'string' && typeof x.offered_ownership_bps === 'number')
          .map((x) => ({
            id: String(x.id),
            companyId: c.id as string,
            inviteeId: typeof x.invitee_id === 'string' ? x.invitee_id : undefined,
            inviteeHandle: typeof x.invitee_handle === 'string' ? x.invitee_handle : undefined,
            offeredOwnershipBps: Number(x.offered_ownership_bps),
            offeredDesks: asDesks(x.offered_desks),
            expiresAt: typeof x.expires_at === 'string' ? x.expires_at : '',
          }))
      : [],
    activeInviteCodes: Array.isArray(r.active_invite_codes)
      ? r.active_invite_codes
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .filter((x) => typeof x.id === 'string' && typeof x.code_hint === 'string')
          .map((x) => ({
            id: String(x.id),
            codeHint: String(x.code_hint),
            maxUses: typeof x.max_uses === 'number' ? x.max_uses : 1,
            usesCount: typeof x.uses_count === 'number' ? x.uses_count : 0,
            status:
              x.status === 'revoked' || x.status === 'exhausted' || x.status === 'expired'
                ? x.status
                : 'active',
            expiresAt: typeof x.expires_at === 'string' ? x.expires_at : '',
          }))
      : [],
    activity: r.activity
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.id === 'string' && typeof x.event_code === 'string' && VALID_EVENT_CODES.has(x.event_code as ActivityEventCode))
      .map((x) => ({
        id: String(x.id),
        eventCode: x.event_code as ActivityEventCode,
        actorHandle: typeof x.actor_handle === 'string' ? x.actor_handle : null,
        payload: x.payload && typeof x.payload === 'object' ? (x.payload as Record<string, unknown>) : {},
        createdAt: typeof x.created_at === 'string' ? x.created_at : '',
      })),
    messages: r.messages
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .filter((x) => typeof x.id === 'string' && typeof x.sender_id === 'string' && typeof x.message_code === 'string' && VALID_MSG_CODES.has(x.message_code as StructuredMessageCode))
      .map((x) => ({
        id: String(x.id),
        senderId: String(x.sender_id),
        senderHandle: typeof x.sender_handle === 'string' ? x.sender_handle : '',
        messageCode: x.message_code as StructuredMessageCode,
        createdAt: typeof x.created_at === 'string' ? x.created_at : '',
      })),
  };
}

export function parseMyInvitationsResponse(raw: unknown): MyInvitationsOverview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.incoming) || !Array.isArray(r.outgoing)) return null;
  const mapItem = (x: Record<string, unknown>): PendingCompanyInvitation | null => {
    if (typeof x.id !== 'string' || typeof x.company_id !== 'string' || typeof x.offered_ownership_bps !== 'number') {
      return null;
    }
    return {
      id: x.id,
      companyId: x.company_id,
      companyName: typeof x.company_name === 'string' ? x.company_name : undefined,
      sectorId: asSector(x.sector_id) ?? undefined,
      inviterHandle: typeof x.inviter_handle === 'string' ? x.inviter_handle : undefined,
      inviteeHandle: typeof x.invitee_handle === 'string' ? x.invitee_handle : undefined,
      memberCount: typeof x.member_count === 'number' ? x.member_count : undefined,
      maxMembers: typeof x.max_members === 'number' ? x.max_members : undefined,
      offeredOwnershipBps: x.offered_ownership_bps,
      offeredDesks: asDesks(x.offered_desks),
      expiresAt: typeof x.expires_at === 'string' ? x.expires_at : '',
    };
  };
  return {
    incoming: r.incoming
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapItem)
      .filter((x): x is PendingCompanyInvitation => x !== null),
    outgoing: r.outgoing
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapItem)
      .filter((x): x is PendingCompanyInvitation => x !== null),
  };
}

function parseProposal(raw: unknown): MatchmakingProposal | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const sector = asSector(p.sector_id);
  if (
    typeof p.company_id !== 'string' ||
    typeof p.company_name !== 'string' ||
    !sector ||
    typeof p.member_count !== 'number' ||
    typeof p.max_members !== 'number' ||
    typeof p.offered_ownership_bps !== 'number' ||
    typeof p.compatibility_score !== 'number'
  ) {
    return null;
  }
  return {
    companyId: p.company_id,
    companyName: p.company_name,
    sectorId: sector,
    memberCount: p.member_count,
    maxMembers: p.max_members,
    offeredOwnershipBps: p.offered_ownership_bps,
    compatibilityScore: p.compatibility_score,
  };
}

export function parseMatchmakingResponse(raw: unknown): MatchmakingState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.active === false) {
    return { active: false, proposal: null };
  }
  if (typeof r.request_id !== 'string' || typeof r.status !== 'string') return null;
  const status =
    r.status === 'searching' ||
    r.status === 'proposal_available' ||
    r.status === 'accepted' ||
    r.status === 'cancelled' ||
    r.status === 'expired'
      ? r.status
      : 'searching';
  return {
    active: status === 'searching' || status === 'proposal_available',
    requestId: r.request_id,
    status,
    expiresAt: typeof r.expires_at === 'string' ? r.expires_at : undefined,
    proposal: parseProposal(r.proposal),
  };
}
