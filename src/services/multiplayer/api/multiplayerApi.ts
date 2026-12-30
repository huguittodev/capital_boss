import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  CompanyDashboard,
  CompanySummary,
  CooperativeDesk,
  CooperativeSectorId,
  CreateCompanyInput,
  CreatedInviteCode,
  DiscoverableCompany,
  MatchmakingPreferences,
  MatchmakingState,
  MultiplayerError,
  MultiplayerOperationResult,
  MultiplayerProfile,
  MultiplayerResult,
  MultiplayerWalletSnapshot,
  MyInvitationsOverview,
  PlayStyle,
  PublicPlayerSummary,
  ReportReasonCode,
  SocialOverview,
  StructuredMessageCode,
} from '../contracts/types';
import {
  parseCompanyDashboardResponse,
  parseDiscoverCompaniesResponse,
  parseMatchmakingResponse,
  parseMyCompaniesResponse,
  parseMyInvitationsResponse,
  parsePlayerSearchResponse,
  parseProfileResponse,
  parseSocialOverviewResponse,
  parseWalletSnapshotResponse,
  validateCompanyNameInput,
  validateDisplayNameInput,
  validateHandleInput,
  validateInviteCodeInput,
} from '../contracts/validation';

const DEFAULT_TIMEOUT_MS = 10_000;

export function mapRpcError(err: unknown): MultiplayerError {
  const msg =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message.toLowerCase()
      : '';

  if (msg.includes('unauthenticated') || msg.includes('jwt')) {
    return { code: 'session_expired', retryable: false };
  }
  if (msg.includes('account_restricted')) return { code: 'account_restricted', retryable: false };
  if (msg.includes('reserved_handle')) return { code: 'reserved_handle', retryable: false };
  if (msg.includes('handle_unavailable') || msg.includes('duplicate')) {
    return { code: 'handle_unavailable', retryable: false };
  }
  if (msg.includes('invalid_handle')) return { code: 'invalid_handle', retryable: false };
  if (msg.includes('invalid_display_name')) return { code: 'invalid_display_name', retryable: false };
  if (msg.includes('invalid_avatar_id')) return { code: 'invalid_avatar_id', retryable: false };
  if (msg.includes('reserved_company_name')) return { code: 'reserved_company_name', retryable: false };
  if (msg.includes('invalid_company_name')) return { code: 'invalid_company_name', retryable: false };
  if (msg.includes('invalid_sector')) return { code: 'invalid_sector', retryable: false };
  if (msg.includes('invalid_capacity')) return { code: 'invalid_capacity', retryable: false };
  if (msg.includes('invalid_desk')) return { code: 'invalid_desk', retryable: false };
  if (msg.includes('invalid_target')) return { code: 'invalid_target', retryable: false };
  if (msg.includes('invalid_reason')) return { code: 'invalid_reason', retryable: false };
  if (msg.includes('invalid_invite_code')) return { code: 'invalid_invite_code', retryable: false };
  if (msg.includes('invite_code_inactive')) return { code: 'invite_code_inactive', retryable: false };
  if (msg.includes('invite_code_expired')) return { code: 'invite_code_expired', retryable: false };
  if (msg.includes('invite_code_exhausted')) return { code: 'invite_code_exhausted', retryable: false };
  if (msg.includes('invitation_expired')) return { code: 'invitation_expired', retryable: false };
  if (msg.includes('invitation_already_pending')) {
    return { code: 'invitation_already_pending', retryable: false };
  }
  if (msg.includes('invitation_not_found')) return { code: 'invitation_not_found', retryable: false };
  if (msg.includes('company_full')) return { code: 'company_full', retryable: false };
  if (msg.includes('company_private')) return { code: 'company_private', retryable: false };
  if (msg.includes('company_not_joinable')) return { code: 'company_not_joinable', retryable: false };
  if (msg.includes('company_limit_reached')) return { code: 'company_limit_reached', retryable: false };
  if (msg.includes('company_not_found')) return { code: 'company_not_found', retryable: false };
  if (msg.includes('already_member')) return { code: 'already_member', retryable: false };
  if (msg.includes('blocked_user')) return { code: 'blocked_user', retryable: false };
  if (msg.includes('stale_offer')) return { code: 'stale_offer', retryable: false };
  if (msg.includes('rate_limit_exceeded')) return { code: 'rate_limit_exceeded', retryable: true };
  if (msg.includes('match_expired')) return { code: 'match_expired', retryable: false };
  if (msg.includes('match_not_available')) return { code: 'match_not_available', retryable: false };
  if (msg.includes('departure_requires_governance')) {
    return { code: 'departure_requires_governance', retryable: false };
  }
  if (msg.includes('idempotency_payload_mismatch')) {
    return { code: 'idempotency_payload_mismatch', retryable: false };
  }
  if (msg.includes('invalid_message_code')) return { code: 'invalid_message_code', retryable: false };
  if (msg.includes('forbidden')) return { code: 'forbidden', retryable: false };
  if (msg.includes('timeout') || msg.includes('abort')) return { code: 'timeout', retryable: true };
  if (msg.includes('network') || msg.includes('fetch')) {
    return { code: 'network_unavailable', retryable: true };
  }
  return { code: 'backend_unavailable', retryable: true };
}

async function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export interface MultiplayerApi {
  getOwnProfile(userId: string): Promise<MultiplayerResult<MultiplayerProfile | null>>;
  provisionProfile(handle: string, displayName: string, lang: 'en' | 'es'): Promise<MultiplayerResult<MultiplayerProfile>>;
  updateProfile(displayName: string, avatarId: string, lang: 'en' | 'es'): Promise<MultiplayerResult<MultiplayerProfile>>;
  getOwnWallet(): Promise<MultiplayerResult<MultiplayerWalletSnapshot>>;
  getOperationResult(operationId: string): Promise<MultiplayerResult<MultiplayerOperationResult>>;
  requestAccountDeletion(): Promise<MultiplayerResult<{ lifecycleStatus: string; pendingCompanyDeparture: boolean }>>;

  // Social
  searchPlayers(query: string, limit?: number): Promise<MultiplayerResult<PublicPlayerSummary[]>>;
  getSocialOverview(): Promise<MultiplayerResult<SocialOverview>>;
  sendFriendRequest(targetUserId: string): Promise<MultiplayerResult<{ status: string; requestId?: string; autoAccepted?: boolean }>>;
  respondFriendRequest(requestId: string, accept: boolean): Promise<MultiplayerResult<{ status: string }>>;
  cancelFriendRequest(requestId: string): Promise<MultiplayerResult<{ status: string }>>;
  removeFriend(friendUserId: string): Promise<MultiplayerResult<{ removed: boolean }>>;
  blockPlayer(targetUserId: string): Promise<MultiplayerResult<{ blockedId: string }>>;
  unblockPlayer(targetUserId: string): Promise<MultiplayerResult<{ unblockedId: string }>>;
  reportContent(targetKind: 'profile' | 'company', targetId: string, reasonCode: ReportReasonCode): Promise<MultiplayerResult<{ reported: boolean }>>;

  // Companies
  createCompany(input: CreateCompanyInput): Promise<MultiplayerResult<{ companyId: string; alreadyProcessed?: boolean }>>;
  getMyCompanies(): Promise<MultiplayerResult<CompanySummary[]>>;
  discoverCompanies(sector?: CooperativeSectorId | 'any', lang?: 'en' | 'es' | 'any', playStyle?: PlayStyle | 'any', limit?: number): Promise<MultiplayerResult<DiscoverableCompany[]>>;
  joinPublicCompany(companyId: string, operationId: string): Promise<MultiplayerResult<{ companyId: string; memberCount: number }>>;
  getCompanyDashboard(companyId: string): Promise<MultiplayerResult<CompanyDashboard>>;
  assignCompanyDesks(companyId: string, targetUserId: string, desks: readonly CooperativeDesk[]): Promise<MultiplayerResult<{ leadDesks: readonly CooperativeDesk[] }>>;
  updateCompanyRecruiting(companyId: string, visibility: 'private' | 'public', lang: 'en' | 'es', playStyle: PlayStyle): Promise<MultiplayerResult<{ ok: true }>>;
  leaveRecruitingCompany(companyId: string): Promise<MultiplayerResult<{ companyStatus: string; memberCount: number }>>;

  // Invitations & Codes
  getMyInvitations(): Promise<MultiplayerResult<MyInvitationsOverview>>;
  sendCompanyInvitation(companyId: string, inviteeId: string, offeredDesks?: readonly CooperativeDesk[]): Promise<MultiplayerResult<{ invitationId: string }>>;
  cancelCompanyInvitation(invitationId: string): Promise<MultiplayerResult<{ status: string }>>;
  respondCompanyInvitation(invitationId: string, accept: boolean, operationId: string): Promise<MultiplayerResult<{ status: string; companyId?: string }>>;
  createInviteCode(companyId: string, maxUses?: 1 | 2 | 3): Promise<MultiplayerResult<CreatedInviteCode>>;
  revokeInviteCode(codeId: string): Promise<MultiplayerResult<{ status: string }>>;
  redeemInviteCode(code: string, operationId: string): Promise<MultiplayerResult<{ companyId: string }>>;

  // Matchmaking
  startMatchmaking(prefs: MatchmakingPreferences): Promise<MultiplayerResult<MatchmakingState>>;
  getMatchmakingStatus(): Promise<MultiplayerResult<MatchmakingState>>;
  acceptMatchmakingProposal(requestId: string, operationId: string): Promise<MultiplayerResult<{ companyId: string }>>;
  cancelMatchmaking(requestId: string): Promise<MultiplayerResult<{ status: string }>>;

  // Structured communication
  sendStructuredMessage(companyId: string, messageCode: StructuredMessageCode): Promise<MultiplayerResult<{ messageId: string }>>;
}

export function createMultiplayerApi(client: SupabaseClient): MultiplayerApi {
  return {
    async getOwnProfile(userId) {
      try {
        const res = await withTimeout(
          client
            .from('profiles')
            .select('id, handle, display_name, avatar_id, preferred_lang, play_style, preferred_desk, lifecycle_status, moderation_status')
            .eq('id', userId)
            .maybeSingle(),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        if (!res.data) return { ok: true, data: null };
        const parsed = parseProfileResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async provisionProfile(handle, displayName, lang) {
      const h = validateHandleInput(handle);
      if (!h.ok) return { ok: false, error: { code: h.reason, retryable: false } };
      if (!validateDisplayNameInput(displayName)) {
        return { ok: false, error: { code: 'invalid_display_name', retryable: false } };
      }
      try {
        const res = await withTimeout(
          client.rpc('rpc_provision_profile', {
            p_handle: h.normalized,
            p_display_name: displayName.trim(),
            p_preferred_lang: lang,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseProfileResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async updateProfile(displayName, avatarId, lang) {
      if (!validateDisplayNameInput(displayName)) {
        return { ok: false, error: { code: 'invalid_display_name', retryable: false } };
      }
      try {
        const res = await withTimeout(
          client.rpc('rpc_update_profile', {
            p_display_name: displayName.trim(),
            p_avatar_id: avatarId,
            p_preferred_lang: lang,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseProfileResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getOwnWallet() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_my_wallet'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseWalletSnapshotResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getOperationResult(operationId) {
      try {
        const res = await withTimeout(client.rpc('rpc_get_operation_result', { p_operation_id: operationId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.found !== 'boolean') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            found: raw.found,
            commandName: typeof raw.command_name === 'string' ? raw.command_name : undefined,
            status: raw.status === 'completed' || raw.status === 'rejected' ? raw.status : undefined,
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
            cacheAvailable: Boolean(raw.cache_available),
            responseJson:
              raw.response_json && typeof raw.response_json === 'object'
                ? (raw.response_json as Record<string, unknown>)
                : null,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async requestAccountDeletion() {
      try {
        const res = await withTimeout(client.rpc('rpc_request_account_deletion'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        return {
          ok: true,
          data: {
            lifecycleStatus:
              raw && typeof raw.lifecycle_status === 'string' ? raw.lifecycle_status : 'deletion_requested',
            pendingCompanyDeparture: Boolean(raw?.pending_company_departure),
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async searchPlayers(query, limit = 10) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_search_players', { p_query: query.trim(), p_limit: limit }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parsePlayerSearchResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getSocialOverview() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_social_overview'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseSocialOverviewResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async sendFriendRequest(targetUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_send_friend_request', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.status !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            status: raw.status,
            requestId: typeof raw.request_id === 'string' ? raw.request_id : undefined,
            autoAccepted: Boolean(raw.auto_accepted),
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async respondFriendRequest(requestId, accept) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_respond_friend_request', { p_request_id: requestId, p_accept: accept }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.status !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { status: raw.status } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async cancelFriendRequest(requestId) {
      try {
        const res = await withTimeout(client.rpc('rpc_cancel_friend_request', { p_request_id: requestId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async removeFriend(friendUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_remove_friend', { p_friend_user_id: friendUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        return { ok: true, data: { removed: Boolean(raw?.removed) } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async blockPlayer(targetUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_block_player', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { blockedId: targetUserId } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async unblockPlayer(targetUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_unblock_player', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { unblockedId: targetUserId } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async reportContent(targetKind, targetId, reasonCode) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_report_content', {
            p_target_kind: targetKind,
            p_target_id: targetId,
            p_reason_code: reasonCode,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { reported: true } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async createCompany(input) {
      const check = validateCompanyNameInput(input.name);
      if (!check.ok) return { ok: false, error: { code: check.reason, retryable: false } };
      try {
        const res = await withTimeout(
          client.rpc('rpc_create_company', {
            p_name: check.cleaned,
            p_sector_id: input.sectorId,
            p_visibility: input.visibility,
            p_max_members: input.maxMembers,
            p_preferred_lang: input.preferredLang,
            p_play_style: input.playStyle,
            p_operation_id: input.operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw) return { ok: false, error: { code: 'invalid_response', retryable: false } };
        if (raw.already_processed === true) {
          return { ok: true, data: { companyId: '', alreadyProcessed: true } };
        }
        if (typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { companyId: raw.company_id } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getMyCompanies() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_my_companies'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseMyCompaniesResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async discoverCompanies(sector = 'any', lang = 'any', playStyle = 'any', limit = 15) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_discover_companies', {
            p_sector_id: sector,
            p_preferred_lang: lang,
            p_play_style: playStyle,
            p_limit: limit,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseDiscoverCompaniesResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async joinPublicCompany(companyId, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_join_company_slot', { p_company_id: companyId, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            companyId: raw.company_id,
            memberCount: typeof raw.member_count === 'number' ? raw.member_count : 0,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getCompanyDashboard(companyId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_get_company_dashboard', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseCompanyDashboardResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async assignCompanyDesks(companyId, targetUserId, desks) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_assign_company_desks', {
            p_company_id: companyId,
            p_target_user_id: targetUserId,
            p_desks: [...desks],
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { leadDesks: desks } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async updateCompanyRecruiting(companyId, visibility, lang, playStyle) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_update_company_recruiting', {
            p_company_id: companyId,
            p_visibility: visibility,
            p_preferred_lang: lang,
            p_play_style: playStyle,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { ok: true } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async leaveRecruitingCompany(companyId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_leave_recruiting_company', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        return {
          ok: true,
          data: {
            companyStatus: typeof raw?.company_status === 'string' ? raw.company_status : 'recruiting',
            memberCount: typeof raw?.member_count === 'number' ? raw.member_count : 0,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getMyInvitations() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_my_invitations'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseMyInvitationsResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async sendCompanyInvitation(companyId, inviteeId, offeredDesks = []) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_send_company_invitation', {
            p_company_id: companyId,
            p_invitee_id: inviteeId,
            p_offered_desks: [...offeredDesks],
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.invitation_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { invitationId: raw.invitation_id } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async cancelCompanyInvitation(invitationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_cancel_company_invitation', { p_invitation_id: invitationId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async respondCompanyInvitation(invitationId, accept, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_respond_company_invitation', {
            p_invitation_id: invitationId,
            p_accept: accept,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        return {
          ok: true,
          data: {
            status: typeof raw?.status === 'string' ? raw.status : accept ? 'accepted' : 'declined',
            companyId: typeof raw?.company_id === 'string' ? raw.company_id : undefined,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async createInviteCode(companyId, maxUses = 1) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_create_company_invite_code', {
            p_company_id: companyId,
            p_max_uses: maxUses,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (
          !raw ||
          typeof raw.code_id !== 'string' ||
          typeof raw.invite_code !== 'string' ||
          typeof raw.code_hint !== 'string'
        ) {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            codeId: raw.code_id,
            inviteCode: raw.invite_code,
            codeHint: raw.code_hint,
            maxUses: typeof raw.max_uses === 'number' ? raw.max_uses : maxUses,
            expiresAt: typeof raw.expires_at === 'string' ? raw.expires_at : '',
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async revokeInviteCode(codeId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_revoke_company_invite_code', { p_code_id: codeId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { status: 'revoked' } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async redeemInviteCode(code, operationId) {
      const check = validateInviteCodeInput(code);
      if (!check.ok) return { ok: false, error: { code: 'invalid_invite_code', retryable: false } };
      try {
        const res = await withTimeout(
          client.rpc('rpc_redeem_company_invite_code', {
            p_code: check.normalized,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { companyId: raw.company_id } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async startMatchmaking(prefs) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_start_matchmaking', {
            p_preferred_sector: prefs.preferredSector,
            p_preferred_desk: prefs.preferredDesk,
            p_preferred_size: prefs.preferredSize,
            p_preferred_lang: prefs.preferredLang,
            p_play_style: prefs.playStyle,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseMatchmakingResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getMatchmakingStatus() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_matchmaking_status'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseMatchmakingResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async acceptMatchmakingProposal(requestId, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_accept_matchmaking_proposal', {
            p_request_id: requestId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { companyId: raw.company_id } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async cancelMatchmaking(requestId) {
      try {
        const res = await withTimeout(client.rpc('rpc_cancel_matchmaking', { p_request_id: requestId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async sendStructuredMessage(companyId, messageCode) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_send_structured_message', {
            p_company_id: companyId,
            p_message_code: messageCode,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.message_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { messageId: raw.message_id } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },
  };
}
