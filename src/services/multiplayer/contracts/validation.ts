import type {
  ActivityEventCode,
  CanonicalMoneyString,
  CompanyBusinessOverview,
  CompanyContractItem,
  CompanyContractsOverview,
  CompanyDashboard,
  CompanyProposalItem,
  CompanyStatus,
  CompanySummary,
  ContractArchetype,
  ContractStatus,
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
  ProposalStatus,
  ProposalType,
  PublicPlayerSummary,
  SocialOverview,
  StrategicFocus,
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
  'check_contract',
  'review_proposal',
  'reinvest_profits',
  'increase_capacity',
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
  'activation_consent',
  'company_activated',
  'executive_action',
  'budget_updated',
  'contract_accepted',
  'contract_completed',
  'contract_cancelled',
  'proposal_created',
  'proposal_voted',
  'proposal_executed',
  'dividend_paid',
  'distress_entered',
  'distress_recovered',
]);
const VALID_FOCUS = new Set<StrategicFocus>(['balanced', 'growth', 'efficiency', 'quality']);
const VALID_CONTRACT_ARCHETYPES = new Set<ContractArchetype>([
  'order_fulfillment',
  'capacity_milestone',
  'quality_standard',
]);
const VALID_CONTRACT_STATUSES = new Set<ContractStatus>([
  'available',
  'accepted',
  'completed',
  'expired',
  'cancelled',
]);
const VALID_PROPOSAL_TYPES = new Set<ProposalType>([
  'dividend_distribution',
  'major_expansion',
  'reassign_desks',
  'company_closure',
]);
const VALID_PROPOSAL_STATUSES = new Set<ProposalStatus>([
  'open',
  'approved',
  'rejected',
  'expired',
  'executed',
  'cancelled',
]);

/** Generates an RFC-4122 v4 operation identifier using CSPRNG (Web Crypto or expo-crypto). */
export function createOperationId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array } };
  if (typeof g.crypto?.randomUUID === 'function') {
    return g.crypto.randomUUID();
  }
  let bytes: Uint8Array | null = null;
  if (typeof g.crypto?.getRandomValues === 'function') {
    bytes = new Uint8Array(16);
    g.crypto.getRandomValues(bytes);
  } else {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ExpoCrypto = require('expo-crypto') as {
        randomUUID?: () => string;
        getRandomBytes?: (size: number) => Uint8Array;
      };
      if (typeof ExpoCrypto?.randomUUID === 'function') {
        return ExpoCrypto.randomUUID();
      }
      if (typeof ExpoCrypto?.getRandomBytes === 'function') {
        const raw = ExpoCrypto.getRandomBytes(16);
        bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      }
    } catch {
      // Fail closed below
    }
  }
  if (!bytes || bytes.length !== 16) {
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

function asNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asMoney(val: unknown, fallback: CanonicalMoneyString = '0.00'): CanonicalMoneyString {
  return isCanonicalMoneyString(val) ? val : fallback;
}

export function parseBusinessOverviewResponse(raw: unknown): CompanyBusinessOverview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.ok !== true) return null;
  if (
    !isCanonicalMoneyString(r.operating_balance) ||
    !isCanonicalMoneyString(r.restricted_balance) ||
    !isCanonicalMoneyString(r.hourly_net)
  ) {
    return null;
  }
  const lv = (r.levels && typeof r.levels === 'object' ? r.levels : {}) as Record<string, unknown>;
  const bd = (r.budgets && typeof r.budgets === 'object' ? r.budgets : {}) as Record<string, unknown>;
  const act = (r.activation && typeof r.activation === 'object' ? r.activation : {}) as Record<string, unknown>;
  const rawProposals = Array.isArray(r.proposals) ? r.proposals : [];
  const proposals: CompanyProposalItem[] = [];
  for (const item of rawProposals) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (
      typeof p.id !== 'string' ||
      typeof p.proposal_type !== 'string' ||
      !VALID_PROPOSAL_TYPES.has(p.proposal_type as ProposalType) ||
      typeof p.status !== 'string' ||
      !VALID_PROPOSAL_STATUSES.has(p.status as ProposalStatus)
    ) {
      continue;
    }
    proposals.push({
      id: p.id,
      proposalType: p.proposal_type as ProposalType,
      payload: p.payload && typeof p.payload === 'object' ? (p.payload as Record<string, unknown>) : {},
      status: p.status as ProposalStatus,
      requiredBps: asNumber(p.required_bps, 6000),
      requiredVoters: asNumber(p.required_voters, 2),
      expiresAt: typeof p.expires_at === 'string' ? p.expires_at : '',
      executedAt: typeof p.executed_at === 'string' ? p.executed_at : null,
      yesBps: asNumber(p.yes_bps, 0),
      yesVoters: asNumber(p.yes_voters, 0),
      myVote: typeof p.my_vote === 'boolean' ? p.my_vote : null,
    });
  }

  const focus =
    typeof r.strategic_focus === 'string' && VALID_FOCUS.has(r.strategic_focus as StrategicFocus)
      ? (r.strategic_focus as StrategicFocus)
      : 'balanced';

  return {
    simVersion: asNumber(r.sim_version, 1),
    companyLevel: asNumber(r.company_level, 1),
    companyXp: asNumber(r.company_xp, 0),
    expansionTier: asNumber(r.expansion_tier, 1),
    distressMode: Boolean(r.distress_mode),
    strategicFocus: focus,
    strategicFocusEndsAt: typeof r.strategic_focus_ends_at === 'string' ? r.strategic_focus_ends_at : null,
    activeCampaignCode: typeof r.active_campaign_code === 'string' ? r.active_campaign_code : null,
    marketingEndsAt: typeof r.marketing_ends_at === 'string' ? r.marketing_ends_at : null,
    campaignCooldownUntil: typeof r.campaign_cooldown_until === 'string' ? r.campaign_cooldown_until : null,
    capacityUnits: asNumber(r.capacity_units, 0),
    effectiveDemand: asNumber(r.effective_demand, 0),
    fulfilledUnits: asNumber(r.fulfilled_units, 0),
    utilizationBps: asNumber(r.utilization_bps, 0),
    qualityScore: asNumber(r.quality_score, 100),
    efficiencyScore: asNumber(r.efficiency_score, 100),
    reputationScore: asNumber(r.reputation_score, 100),
    costOptBps: asNumber(r.cost_opt_bps, 0),
    hourlyRevenue: asMoney(r.hourly_revenue),
    hourlyVarCost: asMoney(r.hourly_var_cost),
    hourlyFixedCost: asMoney(r.hourly_fixed_cost),
    hourlyNet: r.hourly_net,
    operatingBalance: r.operating_balance,
    restrictedBalance: r.restricted_balance,
    requiredReserve: asMoney(r.required_reserve),
    distributableEarnings: asMoney(r.distributable_earnings),
    cumulativeOperatingProfit: asMoney(r.cumulative_operating_profit),
    cumulativeDividendsPaid: asMoney(r.cumulative_dividends_paid),
    contractsCompletedCount: asNumber(r.contracts_completed_count, 0),
    levels: {
      opsCap: asNumber(lv.ops_cap, 0),
      opsEff: asNumber(lv.ops_eff, 0),
      opsQual: asNumber(lv.ops_qual, 0),
      mktPr: asNumber(lv.mkt_pr, 0),
      finOpt: asNumber(lv.fin_opt, 0),
    },
    budgets: {
      ops: asMoney(bd.ops),
      mkt: asMoney(bd.mkt),
      ceo: asMoney(bd.ceo),
      spentOps: asMoney(bd.spent_ops),
      spentMkt: asMoney(bd.spent_mkt),
      spentCeo: asMoney(bd.spent_ceo),
    },
    activation: {
      fingerprint: typeof act.fingerprint === 'string' ? act.fingerprint : '',
      acceptedUserIds: Array.isArray(act.accepted_user_ids)
        ? act.accepted_user_ids.filter((u): u is string => typeof u === 'string')
        : [],
      unanimousReady: Boolean(act.unanimous_ready),
    },
    proposals,
  };
}

function parseContractItem(raw: unknown): CompanyContractItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (
    typeof c.id !== 'string' ||
    typeof c.archetype !== 'string' ||
    !VALID_CONTRACT_ARCHETYPES.has(c.archetype as ContractArchetype) ||
    typeof c.status !== 'string' ||
    !VALID_CONTRACT_STATUSES.has(c.status as ContractStatus)
  ) {
    return null;
  }
  return {
    id: c.id,
    templateCode: typeof c.template_code === 'string' ? c.template_code : '',
    archetype: c.archetype as ContractArchetype,
    status: c.status as ContractStatus,
    targetUnits: asNumber(c.target_units, 0),
    targetRevenue: asMoney(c.target_revenue),
    minQuality: asNumber(c.min_quality, 0),
    minCapacity: asNumber(c.min_capacity, 0),
    minEfficiency: asNumber(c.min_efficiency, 0),
    progressUnits: asNumber(c.progress_units, 0),
    progressRevenue: asMoney(c.progress_revenue),
    rewardAmount: asMoney(c.reward_amount),
    xpReward: asNumber(c.xp_reward, 0),
    durationHours: asNumber(c.duration_hours, 24),
    acceptedAt: typeof c.accepted_at === 'string' ? c.accepted_at : null,
    expiresAt: typeof c.expires_at === 'string' ? c.expires_at : null,
    completedAt: typeof c.completed_at === 'string' ? c.completed_at : null,
  };
}

export function parseContractsResponse(raw: unknown): CompanyContractsOverview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.ok !== true) return null;
  const available = Array.isArray(r.available)
    ? r.available.map(parseContractItem).filter((x): x is CompanyContractItem => x !== null)
    : [];
  const active = r.active ? parseContractItem(r.active) : null;
  const completed = Array.isArray(r.completed)
    ? r.completed.map(parseContractItem).filter((x): x is CompanyContractItem => x !== null)
    : [];
  return { available, active, completed };
}
