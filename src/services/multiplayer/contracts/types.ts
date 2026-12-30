import type { MultiplayerAuthErrorCode } from '../auth/googleAuthAdapter';

/** Canonical 2-decimal monetary string returned by server (`NUMERIC(24,2)` serialized as text). */
export type CanonicalMoneyString = string;

export type MultiplayerLifecycleStatus =
  | 'active'
  | 'restricted'
  | 'deletion_requested'
  | 'disabled'
  | 'deleted';

export type MultiplayerModerationStatus = 'clear' | 'flagged' | 'restricted';

export type MultiplayerConnectionStatus = 'online' | 'offline' | 'backend_unavailable';

export type CooperativeSectorId = 'tech_studio' | 'artisan_roastery' | 'clean_manufacturing';
export type CooperativeDesk = 'ceo' | 'operations' | 'marketing' | 'finance';
export type PlayStyle = 'casual' | 'balanced' | 'active';
export type CompanyVisibility = 'private' | 'public';
export type CompanyStatus =
  | 'recruiting'
  | 'ready'
  | 'active'
  | 'expanding'
  | 'hibernating'
  | 'dissolving'
  | 'closed'
  | 'archived';

export type StructuredMessageCode =
  | 'ready_to_start'
  | 'lets_expand'
  | 'need_more_capital'
  | 'focus_production'
  | 'focus_sales'
  | 'review_finances'
  | 'good_work'
  | 'away_temporarily';

export type ActivityEventCode =
  | 'company_created'
  | 'member_joined'
  | 'member_left'
  | 'invitation_sent'
  | 'invitation_accepted'
  | 'invite_code_redeemed'
  | 'matchmaking_joined'
  | 'desks_updated'
  | 'recruiting_updated'
  | 'company_closed'
  | 'structured_message';

export type ReportReasonCode = 'offensive_name' | 'impersonation' | 'spam' | 'other';

export type MultiplayerAvatarId =
  | 'default_01'
  | 'founder_01'
  | 'founder_02'
  | 'strategist_01'
  | 'ops_01'
  | 'finance_01'
  | 'marketing_01'
  | 'builder_01';

export type MultiplayerErrorCode =
  | MultiplayerAuthErrorCode
  | 'invalid_handle'
  | 'reserved_handle'
  | 'handle_unavailable'
  | 'invalid_display_name'
  | 'invalid_avatar_id'
  | 'invalid_company_name'
  | 'reserved_company_name'
  | 'invalid_sector'
  | 'invalid_capacity'
  | 'invalid_desk'
  | 'invalid_target'
  | 'invalid_reason'
  | 'invalid_invite_code'
  | 'invite_code_inactive'
  | 'invite_code_expired'
  | 'invite_code_exhausted'
  | 'invitation_expired'
  | 'invitation_not_found'
  | 'invitation_already_pending'
  | 'company_not_found'
  | 'company_full'
  | 'company_private'
  | 'company_not_joinable'
  | 'company_limit_reached'
  | 'already_member'
  | 'blocked_user'
  | 'stale_offer'
  | 'forbidden'
  | 'rate_limit_exceeded'
  | 'match_expired'
  | 'match_not_available'
  | 'departure_requires_governance'
  | 'idempotency_payload_mismatch'
  | 'invalid_message_code'
  | 'already_processed'
  | 'invalid_response'
  | 'timeout';

export interface MultiplayerProfile {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly preferredDesk: CooperativeDesk | 'any';
  readonly lifecycleStatus: MultiplayerLifecycleStatus;
  readonly moderationStatus: MultiplayerModerationStatus;
}

export interface PublicPlayerSummary {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly preferredDesk: CooperativeDesk | 'any';
}

export interface FriendEntry {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly since: string;
}

export interface FriendRequestEntry {
  readonly requestId: string;
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly createdAt: string;
}

export interface BlockedPlayerEntry {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly blockedAt: string;
}

export interface SocialOverview {
  readonly friends: readonly FriendEntry[];
  readonly incomingRequests: readonly FriendRequestEntry[];
  readonly outgoingRequests: readonly FriendRequestEntry[];
  readonly blockedPlayers: readonly BlockedPlayerEntry[];
}

export interface CompanySummary {
  readonly id: string;
  readonly name: string;
  readonly sectorId: CooperativeSectorId;
  readonly visibility: CompanyVisibility;
  readonly status: CompanyStatus;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly ownershipFinalized: boolean;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly myOwnershipBps: number;
  readonly myDesks: readonly CooperativeDesk[];
  readonly isFounder: boolean;
}

export interface DiscoverableCompany {
  readonly id: string;
  readonly name: string;
  readonly sectorId: CooperativeSectorId;
  readonly status: CompanyStatus;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly createdAt: string;
}

export interface CompanyMemberInfo {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly ownershipBps: number;
  readonly leadDesks: readonly CooperativeDesk[];
  readonly isFounder: boolean;
  readonly joinedAt: string;
}

export interface PendingCompanyInvitation {
  readonly id: string;
  readonly companyId: string;
  readonly companyName?: string;
  readonly sectorId?: CooperativeSectorId;
  readonly inviterHandle?: string;
  readonly inviteeId?: string;
  readonly inviteeHandle?: string;
  readonly memberCount?: number;
  readonly maxMembers?: number;
  readonly offeredOwnershipBps: number;
  readonly offeredDesks: readonly CooperativeDesk[];
  readonly expiresAt: string;
}

export interface InviteCodeSummary {
  readonly id: string;
  readonly codeHint: string;
  readonly maxUses: number;
  readonly usesCount: number;
  readonly status: 'active' | 'revoked' | 'exhausted' | 'expired';
  readonly expiresAt: string;
}

export interface CreatedInviteCode {
  readonly codeId: string;
  readonly inviteCode: string;
  readonly codeHint: string;
  readonly maxUses: number;
  readonly expiresAt: string;
}

export interface CompanyActivityItem {
  readonly id: string;
  readonly eventCode: ActivityEventCode;
  readonly actorHandle: string | null;
  readonly payload: Record<string, unknown>;
  readonly createdAt: string;
}

export interface CompanyStructuredMessageItem {
  readonly id: string;
  readonly senderId: string;
  readonly senderHandle: string;
  readonly messageCode: StructuredMessageCode;
  readonly createdAt: string;
}

export interface CompanyDashboard {
  readonly company: {
    readonly id: string;
    readonly name: string;
    readonly sectorId: CooperativeSectorId;
    readonly visibility: CompanyVisibility;
    readonly status: CompanyStatus;
    readonly memberCount: number;
    readonly maxMembers: number;
    readonly ownershipFinalized: boolean;
    readonly preferredLang: 'en' | 'es';
    readonly playStyle: PlayStyle;
    readonly createdBy: string;
    readonly operatingBalance: CanonicalMoneyString;
    readonly canManage: boolean;
  };
  readonly members: readonly CompanyMemberInfo[];
  readonly pendingInvitations: readonly PendingCompanyInvitation[];
  readonly activeInviteCodes: readonly InviteCodeSummary[];
  readonly activity: readonly CompanyActivityItem[];
  readonly messages: readonly CompanyStructuredMessageItem[];
}

export interface MyInvitationsOverview {
  readonly incoming: readonly PendingCompanyInvitation[];
  readonly outgoing: readonly PendingCompanyInvitation[];
}

export interface MatchmakingProposal {
  readonly companyId: string;
  readonly companyName: string;
  readonly sectorId: CooperativeSectorId;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly offeredOwnershipBps: number;
  readonly compatibilityScore: number;
}

export interface MatchmakingState {
  readonly active: boolean;
  readonly requestId?: string;
  readonly status?: 'searching' | 'proposal_available' | 'accepted' | 'cancelled' | 'expired';
  readonly expiresAt?: string;
  readonly proposal: MatchmakingProposal | null;
}

export interface CreateCompanyInput {
  readonly name: string;
  readonly sectorId: CooperativeSectorId;
  readonly visibility: CompanyVisibility;
  readonly maxMembers: 2 | 3 | 4;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly operationId: string;
}

export interface MatchmakingPreferences {
  readonly preferredSector: CooperativeSectorId | 'any';
  readonly preferredDesk: CooperativeDesk | 'any';
  readonly preferredSize: 2 | 3 | 4;
  readonly preferredLang: 'en' | 'es' | 'any';
  readonly playStyle: PlayStyle;
}

/** Explicitly marked snapshot — NEVER persisted into solo SQLite saves and NEVER authoritative client-side. */
export interface MultiplayerWalletSnapshot {
  readonly accountId: string;
  readonly balance: CanonicalMoneyString;
  readonly updatedAt: string;
  readonly syncedAtMs: number;
}

export interface MultiplayerOperationResult {
  readonly found: boolean;
  readonly commandName?: string;
  readonly status?: 'completed' | 'rejected';
  readonly txId?: string | null;
  readonly cacheAvailable?: boolean;
  readonly responseJson?: Record<string, unknown> | null;
}

export interface MultiplayerError {
  readonly code: MultiplayerErrorCode;
  readonly retryable: boolean;
}

export type MultiplayerResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: MultiplayerError };
