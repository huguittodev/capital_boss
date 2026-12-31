import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  ActivateCompanyResult,
  ActivationConsentResult,
  CompanyBusinessOverview,
  CompanyContractsOverview,
  CompanyDashboard,
  CompanySummary,
  CooperativeDesk,
  CooperativeSectorId,
  CreateCompanyInput,
  CreatedInviteCode,
  DiscoverableCompany,
  ExecutiveActionCode,
  ExecutiveActionResult,
  MatchmakingPreferences,
  MatchmakingState,
  MultiplayerError,
  MultiplayerOperationResult,
  MultiplayerProfile,
  MultiplayerResult,
  MultiplayerWalletSnapshot,
  MyInvitationsOverview,
  PlayStyle,
  ProposalType,
  PublicPlayerSummary,
  ReportReasonCode,
  SocialOverview,
  StructuredMessageCode,
} from '../contracts/types';
import {
  parseBusinessOverviewResponse,
  parseCompanyDashboardResponse,
  parseContractsResponse,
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

export function mapRpcError(err: unknown, httpStatusHint?: number): MultiplayerError {
  const rec = err && typeof err === 'object' ? (err as { message?: unknown; code?: unknown; status?: unknown }) : {};
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : '';
  const sqlCode = typeof rec.code === 'string' ? rec.code.toUpperCase() : '';
  const status =
    typeof httpStatusHint === 'number' && httpStatusHint > 0
      ? httpStatusHint
      : typeof rec.status === 'number' && rec.status > 0
        ? rec.status
        : undefined;
  const withStatus = (code: MultiplayerError['code'], retryable: boolean): MultiplayerError =>
    status !== undefined ? { code, retryable, httpStatus: status } : { code, retryable };

  if (msg.includes('unauthenticated') || msg.includes('jwt') || status === 401) {
    return withStatus('session_expired', false);
  }
  if (sqlCode === '42501' || msg.includes('permission denied') || status === 403) {
    return withStatus('forbidden', false);
  }
  if (msg.includes('staging_access_denied')) return withStatus('staging_access_denied', false);
  if (msg.includes('account_restricted')) return withStatus('account_restricted', false);
  if (msg.includes('reserved_handle')) return withStatus('reserved_handle', false);
  if (msg.includes('handle_unavailable') || msg.includes('duplicate')) {
    return withStatus('handle_unavailable', false);
  }
  if (msg.includes('invalid_handle')) return withStatus('invalid_handle', false);
  if (msg.includes('invalid_display_name')) return withStatus('invalid_display_name', false);
  if (msg.includes('invalid_avatar_id')) return withStatus('invalid_avatar_id', false);
  if (msg.includes('reserved_company_name')) return withStatus('reserved_company_name', false);
  if (msg.includes('invalid_company_name')) return withStatus('invalid_company_name', false);
  if (msg.includes('invalid_sector')) return withStatus('invalid_sector', false);
  if (msg.includes('invalid_capacity')) return withStatus('invalid_capacity', false);
  if (msg.includes('invalid_desk')) return withStatus('invalid_desk', false);
  if (msg.includes('invalid_target')) return withStatus('invalid_target', false);
  if (msg.includes('invalid_reason')) return withStatus('invalid_reason', false);
  if (msg.includes('invalid_invite_code')) return withStatus('invalid_invite_code', false);
  if (msg.includes('invite_code_inactive')) return withStatus('invite_code_inactive', false);
  if (msg.includes('invite_code_expired')) return withStatus('invite_code_expired', false);
  if (msg.includes('invite_code_exhausted')) return withStatus('invite_code_exhausted', false);
  if (msg.includes('invitation_expired')) return withStatus('invitation_expired', false);
  if (msg.includes('invitation_already_pending')) {
    return withStatus('invitation_already_pending', false);
  }
  if (msg.includes('invitation_not_found')) return withStatus('invitation_not_found', false);
  if (msg.includes('company_full')) return withStatus('company_full', false);
  if (msg.includes('company_private')) return withStatus('company_private', false);
  if (msg.includes('company_not_joinable')) return withStatus('company_not_joinable', false);
  if (msg.includes('company_limit_reached')) return withStatus('company_limit_reached', false);
  if (msg.includes('company_not_found')) return withStatus('company_not_found', false);
  if (msg.includes('already_member')) return withStatus('already_member', false);
  if (msg.includes('blocked_user')) return withStatus('blocked_user', false);
  if (msg.includes('stale_offer')) return withStatus('stale_offer', false);
  if (msg.includes('rate_limit_exceeded') || status === 429) return withStatus('rate_limit_exceeded', true);
  if (msg.includes('match_expired')) return withStatus('match_expired', false);
  if (msg.includes('match_not_available')) return withStatus('match_not_available', false);
  if (msg.includes('departure_requires_governance')) {
    return withStatus('departure_requires_governance', false);
  }
  if (msg.includes('idempotency_payload_mismatch')) {
    return withStatus('idempotency_payload_mismatch', false);
  }
  if (msg.includes('invalid_message_code')) return withStatus('invalid_message_code', false);
  if (msg.includes('company_not_ready')) return withStatus('company_not_ready', false);
  if (msg.includes('company_not_active')) return withStatus('company_not_active', false);
  if (msg.includes('invalid_operation_id')) return withStatus('invalid_operation_id', false);
  if (msg.includes('ownership_invariant_violation')) return withStatus('ownership_invariant_violation', false);
  if (msg.includes('activation_consent_incomplete')) return withStatus('activation_consent_incomplete', false);
  if (msg.includes('unknown_action_code')) return withStatus('unknown_action_code', false);
  if (msg.includes('level_too_low')) return withStatus('level_too_low', false);
  if (msg.includes('max_level_reached')) return withStatus('max_level_reached', false);
  if (msg.includes('campaign_already_active')) return withStatus('campaign_already_active', false);
  if (msg.includes('action_on_cooldown')) return withStatus('action_on_cooldown', false);
  if (msg.includes('department_budget_exceeded')) return withStatus('department_budget_exceeded', false);
  if (msg.includes('insufficient_funds')) return withStatus('insufficient_funds', false);
  if (msg.includes('invalid_amount')) return withStatus('invalid_amount', false);
  if (msg.includes('contract_cooldown_active')) return withStatus('contract_cooldown_active', false);
  if (msg.includes('contract_already_active')) return withStatus('contract_already_active', false);
  if (msg.includes('contract_not_found')) return withStatus('contract_not_found', false);
  if (msg.includes('contract_not_available')) return withStatus('contract_not_available', false);
  if (msg.includes('contract_not_active')) return withStatus('contract_not_active', false);
  if (msg.includes('contract_expired')) return withStatus('contract_expired', false);
  if (msg.includes('contract_daily_cap_reached')) return withStatus('contract_daily_cap_reached', false);
  if (msg.includes('contract_requirements_not_met')) return withStatus('contract_requirements_not_met', false);
  if (msg.includes('invalid_proposal_type')) return withStatus('invalid_proposal_type', false);
  if (msg.includes('proposal_not_found')) return withStatus('proposal_not_found', false);
  if (msg.includes('proposal_not_open')) return withStatus('proposal_not_open', false);
  if (msg.includes('proposal_not_executable')) return withStatus('proposal_not_executable', false);
  if (msg.includes('proposal_expired')) return withStatus('proposal_expired', false);
  if (msg.includes('already_voted')) return withStatus('already_voted', false);
  if (msg.includes('insufficient_distributable_earnings')) {
    return withStatus('insufficient_distributable_earnings', false);
  }
  if (msg.includes('member_not_found')) return withStatus('member_not_found', false);
  if (msg.includes('already_processed')) return withStatus('already_processed', false);
  if (msg.includes('invalid_response')) return withStatus('invalid_response', false);
  if (msg.includes('timeout') || msg.includes('abort')) return withStatus('timeout', true);
  if (msg.includes('network') || msg.includes('fetch')) {
    return withStatus('network_unavailable', true);
  }
  return withStatus('backend_unavailable', true);
}

const READ_RETRY_DELAYS_MS = [250, 600] as const;

export async function withReadRetry<T>(
  fn: () => Promise<MultiplayerResult<T>>,
  delaysMs: readonly number[] = READ_RETRY_DELAYS_MS,
): Promise<MultiplayerResult<T>> {
  let attempt = 0;
  while (true) {
    const res = await fn();
    if (res.ok) return res;
    const isTransient = res.error.code === 'network_unavailable' || res.error.code === 'timeout';
    if (!isTransient || attempt >= delaysMs.length) {
      return res;
    }
    const baseDelay = delaysMs[attempt] ?? 500;
    const jitter = Math.floor(Math.random() * 120);
    await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
    attempt += 1;
  }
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

  // Phase 2.3 Cooperative Business Engine
  getCompanyBusinessOverview(companyId: string): Promise<MultiplayerResult<CompanyBusinessOverview>>;
  acceptActivationConsent(companyId: string): Promise<MultiplayerResult<ActivationConsentResult>>;
  activateCompany(companyId: string, operationId: string): Promise<MultiplayerResult<ActivateCompanyResult>>;
  executeExecutiveAction(companyId: string, actionCode: ExecutiveActionCode, operationId: string): Promise<MultiplayerResult<ExecutiveActionResult>>;
  setDepartmentBudgets(companyId: string, opsBudget: string, mktBudget: string, ceoBudget: string, operationId: string): Promise<MultiplayerResult<{ budgetOps: string; budgetMkt: string; budgetCeo: string }>>;
  getCompanyContracts(companyId: string): Promise<MultiplayerResult<CompanyContractsOverview>>;
  acceptContract(companyId: string, contractId: string, operationId: string): Promise<MultiplayerResult<{ contractId: string; status: string }>>;
  claimContractReward(companyId: string, contractId: string, operationId: string): Promise<MultiplayerResult<{ contractId: string; rewardAmount: string; companyXp: number; companyLevel: number }>>;
  cancelContract(companyId: string, contractId: string): Promise<MultiplayerResult<{ contractId: string; status: string }>>;
  createProposal(companyId: string, proposalType: ProposalType, payload: Record<string, unknown>, operationId: string): Promise<MultiplayerResult<{ proposalId: string; status: string; requiredBps: number; requiredVoters: number }>>;
  voteProposal(proposalId: string, approve: boolean): Promise<MultiplayerResult<{ proposalId: string; status: string; yesBps: number; yesVoters: number }>>;
  executeProposal(proposalId: string, operationId: string): Promise<MultiplayerResult<{ proposalId: string; proposalType: string; status: string; txId: string | null }>>;
}

export function createMultiplayerApi(client: SupabaseClient): MultiplayerApi {
  return {
    getOwnProfile(userId) {
      return withReadRetry(async () => {
        try {
          const res = await withTimeout(
            client
              .from('profiles')
              .select('id, handle, display_name, avatar_id, preferred_lang, play_style, preferred_desk, lifecycle_status, moderation_status')
              .eq('id', userId)
              .maybeSingle(),
          );
          if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
          if (!res.data) return { ok: true, data: null };
          const parsed = parseProfileResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return { ok: false, error: mapRpcError(err) };
        }
      });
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const parsed = parseProfileResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    getOwnWallet() {
      return withReadRetry(async () => {
        try {
          const res = await withTimeout(client.rpc('rpc_get_my_wallet'));
          if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
          const parsed = parseWalletSnapshotResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return { ok: false, error: mapRpcError(err) };
        }
      });
    },

    async getOperationResult(operationId) {
      try {
        const res = await withTimeout(client.rpc('rpc_get_operation_result', { p_operation_id: operationId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const parsed = parsePlayerSearchResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getSocialOverview() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_social_overview'));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const parsed = parseSocialOverviewResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async sendFriendRequest(targetUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_send_friend_request', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async removeFriend(friendUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_remove_friend', { p_friend_user_id: friendUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        return { ok: true, data: { removed: Boolean(raw?.removed) } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async blockPlayer(targetUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_block_player', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        return { ok: true, data: { blockedId: targetUserId } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async unblockPlayer(targetUserId) {
      try {
        const res = await withTimeout(client.rpc('rpc_unblock_player', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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

    getMyCompanies() {
      return withReadRetry(async () => {
        try {
          const res = await withTimeout(client.rpc('rpc_get_my_companies'));
          if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
          const parsed = parseMyCompaniesResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return { ok: false, error: mapRpcError(err) };
        }
      });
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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

    getCompanyDashboard(companyId) {
      return withReadRetry(async () => {
        try {
          const res = await withTimeout(
            client.rpc('rpc_get_company_dashboard', { p_company_id: companyId }),
          );
          if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
          const parsed = parseCompanyDashboardResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return { ok: false, error: mapRpcError(err) };
        }
      });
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const parsed = parseMatchmakingResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getMatchmakingStatus() {
      try {
        const res = await withTimeout(client.rpc('rpc_get_matchmaking_status'));
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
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
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.message_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { messageId: raw.message_id } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getCompanyBusinessOverview(companyId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_get_company_business_overview', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const parsed = parseBusinessOverviewResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async acceptActivationConsent(companyId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_accept_activation_consent', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.fingerprint !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            fingerprint: raw.fingerprint,
            acceptedCount: typeof raw.accepted_count === 'number' ? raw.accepted_count : 0,
            requiredCount: typeof raw.required_count === 'number' ? raw.required_count : 0,
            unanimousReady: Boolean(raw.unanimous_ready),
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async activateCompany(companyId, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_activate_company', {
            p_company_id: companyId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            companyId: raw.company_id,
            status: raw.status === 'active' ? 'active' : 'ready',
            ownershipFinalized: Boolean(raw.ownership_finalized),
            operatingFunded: typeof raw.operating_funded === 'string' ? raw.operating_funded : '0.00',
            restrictedFunded: typeof raw.restricted_funded === 'string' ? raw.restricted_funded : '0.00',
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async executeExecutiveAction(companyId, actionCode, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_execute_executive_action', {
            p_company_id: companyId,
            p_action_code: actionCode,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.action_code !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
            actionCode: raw.action_code as ExecutiveActionCode,
            costCharged: typeof raw.cost_charged === 'string' ? raw.cost_charged : '0.00',
            settledBeforeAction: typeof raw.settled_before_action === 'string' ? raw.settled_before_action : '0.00',
            operatingBalance: typeof raw.operating_balance === 'string' ? raw.operating_balance : '0.00',
            companyXp: typeof raw.company_xp === 'number' ? raw.company_xp : 0,
            companyLevel: typeof raw.company_level === 'number' ? raw.company_level : 1,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async setDepartmentBudgets(companyId, opsBudget, mktBudget, ceoBudget, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_set_department_budgets', {
            p_company_id: companyId,
            p_ops_budget: opsBudget,
            p_mkt_budget: mktBudget,
            p_ceo_budget: ceoBudget,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw) return { ok: false, error: { code: 'invalid_response', retryable: false } };
        return {
          ok: true,
          data: {
            budgetOps: typeof raw.budget_ops === 'string' ? raw.budget_ops : '0.00',
            budgetMkt: typeof raw.budget_mkt === 'string' ? raw.budget_mkt : '0.00',
            budgetCeo: typeof raw.budget_ceo === 'string' ? raw.budget_ceo : '0.00',
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getCompanyContracts(companyId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_get_company_contracts', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const parsed = parseContractsResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async acceptContract(companyId, contractId, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_accept_contract', {
            p_company_id: companyId,
            p_contract_id: contractId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.contract_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: { contractId: raw.contract_id, status: typeof raw.status === 'string' ? raw.status : 'accepted' },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async claimContractReward(companyId, contractId, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_claim_contract_reward', {
            p_company_id: companyId,
            p_contract_id: contractId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.contract_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            contractId: raw.contract_id,
            rewardAmount: typeof raw.reward_amount === 'string' ? raw.reward_amount : '0.00',
            companyXp: typeof raw.company_xp === 'number' ? raw.company_xp : 0,
            companyLevel: typeof raw.company_level === 'number' ? raw.company_level : 1,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async cancelContract(companyId, contractId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_cancel_contract', {
            p_company_id: companyId,
            p_contract_id: contractId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.contract_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: { contractId: raw.contract_id, status: typeof raw.status === 'string' ? raw.status : 'cancelled' },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async createProposal(companyId, proposalType, payload, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_create_proposal', {
            p_company_id: companyId,
            p_proposal_type: proposalType,
            p_payload: payload,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.proposal_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            proposalId: raw.proposal_id,
            status: typeof raw.status === 'string' ? raw.status : 'open',
            requiredBps: typeof raw.required_bps === 'number' ? raw.required_bps : 6000,
            requiredVoters: typeof raw.required_voters === 'number' ? raw.required_voters : 2,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async voteProposal(proposalId, approve) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_vote_proposal', {
            p_proposal_id: proposalId,
            p_approve: approve,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.proposal_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            proposalId: raw.proposal_id,
            status: typeof raw.status === 'string' ? raw.status : 'open',
            yesBps: typeof raw.yes_bps === 'number' ? raw.yes_bps : 0,
            yesVoters: typeof raw.yes_voters === 'number' ? raw.yes_voters : 0,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async executeProposal(proposalId, operationId) {
      try {
        const res = await withTimeout(
          client.rpc('rpc_execute_proposal', {
            p_proposal_id: proposalId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error, res.status) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.proposal_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            proposalId: raw.proposal_id,
            proposalType: typeof raw.proposal_type === 'string' ? raw.proposal_type : '',
            status: typeof raw.status === 'string' ? raw.status : 'executed',
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },
  };
}
