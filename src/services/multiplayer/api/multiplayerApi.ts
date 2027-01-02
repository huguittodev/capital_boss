import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  ActivateCompanyResult,
  ActivationConsentResult,
  ClaimBackupGigResult,
  CompanyBusinessOverview,
  CompanyCapitalBridgeStatus,
  CompanyContractsOverview,
  CompanyDashboard,
  CompanyGovernanceMode,
  CompanySummary,
  ContributeSoloCapitalResult,
  CoopDividendBridgeReceipt,
  CoopSeedFundingStatus,
  CooperativeDesk,
  CooperativeSectorId,
  CreateCompanyInput,
  CreatedInviteCode,
  DiscoverableCompany,
  ExecutiveActionCode,
  ExecutiveActionResult,
  FundCoopWalletFromSoloResult,
  MaritimeOverview,
  MaritimeRegionId,
  MaritimeShipClass,
  MatchmakingPreferences,
  MatchmakingState,
  MemberSpecialtyItem,
  MultiplayerError,
  MultiplayerOperationResult,
  MultiplayerProfile,
  MultiplayerResult,
  MultiplayerWalletSnapshot,
  MyInvitationsOverview,
  PartnerSpecialty,
  PlayStyle,
  ProposalType,
  PublicPlayerSummary,
  ReportReasonCode,
  SocialOverview,
  StartBackupGigResult,
  StarterWorkOrderState,
  StructuredMessageCode,
  SyncMyCoopEarningsResult,
  WithdrawCoopToSoloResult,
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
  parseStarterOrderResponse,
  parseSyncEarningsResponse,
  parseWalletSnapshotResponse,
  validateCompanyNameInput,
  validateDisplayNameInput,
  validateHandleInput,
  validateInviteCodeInput,
} from '../contracts/validation';

const DEFAULT_TIMEOUT_MS = 10_000;
const SQL_STATE_RE = /^[A-Z0-9]{5}$/;
const CORRELATION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export interface RpcDiagnosticMeta {
  readonly operation?: string;
  readonly durationMs?: number;
  readonly correlationId?: string;
}

function sanitizeSqlState(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase();
  return SQL_STATE_RE.test(upper) ? upper : undefined;
}

function sanitizeCorrelationId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return CORRELATION_ID_RE.test(trimmed) ? trimmed : undefined;
}

function isDevDiagEnabled(): boolean {
  if (typeof __DEV__ !== 'undefined' && __DEV__) return true;
  if (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_APP_ENV === 'development') return true;
  return false;
}

export function formatRpcErrorDiagnostic(error: MultiplayerError): string {
  const parts: string[] = [];
  if (error.operation && /^[a-zA-Z0-9_.-]{1,64}$/.test(error.operation)) parts.push(error.operation);
  parts.push(error.code);
  if (typeof error.httpStatus === 'number' && error.httpStatus > 0) parts.push(`HTTP ${error.httpStatus}`);
  if (error.sqlState && SQL_STATE_RE.test(error.sqlState)) parts.push(`SQL ${error.sqlState}`);
  if (typeof error.durationMs === 'number' && error.durationMs >= 0) parts.push(`${Math.round(error.durationMs)}ms`);
  if (error.correlationId && CORRELATION_ID_RE.test(error.correlationId)) {
    parts.push(`ref:${error.correlationId.slice(0, 8)}`);
  }
  return parts.join(' · ');
}

export function mapRpcError(
  err: unknown,
  httpStatusHint?: number,
  meta?: RpcDiagnosticMeta,
): MultiplayerError {
  const rec = err && typeof err === 'object' ? (err as { message?: unknown; code?: unknown; status?: unknown }) : {};
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : '';
  const sqlState = sanitizeSqlState(rec.code);
  const status =
    typeof httpStatusHint === 'number' && httpStatusHint > 0
      ? httpStatusHint
      : typeof rec.status === 'number' && rec.status > 0
        ? rec.status
        : undefined;
  const safeOp =
    meta?.operation && /^[a-zA-Z0-9_.-]{1,64}$/.test(meta.operation) ? meta.operation : undefined;
  const safeDuration =
    typeof meta?.durationMs === 'number' && Number.isFinite(meta.durationMs) && meta.durationMs >= 0
      ? Math.round(meta.durationMs)
      : undefined;
  const safeCorrId = sanitizeCorrelationId(meta?.correlationId);

  const withStatus = (code: MultiplayerError['code'], retryable: boolean): MultiplayerError => ({
    code,
    retryable,
    ...(status !== undefined ? { httpStatus: status } : {}),
    ...(safeOp ? { operation: safeOp } : {}),
    ...(sqlState ? { sqlState } : {}),
    ...(safeDuration !== undefined ? { durationMs: safeDuration } : {}),
    ...(safeCorrId ? { correlationId: safeCorrId } : {}),
  });

  if (msg.includes('unauthenticated') || msg.includes('jwt') || status === 401) {
    return withStatus('session_expired', false);
  }
  if (msg.includes('staging_access_denied')) return withStatus('staging_access_denied', false);
  if (msg.includes('account_restricted')) return withStatus('account_restricted', false);
  if (sqlState === '42501' || msg.includes('permission denied') || status === 403) {
    return withStatus('forbidden', false);
  }
  if (
    sqlState === '40001' ||
    sqlState === '40P01' ||
    sqlState === '55P03' ||
    msg.includes('lock_not_available') ||
    msg.includes('serialization_failure') ||
    msg.includes('deadlock')
  ) {
    return withStatus('concurrent_conflict', true);
  }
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
  if (msg.includes('daily_contribution_cap_reached')) {
    return withStatus('daily_contribution_cap_reached', false);
  }
  if (msg.includes('solo_bridge_disabled')) {
    return withStatus('solo_bridge_disabled', false);
  }
  if (msg.includes('seed_wallet_ceiling_reached')) {
    return withStatus('seed_wallet_ceiling_reached', false);
  }
  if (msg.includes('seed_daily_cap_reached')) {
    return withStatus('seed_daily_cap_reached', false);
  }
  if (msg.includes('seed_amount_exceeds_limit')) {
    return withStatus('seed_amount_exceeds_limit', false);
  }
  if (msg.includes('backup_gig_not_eligible')) {
    return withStatus('backup_gig_not_eligible', false);
  }
  if (msg.includes('backup_gig_daily_cap_reached')) {
    return withStatus('backup_gig_daily_cap_reached', false);
  }
  if (msg.includes('backup_gig_not_ready')) {
    return withStatus('backup_gig_not_ready', false);
  }
  if (msg.includes('starter_order_available')) {
    return withStatus('starter_order_available', false);
  }
  if (msg.includes('region_already_unlocked')) return withStatus('region_already_unlocked', false);
  if (msg.includes('region_locked')) return withStatus('region_locked', false);
  if (msg.includes('ship_locked')) return withStatus('ship_locked', false);
  if (msg.includes('no_idle_ship')) return withStatus('no_idle_ship', false);
  if (msg.includes('no_assigned_ship')) return withStatus('no_assigned_ship', false);
  if (msg.includes('convoy_already_active')) return withStatus('convoy_already_active', false);
  if (msg.includes('convoy_not_found')) return withStatus('convoy_not_found', false);
  if (msg.includes('convoy_cannot_self_join')) return withStatus('convoy_cannot_self_join', false);
  if (msg.includes('convoy_already_joined')) return withStatus('convoy_already_joined', false);
  if (msg.includes('convoy_not_ready')) return withStatus('convoy_not_ready', false);
  if (msg.includes('fleet_already_maintained')) return withStatus('fleet_already_maintained', false);
  if (msg.includes('specialty_on_cooldown')) return withStatus('specialty_on_cooldown', false);
  if (msg.includes('route_has_no_ships')) return withStatus('route_has_no_ships', false);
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
  if (msg.includes('sector_not_available_for_new')) return withStatus('sector_not_available_for_new', false);
  if (msg.includes('duplicate_sector_not_allowed')) return withStatus('duplicate_sector_not_allowed', false);
  if (msg.includes('partner_insufficient_funds')) return withStatus('partner_insufficient_funds', false);
  if (msg.includes('starter_order_already_claimed')) return withStatus('starter_order_already_claimed', false);
  if (msg.includes('starter_order_not_ready')) return withStatus('starter_order_not_ready', false);
  if (msg.includes('contract_requirements_impossible')) return withStatus('contract_requirements_impossible', false);
  if (msg.includes('invalid_response')) return withStatus('invalid_response', false);
  if (msg.includes('timeout') || msg.includes('abort')) return withStatus('timeout', true);
  if (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch')
  ) {
    return withStatus('network_unavailable', true);
  }
  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    sqlState === '57P01' ||
    sqlState === '57P03' ||
    (sqlState !== undefined && sqlState.startsWith('08'))
  ) {
    return withStatus('backend_unavailable', true);
  }
  if (
    msg.includes('account_not_found') ||
    sqlState === 'P0001' ||
    (sqlState !== undefined &&
      (sqlState.startsWith('23') ||
        sqlState.startsWith('42') ||
        sqlState.startsWith('XX') ||
        sqlState.startsWith('22'))) ||
    status === 400 ||
    status === 500
  ) {
    return withStatus('internal_error', status === 500);
  }
  return withStatus('backend_unavailable', true);
}

function recordSanitizedRpcError(error: MultiplayerError): void {
  if (!isDevDiagEnabled()) return;
  if (typeof console !== 'undefined' && typeof console.info === 'function') {
    console.info('[MP_RPC_DIAG]', formatRpcErrorDiagnostic(error));
  }
}

function failFromRpc(
  operation: string,
  err: unknown,
  startedAtMs: number,
  httpStatusHint?: number,
  correlationId?: string,
): { readonly ok: false; readonly error: MultiplayerError } {
  const mapped = mapRpcError(err, httpStatusHint, {
    operation,
    durationMs: Date.now() - startedAtMs,
    correlationId,
  });
  recordSanitizedRpcError(mapped);
  return { ok: false, error: mapped };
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
  getMyDividendBridgeReceipts?(
    walletAccountId: string,
    limit?: number,
  ): Promise<MultiplayerResult<readonly CoopDividendBridgeReceipt[]>>;
  getMyCoopWithdrawalReceipts?(
    walletAccountId: string,
    limit?: number,
  ): Promise<MultiplayerResult<readonly CoopDividendBridgeReceipt[]>>;
  getCompanyCapitalBridgeStatus?(
    companyId: string,
  ): Promise<MultiplayerResult<CompanyCapitalBridgeStatus>>;
  contributeSoloCapital?(
    companyId: string,
    amount: string,
    operationId: string,
  ): Promise<MultiplayerResult<ContributeSoloCapitalResult>>;
  withdrawCoopToSolo?(
    amount: string,
    operationId: string,
  ): Promise<MultiplayerResult<WithdrawCoopToSoloResult>>;
  getCoopSeedFundingStatus?(): Promise<MultiplayerResult<CoopSeedFundingStatus>>;
  fundCoopWalletFromSolo?(
    amount: string,
    operationId: string,
  ): Promise<MultiplayerResult<FundCoopWalletFromSoloResult>>;
  startBackupGig?(): Promise<MultiplayerResult<StartBackupGigResult>>;
  claimBackupGig?(operationId: string): Promise<MultiplayerResult<ClaimBackupGigResult>>;
  setMySpecialty?(
    companyId: string,
    specialty: PartnerSpecialty,
  ): Promise<MultiplayerResult<{ specialty: PartnerSpecialty }>>;
  getMaritimeOverview?(
    companyId: string,
  ): Promise<MultiplayerResult<MaritimeOverview>>;
  maritimeUnlockRegion?(
    companyId: string,
    regionId: MaritimeRegionId,
    operationId: string,
  ): Promise<MultiplayerResult<{ regionId: string; cost: string }>>;
  maritimeBuyShip?(
    companyId: string,
    shipClass: MaritimeShipClass,
    operationId: string,
  ): Promise<MultiplayerResult<{ shipClass: string; routeId: string; cost: string }>>;
  maritimeAssignShip?(
    companyId: string,
    routeId: string,
    shipClass: MaritimeShipClass,
    delta: -1 | 1,
  ): Promise<MultiplayerResult<{ routeId: string; shipClass: string; assigned: number }>>;
  maritimeMaintainFleet?(
    companyId: string,
    operationId: string,
  ): Promise<MultiplayerResult<{ cost: string }>>;
  maritimeLaunchConvoy?(
    companyId: string,
    routeId: string,
    operationId: string,
  ): Promise<MultiplayerResult<{ convoyId: string; baseReward: string }>>;
  maritimeJoinConvoy?(
    companyId: string,
    convoyId: string,
  ): Promise<MultiplayerResult<{ convoyId: string; synergyMult: string }>>;
  maritimeClaimConvoy?(
    companyId: string,
    convoyId: string,
    operationId: string,
  ): Promise<MultiplayerResult<{ convoyId: string; payout: string; coopJoined: boolean }>>;
  syncMyCoopEarnings?(): Promise<MultiplayerResult<SyncMyCoopEarningsResult>>;
  getStarterWorkOrder?(): Promise<MultiplayerResult<StarterWorkOrderState>>;
  startStarterWorkOrder?(): Promise<MultiplayerResult<{ status: string; completesAt: string; rewardAmount: string; isReady: boolean }>>;
  claimStarterWorkOrder?(operationId: string): Promise<MultiplayerResult<{ rewardAmount: string; walletBalance: string; txId: string | null }>>;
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
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(
            client
              .from('profiles')
              .select('id, handle, display_name, avatar_id, preferred_lang, play_style, preferred_desk, lifecycle_status, moderation_status')
              .eq('id', userId)
              .maybeSingle(),
          );
          if (res.error) return { ok: false, error: failFromRpc('getOwnProfile', res.error, _startedAtMs, res.status).error };
          if (!res.data) return { ok: true, data: null };
          const parsed = parseProfileResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return failFromRpc('getOwnProfile', err, _startedAtMs);
        }
      });
    },

    async provisionProfile(handle, displayName, lang) {
      const h = validateHandleInput(handle);
      if (!h.ok) return { ok: false, error: { code: h.reason, retryable: false } };
      if (!validateDisplayNameInput(displayName)) {
        return { ok: false, error: { code: 'invalid_display_name', retryable: false } };
      }
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_provision_profile', {
            p_handle: h.normalized,
            p_display_name: displayName.trim(),
            p_preferred_lang: lang,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('provisionProfile', res.error, _startedAtMs, res.status).error };
        const parsed = parseProfileResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('provisionProfile', err, _startedAtMs);
      }
    },

    async updateProfile(displayName, avatarId, lang) {
      if (!validateDisplayNameInput(displayName)) {
        return { ok: false, error: { code: 'invalid_display_name', retryable: false } };
      }
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_update_profile', {
            p_display_name: displayName.trim(),
            p_avatar_id: avatarId,
            p_preferred_lang: lang,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('updateProfile', res.error, _startedAtMs, res.status).error };
        const parsed = parseProfileResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('updateProfile', err, _startedAtMs);
      }
    },

    getOwnWallet() {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(client.rpc('rpc_get_my_wallet'));
          if (res.error) return { ok: false, error: failFromRpc('getOwnWallet', res.error, _startedAtMs, res.status).error };
          const parsed = parseWalletSnapshotResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return failFromRpc('getOwnWallet', err, _startedAtMs);
        }
      });
    },

    getMyDividendBridgeReceipts(walletAccountId, limit = 100) {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        if (!walletAccountId || typeof walletAccountId !== 'string') {
          return { ok: true, data: [] };
        }
        try {
          const safeLimit = Math.min(200, Math.max(1, Math.floor(limit)));
          const res = await withTimeout(
            client
              .from('financial_ledger_entries')
              .select('id, tx_id, amount, created_at, financial_transactions!inner(category, company_id)')
              .eq('account_id', walletAccountId)
              .eq('direction', 'credit')
              .in('financial_transactions.category', ['auto_dividend_payout', 'dividend_distribution'])
              .order('id', { ascending: false })
              .limit(safeLimit),
          );
          if (res.error) {
            return { ok: false, error: failFromRpc('getMyDividendBridgeReceipts', res.error, _startedAtMs, res.status).error };
          }
          const rows = Array.isArray(res.data) ? res.data : [];
          const out: CoopDividendBridgeReceipt[] = [];
          for (const raw of rows) {
            if (!raw || typeof raw !== 'object') continue;
            const rec = raw as Record<string, unknown>;
            const idNum = typeof rec.id === 'number' ? rec.id : Number(rec.id);
            const txId = typeof rec.tx_id === 'string' ? rec.tx_id.trim() : '';
            const amtRaw =
              typeof rec.amount === 'string'
                ? rec.amount.trim()
                : typeof rec.amount === 'number' && Number.isFinite(rec.amount)
                  ? rec.amount.toFixed(2)
                  : '';
            const txJoin = Array.isArray(rec.financial_transactions)
              ? (rec.financial_transactions[0] as Record<string, unknown> | undefined)
              : (rec.financial_transactions as Record<string, unknown> | undefined);
            const cat = txJoin?.category;
            if (
              !Number.isSafeInteger(idNum) ||
              idNum <= 0 ||
              !txId ||
              !/^\d+(\.\d{1,2})?$/.test(amtRaw) ||
              !/[1-9]/.test(amtRaw) ||
              (cat !== 'auto_dividend_payout' && cat !== 'dividend_distribution')
            ) {
              continue;
            }
            const [wholePart, fracPart = ''] = amtRaw.split('.');
            const canonicalAmt = `${wholePart}.${fracPart.padEnd(2, '0')}`;
            out.push({
              entryId: idNum,
              txId,
              amount: canonicalAmt,
              category: cat,
              companyId: typeof txJoin?.company_id === 'string' ? txJoin.company_id : null,
              createdAt: typeof rec.created_at === 'string' ? rec.created_at : '',
            });
          }
          out.sort((a, b) => a.entryId - b.entryId);
          return { ok: true, data: out };
        } catch (err) {
          return failFromRpc('getMyDividendBridgeReceipts', err, _startedAtMs);
        }
      });
    },

    async syncMyCoopEarnings() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_sync_my_coop_earnings'));
        if (res.error) return { ok: false, error: failFromRpc('syncMyCoopEarnings', res.error, _startedAtMs, res.status).error };
        const parsed = parseSyncEarningsResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('syncMyCoopEarnings', err, _startedAtMs);
      }
    },

    async getStarterWorkOrder() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_get_starter_work_order'));
        if (res.error) return { ok: false, error: failFromRpc('getStarterWorkOrder', res.error, _startedAtMs, res.status).error };
        const parsed = parseStarterOrderResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('getStarterWorkOrder', err, _startedAtMs);
      }
    },

    async startStarterWorkOrder() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_start_starter_work_order'));
        if (res.error) return { ok: false, error: failFromRpc('startStarterWorkOrder', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.status !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            status: raw.status,
            completesAt: typeof raw.completes_at === 'string' ? raw.completes_at : '',
            rewardAmount: typeof raw.reward_amount === 'string' ? raw.reward_amount : '1250.00',
            isReady: Boolean(raw.is_ready),
          },
        };
      } catch (err) {
        return failFromRpc('startStarterWorkOrder', err, _startedAtMs);
      }
    },

    async claimStarterWorkOrder(operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_claim_starter_work_order', { p_operation_id: operationId }));
        if (res.error) return { ok: false, error: failFromRpc('claimStarterWorkOrder', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.wallet_balance !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            rewardAmount: typeof raw.reward_amount === 'string' ? raw.reward_amount : '1250.00',
            walletBalance: raw.wallet_balance,
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
          },
        };
      } catch (err) {
        return failFromRpc('claimStarterWorkOrder', err, _startedAtMs, undefined, operationId);
      }
    },

    getCoopSeedFundingStatus() {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(client.rpc('rpc_get_coop_seed_funding_status'));
          if (res.error) return { ok: false, error: failFromRpc('getCoopSeedFundingStatus', res.error, _startedAtMs, res.status).error };
          const raw = res.data as Record<string, unknown> | null;
          if (!raw || typeof raw.wallet_balance !== 'string' || typeof raw.wallet_ceiling !== 'string') {
            return { ok: false, error: { code: 'invalid_response', retryable: false } };
          }
          const bg = raw.backup_gig && typeof raw.backup_gig === 'object'
            ? (raw.backup_gig as Record<string, unknown>)
            : {};
          const ag = bg.active_gig && typeof bg.active_gig === 'object'
            ? (bg.active_gig as Record<string, unknown>)
            : null;
          return {
            ok: true,
            data: {
              enabled: raw.enabled === true,
              serverNow: typeof raw.server_now === 'string' ? raw.server_now : '',
              utcDay: typeof raw.utc_day === 'string' ? raw.utc_day : '',
              walletBalance: raw.wallet_balance,
              walletCeiling: raw.wallet_ceiling,
              dailyCap: typeof raw.daily_cap === 'string' ? raw.daily_cap : '1250.00',
              minAmount: typeof raw.min_amount === 'string' ? raw.min_amount : '1.00',
              usedToday: typeof raw.used_today === 'string' ? raw.used_today : '0.00',
              dailyRemaining: typeof raw.daily_remaining === 'string' ? raw.daily_remaining : '0.00',
              maxFundable: typeof raw.max_fundable === 'string' ? raw.max_fundable : '0.00',
              starterClaimed: raw.starter_claimed === true,
              hasOperationalCompany: raw.has_operational_company === true,
              backupGig: {
                enabled: bg.enabled === true,
                eligible: bg.eligible === true,
                rewardAmount: typeof bg.reward_amount === 'string' ? bg.reward_amount : '350.00',
                durationSeconds: Number(bg.duration_seconds ?? 30),
                claimedToday: Number(bg.claimed_today ?? 0),
                dailyCapCount: Number(bg.daily_cap_count ?? 4),
                activeGig: ag && typeof ag.id === 'string'
                  ? {
                      id: ag.id,
                      status: (ag.status as 'in_progress' | 'claimed' | 'cancelled') ?? 'in_progress',
                      rewardAmount: typeof ag.reward_amount === 'string' ? ag.reward_amount : '350.00',
                      startedAt: typeof ag.started_at === 'string' ? ag.started_at : '',
                      completesAt: typeof ag.completes_at === 'string' ? ag.completes_at : '',
                      claimedAt: typeof ag.claimed_at === 'string' ? ag.claimed_at : null,
                      isReady: ag.is_ready === true,
                    }
                  : null,
              },
            },
          };
        } catch (err) {
          return failFromRpc('getCoopSeedFundingStatus', err, _startedAtMs);
        }
      });
    },

    async fundCoopWalletFromSolo(amount, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_fund_coop_wallet_from_solo', {
            p_amount: amount,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('fundCoopWalletFromSolo', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.wallet_balance !== 'string' || typeof raw.amount !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
            amount: raw.amount,
            walletBalance: raw.wallet_balance,
            walletCeiling: typeof raw.wallet_ceiling === 'string' ? raw.wallet_ceiling : '1250.00',
            dailyCap: typeof raw.daily_cap === 'string' ? raw.daily_cap : '1250.00',
            usedToday: typeof raw.used_today === 'string' ? raw.used_today : '0.00',
            dailyRemaining: typeof raw.daily_remaining === 'string' ? raw.daily_remaining : '0.00',
            maxFundable: typeof raw.max_fundable === 'string' ? raw.max_fundable : '0.00',
            utcDay: typeof raw.utc_day === 'string' ? raw.utc_day : '',
          },
        };
      } catch (err) {
        return failFromRpc('fundCoopWalletFromSolo', err, _startedAtMs, undefined, operationId);
      }
    },

    async startBackupGig() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_start_backup_gig'));
        if (res.error) return { ok: false, error: failFromRpc('startBackupGig', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.id !== 'string' || typeof raw.status !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            id: raw.id,
            status: raw.status,
            rewardAmount: typeof raw.reward_amount === 'string' ? raw.reward_amount : '350.00',
            startedAt: typeof raw.started_at === 'string' ? raw.started_at : '',
            completesAt: typeof raw.completes_at === 'string' ? raw.completes_at : '',
            isReady: Boolean(raw.is_ready),
          },
        };
      } catch (err) {
        return failFromRpc('startBackupGig', err, _startedAtMs);
      }
    },

    async claimBackupGig(operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_claim_backup_gig', { p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('claimBackupGig', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.wallet_balance !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            gigId: typeof raw.gig_id === 'string' ? raw.gig_id : '',
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
            rewardAmount: typeof raw.reward_amount === 'string' ? raw.reward_amount : '350.00',
            walletBalance: raw.wallet_balance,
            claimedToday: Number(raw.claimed_today ?? 0),
          },
        };
      } catch (err) {
        return failFromRpc('claimBackupGig', err, _startedAtMs, undefined, operationId);
      }
    },

    async getOperationResult(operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_get_operation_result', { p_operation_id: operationId }));
        if (res.error) return { ok: false, error: failFromRpc('getOperationResult', res.error, _startedAtMs, res.status, operationId).error };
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
        return failFromRpc('getOperationResult', err, _startedAtMs, undefined, operationId);
      }
    },

    async requestAccountDeletion() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_request_account_deletion'));
        if (res.error) return { ok: false, error: failFromRpc('requestAccountDeletion', res.error, _startedAtMs, res.status).error };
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
        return failFromRpc('requestAccountDeletion', err, _startedAtMs);
      }
    },

    async searchPlayers(query, limit = 10) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_search_players', { p_query: query.trim(), p_limit: limit }),
        );
        if (res.error) return { ok: false, error: failFromRpc('searchPlayers', res.error, _startedAtMs, res.status).error };
        const parsed = parsePlayerSearchResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('searchPlayers', err, _startedAtMs);
      }
    },

    async getSocialOverview() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_get_social_overview'));
        if (res.error) return { ok: false, error: failFromRpc('getSocialOverview', res.error, _startedAtMs, res.status).error };
        const parsed = parseSocialOverviewResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('getSocialOverview', err, _startedAtMs);
      }
    },

    async sendFriendRequest(targetUserId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_send_friend_request', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: failFromRpc('sendFriendRequest', res.error, _startedAtMs, res.status).error };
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
        return failFromRpc('sendFriendRequest', err, _startedAtMs);
      }
    },

    async respondFriendRequest(requestId, accept) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_respond_friend_request', { p_request_id: requestId, p_accept: accept }),
        );
        if (res.error) return { ok: false, error: failFromRpc('respondFriendRequest', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.status !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { status: raw.status } };
      } catch (err) {
        return failFromRpc('respondFriendRequest', err, _startedAtMs);
      }
    },

    async cancelFriendRequest(requestId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_cancel_friend_request', { p_request_id: requestId }));
        if (res.error) return { ok: false, error: failFromRpc('cancelFriendRequest', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return failFromRpc('cancelFriendRequest', err, _startedAtMs);
      }
    },

    async removeFriend(friendUserId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_remove_friend', { p_friend_user_id: friendUserId }));
        if (res.error) return { ok: false, error: failFromRpc('removeFriend', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        return { ok: true, data: { removed: Boolean(raw?.removed) } };
      } catch (err) {
        return failFromRpc('removeFriend', err, _startedAtMs);
      }
    },

    async blockPlayer(targetUserId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_block_player', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: failFromRpc('blockPlayer', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { blockedId: targetUserId } };
      } catch (err) {
        return failFromRpc('blockPlayer', err, _startedAtMs);
      }
    },

    async unblockPlayer(targetUserId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_unblock_player', { p_target_user_id: targetUserId }));
        if (res.error) return { ok: false, error: failFromRpc('unblockPlayer', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { unblockedId: targetUserId } };
      } catch (err) {
        return failFromRpc('unblockPlayer', err, _startedAtMs);
      }
    },

    async reportContent(targetKind, targetId, reasonCode) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_report_content', {
            p_target_kind: targetKind,
            p_target_id: targetId,
            p_reason_code: reasonCode,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('reportContent', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { reported: true } };
      } catch (err) {
        return failFromRpc('reportContent', err, _startedAtMs);
      }
    },

    async createCompany(input) {
      const check = validateCompanyNameInput(input.name);
      if (!check.ok) return { ok: false, error: { code: check.reason, retryable: false } };
      const _startedAtMs = Date.now();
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
            p_governance_mode: input.governanceMode ?? 'one_partner_one_vote',
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('createCompany', res.error, _startedAtMs, res.status, input.operationId).error };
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
        return failFromRpc('createCompany', err, _startedAtMs, undefined, input.operationId);
      }
    },

    getMyCompanies() {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(client.rpc('rpc_get_my_companies'));
          if (res.error) return { ok: false, error: failFromRpc('getMyCompanies', res.error, _startedAtMs, res.status).error };
          const parsed = parseMyCompaniesResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return failFromRpc('getMyCompanies', err, _startedAtMs);
        }
      });
    },

    async discoverCompanies(sector = 'any', lang = 'any', playStyle = 'any', limit = 15) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_discover_companies', {
            p_sector_id: sector,
            p_preferred_lang: lang,
            p_play_style: playStyle,
            p_limit: limit,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('discoverCompanies', res.error, _startedAtMs, res.status).error };
        const parsed = parseDiscoverCompaniesResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('discoverCompanies', err, _startedAtMs);
      }
    },

    async joinPublicCompany(companyId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_join_company_slot', { p_company_id: companyId, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('joinPublicCompany', res.error, _startedAtMs, res.status, operationId).error };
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
        return failFromRpc('joinPublicCompany', err, _startedAtMs, undefined, operationId);
      }
    },

    getCompanyDashboard(companyId) {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(
            client.rpc('rpc_get_company_dashboard', { p_company_id: companyId }),
          );
          if (res.error) return { ok: false, error: failFromRpc('getCompanyDashboard', res.error, _startedAtMs, res.status).error };
          const parsed = parseCompanyDashboardResponse(res.data);
          return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
        } catch (err) {
          return failFromRpc('getCompanyDashboard', err, _startedAtMs);
        }
      });
    },

    async assignCompanyDesks(companyId, targetUserId, desks) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_assign_company_desks', {
            p_company_id: companyId,
            p_target_user_id: targetUserId,
            p_desks: [...desks],
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('assignCompanyDesks', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { leadDesks: desks } };
      } catch (err) {
        return failFromRpc('assignCompanyDesks', err, _startedAtMs);
      }
    },

    async updateCompanyRecruiting(companyId, visibility, lang, playStyle) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_update_company_recruiting', {
            p_company_id: companyId,
            p_visibility: visibility,
            p_preferred_lang: lang,
            p_play_style: playStyle,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('updateCompanyRecruiting', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { ok: true } };
      } catch (err) {
        return failFromRpc('updateCompanyRecruiting', err, _startedAtMs);
      }
    },

    async leaveRecruitingCompany(companyId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_leave_recruiting_company', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('leaveRecruitingCompany', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        return {
          ok: true,
          data: {
            companyStatus: typeof raw?.company_status === 'string' ? raw.company_status : 'recruiting',
            memberCount: typeof raw?.member_count === 'number' ? raw.member_count : 0,
          },
        };
      } catch (err) {
        return failFromRpc('leaveRecruitingCompany', err, _startedAtMs);
      }
    },

    async getMyInvitations() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_get_my_invitations'));
        if (res.error) return { ok: false, error: failFromRpc('getMyInvitations', res.error, _startedAtMs, res.status).error };
        const parsed = parseMyInvitationsResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('getMyInvitations', err, _startedAtMs);
      }
    },

    async sendCompanyInvitation(companyId, inviteeId, offeredDesks = []) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_send_company_invitation', {
            p_company_id: companyId,
            p_invitee_id: inviteeId,
            p_offered_desks: [...offeredDesks],
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('sendCompanyInvitation', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.invitation_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { invitationId: raw.invitation_id } };
      } catch (err) {
        return failFromRpc('sendCompanyInvitation', err, _startedAtMs);
      }
    },

    async cancelCompanyInvitation(invitationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_cancel_company_invitation', { p_invitation_id: invitationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('cancelCompanyInvitation', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return failFromRpc('cancelCompanyInvitation', err, _startedAtMs);
      }
    },

    async respondCompanyInvitation(invitationId, accept, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_respond_company_invitation', {
            p_invitation_id: invitationId,
            p_accept: accept,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('respondCompanyInvitation', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        return {
          ok: true,
          data: {
            status: typeof raw?.status === 'string' ? raw.status : accept ? 'accepted' : 'declined',
            companyId: typeof raw?.company_id === 'string' ? raw.company_id : undefined,
          },
        };
      } catch (err) {
        return failFromRpc('respondCompanyInvitation', err, _startedAtMs, undefined, operationId);
      }
    },

    async createInviteCode(companyId, maxUses = 1) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_create_company_invite_code', {
            p_company_id: companyId,
            p_max_uses: maxUses,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('createInviteCode', res.error, _startedAtMs, res.status).error };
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
        return failFromRpc('createInviteCode', err, _startedAtMs);
      }
    },

    async revokeInviteCode(codeId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_revoke_company_invite_code', { p_code_id: codeId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('revokeInviteCode', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { status: 'revoked' } };
      } catch (err) {
        return failFromRpc('revokeInviteCode', err, _startedAtMs);
      }
    },

    async redeemInviteCode(code, operationId) {
      const check = validateInviteCodeInput(code);
      if (!check.ok) return { ok: false, error: { code: 'invalid_invite_code', retryable: false } };
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_redeem_company_invite_code', {
            p_code: check.normalized,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('redeemInviteCode', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { companyId: raw.company_id } };
      } catch (err) {
        return failFromRpc('redeemInviteCode', err, _startedAtMs, undefined, operationId);
      }
    },

    async startMatchmaking(prefs) {
      const _startedAtMs = Date.now();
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
        if (res.error) return { ok: false, error: failFromRpc('startMatchmaking', res.error, _startedAtMs, res.status).error };
        const parsed = parseMatchmakingResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('startMatchmaking', err, _startedAtMs);
      }
    },

    async getMatchmakingStatus() {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_get_matchmaking_status'));
        if (res.error) return { ok: false, error: failFromRpc('getMatchmakingStatus', res.error, _startedAtMs, res.status).error };
        const parsed = parseMatchmakingResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('getMatchmakingStatus', err, _startedAtMs);
      }
    },

    async acceptMatchmakingProposal(requestId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_accept_matchmaking_proposal', {
            p_request_id: requestId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('acceptMatchmakingProposal', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.company_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { companyId: raw.company_id } };
      } catch (err) {
        return failFromRpc('acceptMatchmakingProposal', err, _startedAtMs, undefined, operationId);
      }
    },

    async cancelMatchmaking(requestId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(client.rpc('rpc_cancel_matchmaking', { p_request_id: requestId }));
        if (res.error) return { ok: false, error: failFromRpc('cancelMatchmaking', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { status: 'cancelled' } };
      } catch (err) {
        return failFromRpc('cancelMatchmaking', err, _startedAtMs);
      }
    },

    async sendStructuredMessage(companyId, messageCode) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_send_structured_message', {
            p_company_id: companyId,
            p_message_code: messageCode,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('sendStructuredMessage', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.message_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return { ok: true, data: { messageId: raw.message_id } };
      } catch (err) {
        return failFromRpc('sendStructuredMessage', err, _startedAtMs);
      }
    },

    async getCompanyBusinessOverview(companyId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_get_company_business_overview', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('getCompanyBusinessOverview', res.error, _startedAtMs, res.status).error };
        const parsed = parseBusinessOverviewResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('getCompanyBusinessOverview', err, _startedAtMs);
      }
    },

    async acceptActivationConsent(companyId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_accept_activation_consent', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('acceptActivationConsent', res.error, _startedAtMs, res.status).error };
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
        return failFromRpc('acceptActivationConsent', err, _startedAtMs);
      }
    },

    async activateCompany(companyId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_activate_company', {
            p_company_id: companyId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('activateCompany', res.error, _startedAtMs, res.status, operationId).error };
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
        return failFromRpc('activateCompany', err, _startedAtMs, undefined, operationId);
      }
    },

    async executeExecutiveAction(companyId, actionCode, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_execute_executive_action', {
            p_company_id: companyId,
            p_action_code: actionCode,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('executeExecutiveAction', res.error, _startedAtMs, res.status, operationId).error };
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
            ...(typeof raw.before_orders === 'number' ? { beforeOrders: raw.before_orders } : {}),
            ...(typeof raw.after_orders === 'number' ? { afterOrders: raw.after_orders } : {}),
            ...(typeof raw.before_hourly_net === 'string' ? { beforeHourlyNet: raw.before_hourly_net } : {}),
            ...(typeof raw.after_hourly_net === 'string' ? { afterHourlyNet: raw.after_hourly_net } : {}),
          },
        };
      } catch (err) {
        return failFromRpc('executeExecutiveAction', err, _startedAtMs, undefined, operationId);
      }
    },

    async setDepartmentBudgets(companyId, opsBudget, mktBudget, ceoBudget, operationId) {
      const _startedAtMs = Date.now();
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
        if (res.error) return { ok: false, error: failFromRpc('setDepartmentBudgets', res.error, _startedAtMs, res.status, operationId).error };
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
        return failFromRpc('setDepartmentBudgets', err, _startedAtMs, undefined, operationId);
      }
    },

    async getCompanyContracts(companyId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_get_company_contracts', { p_company_id: companyId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('getCompanyContracts', res.error, _startedAtMs, res.status).error };
        const parsed = parseContractsResponse(res.data);
        return parsed ? { ok: true, data: parsed } : { ok: false, error: { code: 'invalid_response', retryable: false } };
      } catch (err) {
        return failFromRpc('getCompanyContracts', err, _startedAtMs);
      }
    },

    async acceptContract(companyId, contractId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_accept_contract', {
            p_company_id: companyId,
            p_contract_id: contractId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('acceptContract', res.error, _startedAtMs, res.status, operationId).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.contract_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: { contractId: raw.contract_id, status: typeof raw.status === 'string' ? raw.status : 'accepted' },
        };
      } catch (err) {
        return failFromRpc('acceptContract', err, _startedAtMs, undefined, operationId);
      }
    },

    async claimContractReward(companyId, contractId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_claim_contract_reward', {
            p_company_id: companyId,
            p_contract_id: contractId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('claimContractReward', res.error, _startedAtMs, res.status, operationId).error };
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
            ...(typeof raw.before_orders === 'number' ? { beforeOrders: raw.before_orders } : {}),
            ...(typeof raw.after_orders === 'number' ? { afterOrders: raw.after_orders } : {}),
            ...(typeof raw.before_hourly_net === 'string' ? { beforeHourlyNet: raw.before_hourly_net } : {}),
            ...(typeof raw.after_hourly_net === 'string' ? { afterHourlyNet: raw.after_hourly_net } : {}),
          },
        };
      } catch (err) {
        return failFromRpc('claimContractReward', err, _startedAtMs, undefined, operationId);
      }
    },

    async cancelContract(companyId, contractId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_cancel_contract', {
            p_company_id: companyId,
            p_contract_id: contractId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('cancelContract', res.error, _startedAtMs, res.status).error };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.contract_id !== 'string') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: { contractId: raw.contract_id, status: typeof raw.status === 'string' ? raw.status : 'cancelled' },
        };
      } catch (err) {
        return failFromRpc('cancelContract', err, _startedAtMs);
      }
    },

    async createProposal(companyId, proposalType, payload, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_create_proposal', {
            p_company_id: companyId,
            p_proposal_type: proposalType,
            p_payload: payload,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('createProposal', res.error, _startedAtMs, res.status, operationId).error };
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
        return failFromRpc('createProposal', err, _startedAtMs, undefined, operationId);
      }
    },

    async voteProposal(proposalId, approve) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_vote_proposal', {
            p_proposal_id: proposalId,
            p_approve: approve,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('voteProposal', res.error, _startedAtMs, res.status).error };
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
        return failFromRpc('voteProposal', err, _startedAtMs);
      }
    },

    getMyCoopWithdrawalReceipts(walletAccountId, limit = 100) {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        if (!walletAccountId || typeof walletAccountId !== 'string') {
          return { ok: true, data: [] };
        }
        try {
          const safeLimit = Math.min(200, Math.max(1, Math.floor(limit)));
          const res = await withTimeout(
            client
              .from('financial_ledger_entries')
              .select('id, tx_id, amount, created_at, financial_transactions!inner(category, company_id)')
              .eq('account_id', walletAccountId)
              .eq('direction', 'debit')
              .eq('financial_transactions.category', 'coop_to_solo_withdrawal')
              .order('id', { ascending: false })
              .limit(safeLimit),
          );
          if (res.error) {
            return { ok: false, error: failFromRpc('getMyCoopWithdrawalReceipts', res.error, _startedAtMs, res.status).error };
          }
          const rows = Array.isArray(res.data) ? res.data : [];
          const out: CoopDividendBridgeReceipt[] = [];
          for (const raw of rows) {
            if (!raw || typeof raw !== 'object') continue;
            const rec = raw as Record<string, unknown>;
            const idNum = typeof rec.id === 'number' ? rec.id : Number(rec.id);
            const txId = typeof rec.tx_id === 'string' ? rec.tx_id.trim() : '';
            const amtRaw =
              typeof rec.amount === 'string'
                ? rec.amount.trim()
                : typeof rec.amount === 'number' && Number.isFinite(rec.amount)
                  ? rec.amount.toFixed(2)
                  : '';
            const txJoin = Array.isArray(rec.financial_transactions)
              ? (rec.financial_transactions[0] as Record<string, unknown> | undefined)
              : (rec.financial_transactions as Record<string, unknown> | undefined);
            if (
              !Number.isSafeInteger(idNum) ||
              idNum <= 0 ||
              !txId ||
              !/^\d+(\.\d{1,2})?$/.test(amtRaw) ||
              !/[1-9]/.test(amtRaw) ||
              txJoin?.category !== 'coop_to_solo_withdrawal'
            ) {
              continue;
            }
            const [wholePart, fracPart = ''] = amtRaw.split('.');
            const canonicalAmt = `${wholePart}.${fracPart.padEnd(2, '0')}`;
            out.push({
              entryId: idNum,
              txId,
              amount: canonicalAmt,
              category: 'coop_to_solo_withdrawal',
              companyId: typeof txJoin?.company_id === 'string' ? txJoin.company_id : null,
              createdAt: typeof rec.created_at === 'string' ? rec.created_at : '',
            });
          }
          out.sort((a, b) => a.entryId - b.entryId);
          return { ok: true, data: out };
        } catch (err) {
          return failFromRpc('getMyCoopWithdrawalReceipts', err, _startedAtMs);
        }
      });
    },

    getCompanyCapitalBridgeStatus(companyId) {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(
            client.rpc('rpc_get_company_capital_bridge_status', {
              p_company_id: companyId,
            }),
          );
          if (res.error) {
            return { ok: false, error: failFromRpc('getCompanyCapitalBridgeStatus', res.error, _startedAtMs, res.status).error };
          }
          const raw = res.data as Record<string, unknown> | null;
          if (
            !raw ||
            typeof raw.company_id !== 'string' ||
            typeof raw.daily_cap !== 'string' ||
            typeof raw.remaining_today !== 'string'
          ) {
            return { ok: false, error: { code: 'invalid_response', retryable: false } };
          }
          return {
            ok: true,
            data: {
              companyId: raw.company_id,
              sectorId: raw.sector_id as CooperativeSectorId,
              companyStatus: raw.company_status as CompanyCapitalBridgeStatus['companyStatus'],
              governanceMode:
                raw.governance_mode === 'one_partner_one_vote' ||
                raw.governance_mode === 'ownership_weighted'
                  ? (raw.governance_mode as CompanyGovernanceMode)
                  : undefined,
              mySpecialty:
                raw.my_specialty === 'navigator' ||
                raw.my_specialty === 'fleet_engineer' ||
                raw.my_specialty === 'trade_broker' ||
                raw.my_specialty === 'treasurer'
                  ? (raw.my_specialty as PartnerSpecialty)
                  : undefined,
              memberSpecialties: Array.isArray(raw.member_specialties)
                ? (raw.member_specialties as Record<string, unknown>[])
                    .filter((m) => m && typeof m.user_id === 'string' && typeof m.handle === 'string')
                    .map((m) => ({
                      userId: m.user_id as string,
                      handle: m.handle as string,
                      specialty: (m.specialty as PartnerSpecialty) ?? 'navigator',
                    }))
                : undefined,
              enabled: raw.enabled === true,
              scaleTier: typeof raw.scale_tier === 'number' ? raw.scale_tier : 1,
              companyLevel: typeof raw.company_level === 'number' ? raw.company_level : 1,
              expansionTier: typeof raw.expansion_tier === 'number' ? raw.expansion_tier : 1,
              partnerLevel: typeof raw.partner_level === 'number' ? raw.partner_level : 1,
              companyMult: typeof raw.company_mult === 'string' ? raw.company_mult : '1.0000',
              partnerMult: typeof raw.partner_mult === 'string' ? raw.partner_mult : '1.0000',
              baseDailyCap: typeof raw.base_daily_cap === 'string' ? raw.base_daily_cap : '1500.00',
              hardDailyCap: typeof raw.hard_daily_cap === 'string' ? raw.hard_daily_cap : '4500.00',
              dailyCap: raw.daily_cap,
              usedToday: typeof raw.used_today === 'string' ? raw.used_today : '0.00',
              remainingToday: raw.remaining_today,
              minContribution: typeof raw.min_contribution === 'string' ? raw.min_contribution : '1.00',
              minWithdrawal: typeof raw.min_withdrawal === 'string' ? raw.min_withdrawal : '0.01',
              walletBalance: typeof raw.wallet_balance === 'string' ? raw.wallet_balance : '0.00',
              utcDay: typeof raw.utc_day === 'string' ? raw.utc_day : '',
              resetsAt: typeof raw.resets_at === 'string' ? raw.resets_at : '',
            },
          };
        } catch (err) {
          return failFromRpc('getCompanyCapitalBridgeStatus', err, _startedAtMs);
        }
      });
    },

    async contributeSoloCapital(companyId, amount, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_contribute_solo_capital', {
            p_company_id: companyId,
            p_amount: amount,
            p_operation_id: operationId,
          }),
        );
        if (res.error) {
          return { ok: false, error: failFromRpc('contributeSoloCapital', res.error, _startedAtMs, res.status, operationId).error };
        }
        const raw = res.data as Record<string, unknown> | null;
        if (
          !raw ||
          typeof raw.company_id !== 'string' ||
          typeof raw.amount !== 'string' ||
          typeof raw.operating_balance !== 'string'
        ) {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
            companyId: raw.company_id,
            amount: raw.amount,
            operatingBalance: raw.operating_balance,
            scaleTier: typeof raw.scale_tier === 'number' ? raw.scale_tier : 1,
            companyLevel: typeof raw.company_level === 'number' ? raw.company_level : 1,
            expansionTier: typeof raw.expansion_tier === 'number' ? raw.expansion_tier : 1,
            partnerLevel: typeof raw.partner_level === 'number' ? raw.partner_level : 1,
            dailyCap: typeof raw.daily_cap === 'string' ? raw.daily_cap : '1500.00',
            usedToday: typeof raw.used_today === 'string' ? raw.used_today : '0.00',
            remainingToday: typeof raw.remaining_today === 'string' ? raw.remaining_today : '0.00',
            utcDay: typeof raw.utc_day === 'string' ? raw.utc_day : '',
          },
        };
      } catch (err) {
        return failFromRpc('contributeSoloCapital', err, _startedAtMs, undefined, operationId);
      }
    },

    async withdrawCoopToSolo(amount, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_withdraw_coop_to_solo', {
            p_amount: amount,
            p_operation_id: operationId,
          }),
        );
        if (res.error) {
          return { ok: false, error: failFromRpc('withdrawCoopToSolo', res.error, _startedAtMs, res.status, operationId).error };
        }
        const raw = res.data as Record<string, unknown> | null;
        const entryIdNum = typeof raw?.entry_id === 'number' ? raw.entry_id : Number(raw?.entry_id);
        if (
          !raw ||
          !Number.isSafeInteger(entryIdNum) ||
          entryIdNum <= 0 ||
          typeof raw.tx_id !== 'string' ||
          typeof raw.amount !== 'string' ||
          typeof raw.wallet_balance !== 'string'
        ) {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            entryId: entryIdNum,
            txId: raw.tx_id,
            amount: raw.amount,
            walletBalance: raw.wallet_balance,
            category: 'coop_to_solo_withdrawal',
            createdAt: typeof raw.created_at === 'string' ? raw.created_at : '',
          },
        };
      } catch (err) {
        return failFromRpc('withdrawCoopToSolo', err, _startedAtMs, undefined, operationId);
      }
    },

    async setMySpecialty(companyId, specialty) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_set_my_specialty', {
            p_company_id: companyId,
            p_specialty: specialty,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('setMySpecialty', res.error, _startedAtMs, res.status).error };
        return { ok: true, data: { specialty } };
      } catch (err) {
        return failFromRpc('setMySpecialty', err, _startedAtMs);
      }
    },

    getMaritimeOverview(companyId) {
      return withReadRetry(async () => {
        const _startedAtMs = Date.now();
        try {
          const res = await withTimeout(
            client.rpc('rpc_get_maritime_overview', { p_company_id: companyId }),
          );
          if (res.error) return { ok: false, error: failFromRpc('getMaritimeOverview', res.error, _startedAtMs, res.status).error };
          const raw = res.data as Record<string, unknown> | null;
          if (!raw || typeof raw.company_id !== 'string') {
            return { ok: false, error: { code: 'invalid_response', retryable: false } };
          }
          const parseSpecList = (val: unknown): MemberSpecialtyItem[] =>
            Array.isArray(val)
              ? (val as Record<string, unknown>[])
                  .filter((m) => m && typeof m.user_id === 'string' && typeof m.handle === 'string')
                  .map((m) => ({
                    userId: m.user_id as string,
                    handle: m.handle as string,
                    specialty: (m.specialty as PartnerSpecialty) ?? 'navigator',
                  }))
              : [];
          const ac = raw.active_convoy && typeof raw.active_convoy === 'object'
            ? (raw.active_convoy as Record<string, unknown>)
            : null;
          const overview: MaritimeOverview = {
            companyId: raw.company_id,
            serverNow: typeof raw.server_now === 'string' ? raw.server_now : '',
            governanceMode: (raw.governance_mode as CompanyGovernanceMode) ?? 'one_partner_one_vote',
            mySpecialty: (raw.my_specialty as PartnerSpecialty) ?? 'navigator',
            memberSpecialties: parseSpecList(raw.member_specialties),
            operatingBalance: typeof raw.operating_balance === 'string' ? raw.operating_balance : '0.00',
            hourlyRevenue: typeof raw.hourly_revenue === 'string' ? raw.hourly_revenue : '0.00',
            hourlyOpex: typeof raw.hourly_opex === 'string' ? raw.hourly_opex : '0.00',
            hourlyNet: typeof raw.hourly_net === 'string' ? raw.hourly_net : '0.00',
            unlockedRegions: Array.isArray(raw.unlocked_regions) ? (raw.unlocked_regions as MaritimeRegionId[]) : ['mediterranean'],
            fleetCounts: (raw.fleet_counts as Record<string, number>) ?? {},
            idleCounts: (raw.idle_counts as Record<string, number>) ?? {},
            conditionBps: typeof raw.condition_bps === 'number' ? raw.condition_bps : 10000,
            maintenanceCost: typeof raw.maintenance_cost === 'string' ? raw.maintenance_cost : '0.00',
            nextSurgeInSec: typeof raw.next_surge_in_sec === 'number' ? raw.next_surge_in_sec : 0,
            totalConvoysCompleted: typeof raw.total_convoys_completed === 'number' ? raw.total_convoys_completed : 0,
            regions: Array.isArray(raw.regions)
              ? (raw.regions as Record<string, unknown>[]).map((r) => ({
                  id: r.id as MaritimeRegionId,
                  order: Number(r.order ?? 1),
                  minRegions: Number(r.min_regions ?? 0),
                  unlocked: r.unlocked === true,
                  baseCost: String(r.base_cost ?? '0.00'),
                  effectiveCost: String(r.effective_cost ?? '0.00'),
                }))
              : [],
            ships: Array.isArray(raw.ships)
              ? (raw.ships as Record<string, unknown>[]).map((s) => ({
                  id: s.id as MaritimeShipClass,
                  order: Number(s.order ?? 1),
                  minRegions: Number(s.min_regions ?? 1),
                  unlocked: s.unlocked === true,
                  owned: Number(s.owned ?? 0),
                  idle: Number(s.idle ?? 0),
                  baseCost: String(s.base_cost ?? '0.00'),
                  effectiveCost: String(s.effective_cost ?? '0.00'),
                  hourlyRev: String(s.hourly_rev ?? '0.00'),
                  hourlyOpex: String(s.hourly_opex ?? '0.00'),
                  teu: Number(s.teu ?? 10),
                }))
              : [],
            routes: Array.isArray(raw.routes)
              ? (raw.routes as Record<string, unknown>[]).map((rt) => ({
                  id: String(rt.id ?? ''),
                  regionId: rt.region_id as MaritimeRegionId,
                  order: Number(rt.order ?? 1),
                  unlocked: rt.unlocked === true,
                  baseMult: String(rt.base_mult ?? '1.00'),
                  demandMult: String(rt.demand_mult ?? '1.00'),
                  isHot: rt.is_hot === true,
                  assigned: (rt.assigned as Record<string, number>) ?? {},
                  hourlyRev: String(rt.hourly_rev ?? '0.00'),
                }))
              : [],
            activeConvoy: ac
              ? {
                  id: String(ac.id ?? ''),
                  routeId: String(ac.route_id ?? ''),
                  status: (ac.status as 'sailing' | 'claimed') ?? 'sailing',
                  launchedBy: String(ac.launched_by ?? ''),
                  launchedByHandle: String(ac.launched_by_handle ?? ''),
                  joinedBy: typeof ac.joined_by === 'string' ? ac.joined_by : null,
                  joinedByHandle: typeof ac.joined_by_handle === 'string' ? ac.joined_by_handle : null,
                  dispatchCost: String(ac.dispatch_cost ?? '0.00'),
                  baseReward: String(ac.base_reward ?? '0.00'),
                  synergyMult: String(ac.synergy_mult ?? '1.00'),
                  estimatedPayout: String(ac.estimated_payout ?? '0.00'),
                  launchedAt: String(ac.launched_at ?? ''),
                  completesAt: String(ac.completes_at ?? ''),
                  isReady: ac.is_ready === true,
                  canJoin: ac.can_join === true,
                }
              : null,
            recentConvoys: Array.isArray(raw.recent_convoys)
              ? (raw.recent_convoys as Record<string, unknown>[]).map((cv) => ({
                  id: String(cv.id ?? ''),
                  routeId: String(cv.route_id ?? ''),
                  launchedByHandle: String(cv.launched_by_handle ?? ''),
                  joinedByHandle: typeof cv.joined_by_handle === 'string' ? cv.joined_by_handle : null,
                  synergyMult: String(cv.synergy_mult ?? '1.00'),
                  payout: String(cv.payout ?? '0.00'),
                }))
              : [],
          };
          return { ok: true, data: overview };
        } catch (err) {
          return failFromRpc('getMaritimeOverview', err, _startedAtMs);
        }
      });
    },

    async maritimeUnlockRegion(companyId, regionId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_unlock_region', { p_company_id: companyId, p_region_id: regionId, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeUnlockRegion', res.error, _startedAtMs, res.status, operationId).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { regionId: String(raw.region_id ?? regionId), cost: String(raw.cost ?? '0.00') } };
      } catch (err) {
        return failFromRpc('maritimeUnlockRegion', err, _startedAtMs, undefined, operationId);
      }
    },

    async maritimeBuyShip(companyId, shipClass, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_buy_ship', { p_company_id: companyId, p_ship_class: shipClass, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeBuyShip', res.error, _startedAtMs, res.status, operationId).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { shipClass: String(raw.ship_class ?? shipClass), routeId: String(raw.route_id ?? ''), cost: String(raw.cost ?? '0.00') } };
      } catch (err) {
        return failFromRpc('maritimeBuyShip', err, _startedAtMs, undefined, operationId);
      }
    },

    async maritimeAssignShip(companyId, routeId, shipClass, delta) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_assign_ship', { p_company_id: companyId, p_route_id: routeId, p_ship_class: shipClass, p_delta: delta }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeAssignShip', res.error, _startedAtMs, res.status).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { routeId, shipClass, assigned: Number(raw.assigned ?? 0) } };
      } catch (err) {
        return failFromRpc('maritimeAssignShip', err, _startedAtMs);
      }
    },

    async maritimeMaintainFleet(companyId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_maintain_fleet', { p_company_id: companyId, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeMaintainFleet', res.error, _startedAtMs, res.status, operationId).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { cost: String(raw.cost ?? '0.00') } };
      } catch (err) {
        return failFromRpc('maritimeMaintainFleet', err, _startedAtMs, undefined, operationId);
      }
    },

    async maritimeLaunchConvoy(companyId, routeId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_launch_convoy', { p_company_id: companyId, p_route_id: routeId, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeLaunchConvoy', res.error, _startedAtMs, res.status, operationId).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { convoyId: String(raw.convoy_id ?? ''), baseReward: String(raw.base_reward ?? '0.00') } };
      } catch (err) {
        return failFromRpc('maritimeLaunchConvoy', err, _startedAtMs, undefined, operationId);
      }
    },

    async maritimeJoinConvoy(companyId, convoyId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_join_convoy', { p_company_id: companyId, p_convoy_id: convoyId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeJoinConvoy', res.error, _startedAtMs, res.status).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { convoyId: String(raw.convoy_id ?? convoyId), synergyMult: String(raw.synergy_mult ?? '1.65') } };
      } catch (err) {
        return failFromRpc('maritimeJoinConvoy', err, _startedAtMs);
      }
    },

    async maritimeClaimConvoy(companyId, convoyId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_maritime_claim_convoy', { p_company_id: companyId, p_convoy_id: convoyId, p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: failFromRpc('maritimeClaimConvoy', res.error, _startedAtMs, res.status, operationId).error };
        const raw = (res.data ?? {}) as Record<string, unknown>;
        return { ok: true, data: { convoyId: String(raw.convoy_id ?? convoyId), payout: String(raw.payout ?? '0.00'), coopJoined: raw.coop_joined === true } };
      } catch (err) {
        return failFromRpc('maritimeClaimConvoy', err, _startedAtMs, undefined, operationId);
      }
    },

    async executeProposal(proposalId, operationId) {
      const _startedAtMs = Date.now();
      try {
        const res = await withTimeout(
          client.rpc('rpc_execute_proposal', {
            p_proposal_id: proposalId,
            p_operation_id: operationId,
          }),
        );
        if (res.error) return { ok: false, error: failFromRpc('executeProposal', res.error, _startedAtMs, res.status, operationId).error };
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
        return failFromRpc('executeProposal', err, _startedAtMs, undefined, operationId);
      }
    },
  };
}
