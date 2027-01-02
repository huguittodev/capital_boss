import { create } from 'zustand';

import { resolveMultiplayerConfig, type ResolvedMultiplayerConfig } from '@/config/multiplayer';
import { isOperationalCompanyStatus } from '@/features/multiplayer/coopPortfolioMetrics';
import { createMultiplayerApi, type MultiplayerApi } from '@/services/multiplayer/api/multiplayerApi';
import {
  clearAuthDiagnostics,
  recordAuthDiagnostic,
  startAuthDiagnosticFlow,
  type AuthDiagnosticEntry,
  type AuthDiagnosticMetadata,
} from '@/services/multiplayer/auth/authDiagnostics';
import {
  createNativeGoogleAuthProvider,
  mapSupabaseAuthError,
  type MultiplayerAuthProvider,
} from '@/services/multiplayer/auth/googleAuthAdapter';
import {
  createInitialSessionState,
  isResponseGenerationCurrent,
  reduceMultiplayerSession,
  type MultiplayerSessionState,
} from '@/services/multiplayer/auth/sessionLifecycle';
import type {
  CompanyBusinessOverview,
  CompanyCapitalBridgeStatus,
  CompanyContractsOverview,
  CompanyDashboard,
  CompanySummary,
  CoopDividendBridgeReceipt,
  CoopSeedFundingStatus,
  CooperativeDesk,
  CooperativeSectorId,
  CreateCompanyInput,
  CreatedInviteCode,
  DiscoverableCompany,
  ExecutiveActionCode,
  ExecutiveActionResult,
  MaritimeOverview,
  MaritimeRegionId,
  MaritimeShipClass,
  MatchmakingPreferences,
  MatchmakingState,
  MultiplayerConnectionStatus,
  MultiplayerError,
  MultiplayerProfile,
  MultiplayerSyncStatus,
  MultiplayerWalletSnapshot,
  MyInvitationsOverview,
  PartnerSpecialty,
  PlayStyle,
  ProposalType,
  PublicPlayerSummary,
  ReportReasonCode,
  SocialOverview,
  StarterWorkOrderState,
  StructuredMessageCode,
} from '@/services/multiplayer/contracts/types';
import { createOperationId } from '@/services/multiplayer/contracts/validation';
import { getMultiplayerSupabaseClient } from '@/services/multiplayer/supabaseClient';
import {
  MultiplayerSyncCoordinator,
  type RealtimeClientLike,
  type SyncScope,
} from '@/services/multiplayer/sync/multiplayerSyncCoordinator';

const EMPTY_SOCIAL: SocialOverview = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  blockedPlayers: [],
};

const EMPTY_INVITES: MyInvitationsOverview = {
  incoming: [],
  outgoing: [],
};

export type AuthUiPhase =
  | 'initializing'
  | 'signed_out'
  | 'opening_google_selector'
  | 'authenticating_with_server'
  | 'restoring_session'
  | 'loading_profile'
  | 'profile_setup_required'
  | 'authenticated_ready'
  | 'recoverable_error'
  | 'network_unavailable'
  | 'signing_out'
  | 'restricted'
  | 'configuration_unavailable';

const AUTH_RESTORE_TIMEOUT_MS = 10_000;
const SUPABASE_SIGN_IN_TIMEOUT_MS = 15_000;

async function withAuthTimeout<T>(promise: PromiseLike<T>, timeoutMs: number): Promise<T> {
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

export interface RefreshOptions {
  readonly silent?: boolean;
}

export interface MultiplayerStoreState {
  readonly session: MultiplayerSessionState;
  readonly authUiPhase: AuthUiPhase;
  readonly authNotice: 'user_cancelled' | null;
  readonly lastAuthDiag: AuthDiagnosticEntry | null;
  readonly profile: MultiplayerProfile | null;
  readonly walletSnapshot: MultiplayerWalletSnapshot | null;
  readonly connectionStatus: MultiplayerConnectionStatus;
  readonly syncStatus: MultiplayerSyncStatus;
  readonly isSyncing: boolean;
  readonly lastSyncedAtMs: number | null;
  readonly isBusy: boolean;
  readonly error: MultiplayerError | null;

  // Phase 2.2 Social & Cooperative state (strictly cleared on sign-out / account switch)
  readonly social: SocialOverview;
  readonly searchResults: readonly PublicPlayerSummary[];
  readonly myCompanies: readonly CompanySummary[];
  readonly companyOverviewsById: Readonly<Record<string, CompanyBusinessOverview>>;
  readonly snapshotReceivedAtMsByCompanyId: Readonly<Record<string, number>>;
  readonly starterOrder: StarterWorkOrderState | null;
  readonly seedFundingStatus: CoopSeedFundingStatus | null;
  readonly lastSyncCredited: string;
  readonly lastReceiptAmount: string;
  readonly lastReceiptAt: string | null;
  readonly dividendBridgeReceipts: readonly CoopDividendBridgeReceipt[];
  readonly withdrawalBridgeReceipts: readonly CoopDividendBridgeReceipt[];
  readonly capitalBridgeStatusByCompanyId: Readonly<Record<string, CompanyCapitalBridgeStatus>>;
  readonly maritimeOverviewByCompanyId: Readonly<Record<string, MaritimeOverview>>;
  readonly nextPortfolioAutoPayoutAt: string | null;
  readonly lastActionResult: ExecutiveActionResult | null;
  readonly discoverableCompanies: readonly DiscoverableCompany[];
  readonly activeDashboard: CompanyDashboard | null;
  readonly activeBusinessOverview: CompanyBusinessOverview | null;
  readonly activeContracts: CompanyContractsOverview | null;
  readonly myInvitations: MyInvitationsOverview;
  readonly matchmaking: MatchmakingState;
  readonly lastCreatedInviteCode: CreatedInviteCode | null;

  // Session actions
  readonly initialize: (overrideConfig?: ResolvedMultiplayerConfig) => Promise<void>;
  readonly signInWithGoogle: (
    provider?: MultiplayerAuthProvider,
    overrideConfig?: ResolvedMultiplayerConfig,
  ) => Promise<void>;
  readonly provisionProfile: (
    handle: string,
    displayName: string,
    lang: 'en' | 'es',
    avatarId?: string,
  ) => Promise<boolean>;
  readonly refreshAccount: (opts?: RefreshOptions) => Promise<void>;
  readonly signOut: (provider?: MultiplayerAuthProvider) => Promise<void>;
  readonly setConnectionStatus: (status: MultiplayerConnectionStatus) => void;
  readonly setSyncStatus: (status: MultiplayerSyncStatus) => void;
  readonly clearError: () => void;

  // Social actions
  readonly refreshSocial: (opts?: RefreshOptions) => Promise<void>;
  readonly searchPlayers: (query: string) => Promise<void>;
  readonly sendFriendRequest: (targetUserId: string) => Promise<boolean>;
  readonly respondFriendRequest: (requestId: string, accept: boolean) => Promise<boolean>;
  readonly cancelFriendRequest: (requestId: string) => Promise<boolean>;
  readonly removeFriend: (friendUserId: string) => Promise<boolean>;
  readonly blockPlayer: (targetUserId: string) => Promise<boolean>;
  readonly unblockPlayer: (targetUserId: string) => Promise<boolean>;
  readonly reportContent: (targetKind: 'profile' | 'company', targetId: string, reasonCode: ReportReasonCode) => Promise<boolean>;

  // Company actions
  readonly refreshCooperativeHub: (opts?: RefreshOptions) => Promise<void>;
  readonly createCompany: (input: Omit<CreateCompanyInput, 'operationId'>, operationId?: string) => Promise<string | null>;
  readonly refreshDiscoverCompanies: (sector?: CooperativeSectorId | 'any', lang?: 'en' | 'es' | 'any', playStyle?: PlayStyle | 'any') => Promise<void>;
  readonly joinPublicCompany: (companyId: string, operationId?: string) => Promise<boolean>;
  readonly loadCompanyDashboard: (companyId: string, opts?: RefreshOptions) => Promise<void>;
  readonly assignCompanyDesks: (companyId: string, targetUserId: string, desks: readonly CooperativeDesk[]) => Promise<boolean>;
  readonly updateCompanyRecruiting: (companyId: string, visibility: 'private' | 'public', lang: 'en' | 'es', playStyle: PlayStyle) => Promise<boolean>;
  readonly leaveRecruitingCompany: (companyId: string) => Promise<boolean>;

  // Invitation & code actions
  readonly sendCompanyInvitation: (companyId: string, inviteeId: string, desks?: readonly CooperativeDesk[]) => Promise<boolean>;
  readonly cancelCompanyInvitation: (invitationId: string, companyId?: string) => Promise<boolean>;
  readonly respondCompanyInvitation: (invitationId: string, accept: boolean, operationId?: string) => Promise<boolean>;
  readonly createInviteCode: (companyId: string, maxUses?: 1 | 2 | 3) => Promise<CreatedInviteCode | null>;
  readonly revokeInviteCode: (codeId: string, companyId: string) => Promise<boolean>;
  readonly redeemInviteCode: (code: string, operationId?: string) => Promise<string | null>;
  readonly clearLastCreatedInviteCode: () => void;

  // Matchmaking actions
  readonly startMatchmaking: (prefs: MatchmakingPreferences) => Promise<boolean>;
  readonly acceptMatchmakingProposal: (requestId: string, operationId?: string) => Promise<string | null>;
  readonly cancelMatchmaking: (requestId: string) => Promise<boolean>;

  // Structured communication
  readonly sendStructuredMessage: (companyId: string, code: StructuredMessageCode) => Promise<boolean>;

  // Phase 2.3 Cooperative Business Engine actions
  readonly loadBusinessOverview: (companyId: string, opts?: RefreshOptions) => Promise<void>;
  readonly loadCompanyContracts: (companyId: string, opts?: RefreshOptions) => Promise<void>;
  readonly refreshActiveBusiness: (companyId: string, opts?: RefreshOptions) => Promise<void>;
  readonly acceptActivationConsent: (companyId: string) => Promise<boolean>;
  readonly activateCompany: (companyId: string, operationId?: string) => Promise<boolean>;
  readonly executeExecutiveAction: (companyId: string, actionCode: ExecutiveActionCode, operationId?: string) => Promise<boolean>;
  readonly setDepartmentBudgets: (companyId: string, ops: string, mkt: string, ceo: string, operationId?: string) => Promise<boolean>;
  readonly acceptContract: (companyId: string, contractId: string, operationId?: string) => Promise<boolean>;
  readonly claimContractReward: (companyId: string, contractId: string, operationId?: string) => Promise<boolean>;
  readonly cancelContract: (companyId: string, contractId: string) => Promise<boolean>;
  readonly createProposal: (companyId: string, proposalType: ProposalType, payload: Record<string, unknown>, operationId?: string) => Promise<boolean>;
  readonly voteProposal: (companyId: string, proposalId: string, approve: boolean) => Promise<boolean>;
  readonly executeProposal: (companyId: string, proposalId: string, operationId?: string) => Promise<boolean>;

  // Phase 2.3.7 Live earnings sync & starter work order
  readonly syncCoopEarnings: (opts?: RefreshOptions) => Promise<void>;
  readonly loadStarterWorkOrder: () => Promise<void>;
  readonly startStarterWorkOrder: () => Promise<boolean>;
  readonly claimStarterWorkOrder: (operationId?: string) => Promise<boolean>;
  readonly loadCoopSeedFundingStatus: () => Promise<void>;
  readonly fundCoopWalletFromSolo: (
    amount: string,
    operationId?: string,
  ) => Promise<{ readonly ok: boolean; readonly amount?: string; readonly txId?: string | null }>;
  readonly startBackupGig: () => Promise<boolean>;
  readonly claimBackupGig: (operationId?: string) => Promise<boolean>;
  readonly loadCapitalBridgeStatus: (companyId: string) => Promise<void>;
  readonly contributeSoloCapital: (
    companyId: string,
    amount: string,
    operationId: string,
  ) => Promise<{ readonly ok: boolean; readonly amount?: string; readonly txId?: string | null }>;
  readonly withdrawCoopToSolo: (amount: string, operationId?: string) => Promise<boolean>;
  readonly setMySpecialty: (companyId: string, specialty: PartnerSpecialty) => Promise<boolean>;
  readonly loadMaritimeOverview: (companyId: string) => Promise<void>;
  readonly maritimeUnlockRegion: (companyId: string, regionId: MaritimeRegionId) => Promise<boolean>;
  readonly maritimeBuyShip: (companyId: string, shipClass: MaritimeShipClass) => Promise<boolean>;
  readonly maritimeAssignShip: (companyId: string, routeId: string, shipClass: MaritimeShipClass, delta: -1 | 1) => Promise<boolean>;
  readonly maritimeMaintainFleet: (companyId: string) => Promise<boolean>;
  readonly maritimeLaunchConvoy: (companyId: string, routeId: string) => Promise<boolean>;
  readonly maritimeJoinConvoy: (companyId: string, convoyId: string) => Promise<boolean>;
  readonly maritimeClaimConvoy: (companyId: string, convoyId: string) => Promise<boolean>;
  readonly clearLastActionResult: () => void;

  readonly resetForTests: () => void;
}

let activeApiOverride: MultiplayerApi | null = null;
let subscribedClientRef: object | null = null;
let authStateUnsubscribe: (() => void) | null = null;
let signInInFlight = false;
const scopeSeq: Record<SyncScope, number> = {
  account: 0,
  social: 0,
  hub: 0,
  company: 0,
  business: 0,
  contracts: 0,
};

function nextScopeSeq(scope: SyncScope): number {
  scopeSeq[scope] += 1;
  return scopeSeq[scope];
}

function isScopeSeqCurrent(scope: SyncScope, seq: number): boolean {
  return scopeSeq[scope] === seq;
}

function resetScopeSeqs(): void {
  scopeSeq.account = 0;
  scopeSeq.social = 0;
  scopeSeq.hub = 0;
  scopeSeq.company = 0;
  scopeSeq.business = 0;
  scopeSeq.contracts = 0;
}

let syncCoordinatorSingleton: MultiplayerSyncCoordinator | null = null;

export function getMultiplayerSyncCoordinator(): MultiplayerSyncCoordinator {
  if (!syncCoordinatorSingleton) {
    syncCoordinatorSingleton = new MultiplayerSyncCoordinator({
      getClient: () => getMultiplayerSupabaseClient(resolveMultiplayerConfig()) as unknown as RealtimeClientLike | null,
      isOnline: () => useMultiplayerStore.getState().connectionStatus !== 'offline',
      onStatusChange: (status) => {
        useMultiplayerStore.getState().setSyncStatus(status);
      },
      onRefreshScopes: async (scopes, activeCompanyId) => {
        const store = useMultiplayerStore.getState();
        const jobs: Promise<void>[] = [];
        for (const s of scopes) {
          if (s === 'account') jobs.push(store.refreshAccount({ silent: true }));
          else if (s === 'social') jobs.push(store.refreshSocial({ silent: true }));
          else if (s === 'hub') jobs.push(store.refreshCooperativeHub({ silent: true }));
          else if (s === 'company' && activeCompanyId) jobs.push(store.loadCompanyDashboard(activeCompanyId, { silent: true }));
          else if (s === 'business' && activeCompanyId) jobs.push(store.loadBusinessOverview(activeCompanyId, { silent: true }));
          else if (s === 'contracts' && activeCompanyId) jobs.push(store.loadCompanyContracts(activeCompanyId, { silent: true }));
        }
        await Promise.allSettled(jobs);
      },
    });
  }
  return syncCoordinatorSingleton;
}

export function setMultiplayerApiForTests(api: MultiplayerApi | null): void {
  activeApiOverride = api;
}

function detachAuthListener(): void {
  if (authStateUnsubscribe) {
    try {
      authStateUnsubscribe();
    } catch {
      // Ignore cleanup errors
    }
    authStateUnsubscribe = null;
  }
  subscribedClientRef = null;
}

function getApi(config: ResolvedMultiplayerConfig): MultiplayerApi | null {
  if (activeApiOverride) return activeApiOverride;
  const client = getMultiplayerSupabaseClient(config);
  return client ? createMultiplayerApi(client) : null;
}

function clearedDomainData() {
  return {
    profile: null,
    walletSnapshot: null,
    lastSyncedAtMs: null,
    social: EMPTY_SOCIAL,
    searchResults: [] as readonly PublicPlayerSummary[],
    myCompanies: [] as readonly CompanySummary[],
    companyOverviewsById: {} as Readonly<Record<string, CompanyBusinessOverview>>,
    snapshotReceivedAtMsByCompanyId: {} as Readonly<Record<string, number>>,
    starterOrder: null as StarterWorkOrderState | null,
    seedFundingStatus: null as CoopSeedFundingStatus | null,
    lastSyncCredited: '0.00',
    lastReceiptAmount: '0.00',
    lastReceiptAt: null as string | null,
    dividendBridgeReceipts: [] as readonly CoopDividendBridgeReceipt[],
    withdrawalBridgeReceipts: [] as readonly CoopDividendBridgeReceipt[],
    capitalBridgeStatusByCompanyId: {} as Readonly<Record<string, CompanyCapitalBridgeStatus>>,
    maritimeOverviewByCompanyId: {} as Readonly<Record<string, MaritimeOverview>>,
    nextPortfolioAutoPayoutAt: null as string | null,
    lastActionResult: null as ExecutiveActionResult | null,
    discoverableCompanies: [] as readonly DiscoverableCompany[],
    activeDashboard: null,
    activeBusinessOverview: null,
    activeContracts: null,
    myInvitations: EMPTY_INVITES,
    matchmaking: { active: false, proposal: null } as MatchmakingState,
    lastCreatedInviteCode: null,
  };
}

/**
 * Strictly isolated Zustand store for online multiplayer state.
 * - Zero coupling to solo SQLite persistence or individual game store.
 * - Zero network calls when multiplayer feature flag is disabled.
 * - Every async response checks monotonic `sessionGeneration` + active `userId`.
 */
export const useMultiplayerStore = create<MultiplayerStoreState>((set, get) => {
  function captureContext() {
    const config = resolveMultiplayerConfig();
    const api = getApi(config);
    const { userId, sessionGeneration } = get().session;
    if (!api || !userId) return null;
    return { api, userId, gen: sessionGeneration };
  }

  function applyConnError(error: MultiplayerError) {
    const offline = error.code === 'network_unavailable' || error.code === 'timeout';
    set({
      isBusy: false,
      connectionStatus: offline ? 'offline' : 'backend_unavailable',
      error,
    });
  }

  function diag(
    config: ResolvedMultiplayerConfig,
    stage: Parameters<typeof recordAuthDiagnostic>[0],
    errorCode?: MultiplayerError['code'],
    meta?: AuthDiagnosticMetadata,
  ) {
    const entry = recordAuthDiagnostic(stage, {
      enabled: config.appEnv === 'development',
      errorCode,
      meta,
    });
    if (entry) {
      set({ lastAuthDiag: entry });
    }
  }

  function ensureAuthListener(client: NonNullable<ReturnType<typeof getMultiplayerSupabaseClient>>) {
    if (subscribedClientRef === client || typeof client.auth.onAuthStateChange !== 'function') {
      return;
    }
    detachAuthListener();
    const { data } = client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'TOKEN_REFRESHED') {
        // Preserve active profile/dashboard/companies on silent token refresh.
        if (nextSession?.user?.id && get().session.userId === nextSession.user.id) {
          set({ connectionStatus: 'online' });
          void getMultiplayerSyncCoordinator().updateAccessToken(nextSession.access_token);
        }
        return;
      }
      if (event === 'SIGNED_OUT') {
        const cur = get().session.status;
        if (cur !== 'signed_out' && cur !== 'signing_out') {
          getMultiplayerSyncCoordinator().stop();
          resetScopeSeqs();
          set({
            session: reduceMultiplayerSession(get().session, { type: 'SIGNED_OUT' }),
            authUiPhase: 'signed_out',
            authNotice: null,
            ...clearedDomainData(),
            syncStatus: 'idle',
            isSyncing: false,
            isBusy: false,
            error: null,
          });
        }
        return;
      }
      if (event === 'SIGNED_IN' && nextSession?.user?.id) {
        if (signInInFlight) {
          // Active signInWithGoogle() flow will advance state right after session persistence completes.
          return;
        }
        const cur = get();
        if (cur.session.userId !== nextSession.user.id) {
          getMultiplayerSyncCoordinator().stop();
          resetScopeSeqs();
          set({
            session: reduceMultiplayerSession(cur.session, {
              type: 'AUTHENTICATED',
              userId: nextSession.user.id,
            }),
            ...clearedDomainData(),
            authNotice: null,
            syncStatus: 'idle',
            isSyncing: false,
            error: null,
          });
          void get().refreshAccount();
        }
      }
    });
    subscribedClientRef = client;
    authStateUnsubscribe = data?.subscription?.unsubscribe ?? null;
  }

  return {
    session: createInitialSessionState(),
    authUiPhase: 'initializing',
    authNotice: null,
    lastAuthDiag: null,
    ...clearedDomainData(),
    connectionStatus: 'online',
    syncStatus: 'idle',
    isSyncing: false,
    isBusy: false,
    error: null,

    setConnectionStatus(status) {
      set({ connectionStatus: status });
    },

    setSyncStatus(status) {
      set({ syncStatus: status, isSyncing: status === 'syncing' });
    },

    clearError() {
      set({ error: null, authNotice: null });
    },

    clearLastCreatedInviteCode() {
      set({ lastCreatedInviteCode: null });
    },

    clearLastActionResult() {
      set({ lastActionResult: null });
    },

    async initialize(overrideConfig) {
      const config = overrideConfig ?? resolveMultiplayerConfig();
      if (!config.enabled || !config.isConfigured) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          authUiPhase: 'configuration_unavailable',
          authNotice: null,
          ...clearedDomainData(),
          isBusy: false,
          error: { code: 'provider_not_configured', retryable: false },
        });
        return;
      }
      const client = getMultiplayerSupabaseClient(config);
      if (!client) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          authUiPhase: 'configuration_unavailable',
          authNotice: null,
          ...clearedDomainData(),
          isBusy: false,
        });
        return;
      }

      ensureAuthListener(client);

      const restoring = reduceMultiplayerSession(get().session, { type: 'RESTORE_STARTED' });
      set({
        session: restoring,
        authUiPhase: 'restoring_session',
        authNotice: null,
        isBusy: true,
        error: null,
      });
      const gen = restoring.sessionGeneration;

      try {
        const { data, error } = await withAuthTimeout(
          client.auth.getSession(),
          AUTH_RESTORE_TIMEOUT_MS,
        );
        if (!isResponseGenerationCurrent(get().session, gen)) return;
        if (error) {
          const mapped = mapSupabaseAuthError(error);
          diag(config, 'AUTH_STAGE_FAILED', mapped.code, {
            operation: 'getSession',
            exceptionCategory: mapped.code,
          });
          set({
            session: reduceMultiplayerSession(get().session, { type: 'RESTORE_EMPTY' }),
            authUiPhase: 'signed_out',
            ...clearedDomainData(),
            isBusy: false,
          });
          return;
        }
        if (!data.session?.user?.id) {
          set({
            session: reduceMultiplayerSession(get().session, { type: 'RESTORE_EMPTY' }),
            authUiPhase: 'signed_out',
            ...clearedDomainData(),
            isBusy: false,
          });
          return;
        }
        diag(config, 'SESSION_RESTORED', undefined, { operation: 'getSession' });
        const nextSession = reduceMultiplayerSession(get().session, {
          type: 'AUTHENTICATED',
          userId: data.session.user.id,
        });
        set({ session: nextSession, authUiPhase: 'loading_profile', isBusy: false });
        await get().refreshAccount();
      } catch (err) {
        if (!isResponseGenerationCurrent(get().session, gen)) return;
        const mapped = mapSupabaseAuthError(err);
        diag(config, 'AUTH_STAGE_FAILED', mapped.code, {
          operation: 'getSession',
          exceptionCategory: mapped.code,
        });
        const offline = mapped.code === 'network_unavailable' || mapped.code === 'timeout';
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'ERROR',
            errorCode: mapped.code,
          }),
          authUiPhase: offline ? 'network_unavailable' : 'recoverable_error',
          connectionStatus: offline ? 'offline' : 'backend_unavailable',
          error: mapped,
          isBusy: false,
        });
      }
    },

    async signInWithGoogle(provider, overrideConfig) {
      const config = overrideConfig ?? resolveMultiplayerConfig();
      if (!config.enabled || !config.isConfigured) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          authUiPhase: 'configuration_unavailable',
          error: { code: 'provider_not_configured', retryable: false },
          isBusy: false,
        });
        return;
      }

      // Duplicate press guard while an auth operation is already running.
      const phase = get().authUiPhase;
      if (
        signInInFlight ||
        phase === 'opening_google_selector' ||
        phase === 'authenticating_with_server' ||
        phase === 'restoring_session' ||
        phase === 'loading_profile'
      ) {
        return;
      }

      const authProvider = provider ?? createNativeGoogleAuthProvider();
      signInInFlight = true;
      startAuthDiagnosticFlow();
      diag(config, 'GOOGLE_SIGN_IN_STARTED');

      const next = reduceMultiplayerSession(get().session, { type: 'SIGN_IN_STARTED' });
      set({
        session: next,
        authUiPhase: 'opening_google_selector',
        authNotice: null,
        isBusy: true,
        error: null,
      });
      const gen = next.sessionGeneration;

      try {
        const tokenRes = await authProvider.getGoogleIdToken(config.googleWebClientId);
        if (!isResponseGenerationCurrent(get().session, gen)) return;
        if (!tokenRes.ok) {
          if (tokenRes.errorCode === 'user_cancelled') {
            diag(config, 'AUTH_CANCELLED', 'user_cancelled');
            set({
              session: reduceMultiplayerSession(get().session, { type: 'RESTORE_EMPTY' }),
              authUiPhase: 'signed_out',
              authNotice: 'user_cancelled',
              isBusy: false,
              error: null,
            });
            return;
          }
          if (tokenRes.errorCode === 'sign_in_in_progress') {
            diag(config, 'AUTH_STAGE_FAILED', 'sign_in_in_progress');
            set({
              session: reduceMultiplayerSession(get().session, {
                type: 'ERROR',
                errorCode: 'sign_in_in_progress',
              }),
              authUiPhase: 'recoverable_error',
              isBusy: false,
              error: { code: 'sign_in_in_progress', retryable: true },
            });
            return;
          }
          diag(config, 'AUTH_STAGE_FAILED', tokenRes.errorCode);
          const isNet = tokenRes.errorCode === 'network_unavailable' || tokenRes.errorCode === 'timeout';
          set({
            session: reduceMultiplayerSession(get().session, {
              type: 'ERROR',
              errorCode: tokenRes.errorCode,
            }),
            authUiPhase: isNet ? 'network_unavailable' : 'recoverable_error',
            connectionStatus: isNet ? 'offline' : get().connectionStatus,
            isBusy: false,
            error: { code: tokenRes.errorCode, retryable: isNet || tokenRes.errorCode === 'unexpected' },
          });
          return;
        }

        diag(config, 'GOOGLE_ACCOUNT_SELECTED');
        diag(config, 'GOOGLE_ID_TOKEN_RECEIVED');

        const client = getMultiplayerSupabaseClient(config);
        if (!client) {
          diag(config, 'AUTH_STAGE_FAILED', 'provider_not_configured');
          set({
            session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
            authUiPhase: 'configuration_unavailable',
            error: { code: 'provider_not_configured', retryable: false },
            isBusy: false,
          });
          return;
        }

        ensureAuthListener(client);

        set({ authUiPhase: 'authenticating_with_server', isBusy: true, error: null });
        diag(config, 'SUPABASE_AUTH_STARTED', undefined, {
          operation: 'signInWithIdToken',
          method: 'POST',
          path: '/auth/v1/token',
        });

        const { data, error } = await withAuthTimeout(
          client.auth.signInWithIdToken({
            provider: 'google',
            token: tokenRes.idToken,
            ...(tokenRes.nonce ? { nonce: tokenRes.nonce } : {}),
          }),
          SUPABASE_SIGN_IN_TIMEOUT_MS,
        );
        if (!isResponseGenerationCurrent(get().session, gen)) return;

        if (error || !data?.user?.id || !data?.session) {
          const mapped = error
            ? mapSupabaseAuthError(error)
            : { code: 'invalid_credentials' as const, retryable: false };
          diag(config, 'AUTH_STAGE_FAILED', mapped.code, {
            operation: 'signInWithIdToken',
            method: 'POST',
            path: '/auth/v1/token',
            exceptionCategory: mapped.code,
          });
          const isNet = mapped.code === 'network_unavailable' || mapped.code === 'timeout';
          set({
            session: reduceMultiplayerSession(get().session, {
              type: 'ERROR',
              errorCode: mapped.code,
            }),
            authUiPhase: isNet ? 'network_unavailable' : 'recoverable_error',
            connectionStatus: isNet ? 'offline' : get().connectionStatus,
            isBusy: false,
            error: mapped,
          });
          return;
        }

        diag(config, 'SUPABASE_AUTH_SUCCEEDED', undefined, {
          operation: 'signInWithIdToken',
          method: 'POST',
          path: '/auth/v1/token',
        });
        // Reaching this line means supabase-js completed `_saveSession()` without throwing.
        diag(config, 'SESSION_STORAGE_SUCCEEDED', undefined, {
          operation: 'secureSessionStorage.setItem',
        });

        const authed = reduceMultiplayerSession(get().session, {
          type: 'AUTHENTICATED',
          userId: data.user.id,
        });
        set({
          session: authed,
          authUiPhase: 'loading_profile',
          authNotice: null,
          ...clearedDomainData(),
          connectionStatus: 'online',
          isBusy: false,
          error: null,
        });
      } catch (err) {
        if (!isResponseGenerationCurrent(get().session, gen)) return;
        const mapped = mapSupabaseAuthError(err);
        diag(config, 'AUTH_STAGE_FAILED', mapped.code, {
          operation: 'signInWithIdToken',
          method: 'POST',
          path: '/auth/v1/token',
          exceptionCategory: mapped.code,
        });
        const isNet = mapped.code === 'network_unavailable' || mapped.code === 'timeout';
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'ERROR',
            errorCode: mapped.code,
          }),
          authUiPhase: isNet ? 'network_unavailable' : 'recoverable_error',
          connectionStatus: isNet ? 'offline' : get().connectionStatus,
          isBusy: false,
          error: mapped,
        });
        return;
      } finally {
        signInInFlight = false;
      }

      await get().refreshAccount();
    },

    async provisionProfile(handle, displayName, lang, avatarId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const config = resolveMultiplayerConfig();
      set({ isBusy: true, error: null });
      const res = await ctx.api.provisionProfile(handle, displayName, lang);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        if (res.error.code === 'account_restricted') {
          set({
            session: reduceMultiplayerSession(get().session, {
              type: 'RESTRICTED',
              errorCode: 'account_restricted',
            }),
            authUiPhase: 'restricted',
            ...clearedDomainData(),
            isBusy: false,
            error: res.error,
          });
        } else {
          set({ isBusy: false, error: res.error });
        }
        return false;
      }

      let finalProfile = res.data;
      if (avatarId && avatarId !== 'default_01' && avatarId !== res.data.avatarId) {
        const avatarRes = await ctx.api.updateProfile(displayName.trim(), avatarId, lang);
        if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
        if (avatarRes.ok) {
          finalProfile = avatarRes.data;
        }
      }

      diag(config, 'PROFILE_CREATED');
      set({ profile: finalProfile, isBusy: false, error: null });
      await get().refreshAccount();
      return true;
    },

    async refreshAccount(opts) {
      const ctx = captureContext();
      if (!ctx) return;
      const silent = Boolean(opts?.silent);
      const seq = nextScopeSeq('account');
      const config = resolveMultiplayerConfig();
      if (!silent) {
        set({ authUiPhase: 'loading_profile', isBusy: true, error: null });
        diag(config, 'PROFILE_FETCH_STARTED', undefined, {
          operation: 'getOwnProfile',
          method: 'GET',
          path: '/rest/v1/profiles',
        });
      } else {
        set({ isSyncing: true });
      }
      const profileRes = await ctx.api.getOwnProfile(ctx.userId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('account', seq)) return;
      if (!profileRes.ok) {
        const offline =
          profileRes.error.code === 'network_unavailable' || profileRes.error.code === 'timeout';
        if (silent) {
          set({
            isSyncing: false,
            connectionStatus: offline ? 'offline' : 'backend_unavailable',
          });
          return;
        }
        diag(config, 'AUTH_STAGE_FAILED', profileRes.error.code, {
          operation: 'getOwnProfile',
          method: 'GET',
          path: '/rest/v1/profiles',
          httpStatus: profileRes.error.httpStatus,
          exceptionCategory: profileRes.error.code,
        });
        set({
          authUiPhase: offline ? 'network_unavailable' : 'recoverable_error',
          connectionStatus: offline ? 'offline' : 'backend_unavailable',
          isBusy: false,
          error: profileRes.error,
        });
        return;
      }
      if (!profileRes.data) {
        diag(config, 'PROFILE_SETUP_REQUIRED', undefined, {
          operation: 'getOwnProfile',
          method: 'GET',
          path: '/rest/v1/profiles',
        });
        set({
          ...clearedDomainData(),
          authUiPhase: 'profile_setup_required',
          connectionStatus: 'online',
          isSyncing: false,
          isBusy: false,
          error: null,
        });
        return;
      }
      if (profileRes.data.lifecycleStatus !== 'active') {
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'RESTRICTED',
            errorCode: 'account_restricted',
          }),
          authUiPhase: 'restricted',
          ...clearedDomainData(),
          profile: profileRes.data,
          isSyncing: false,
          isBusy: false,
          error: { code: 'account_restricted', retryable: false },
        });
        return;
      }

      const walletRes = await ctx.api.getOwnWallet();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('account', seq)) return;
      if (!walletRes.ok) {
        const offline =
          walletRes.error.code === 'network_unavailable' || walletRes.error.code === 'timeout';
        if (silent) {
          set({
            isSyncing: false,
            connectionStatus: offline ? 'offline' : 'backend_unavailable',
          });
          return;
        }
        diag(config, 'AUTH_STAGE_FAILED', walletRes.error.code, {
          operation: 'getOwnWallet',
          method: 'POST',
          path: '/rest/v1/rpc/rpc_get_my_wallet',
          httpStatus: walletRes.error.httpStatus,
          exceptionCategory: walletRes.error.code,
        });
        set({
          profile: profileRes.data,
          authUiPhase: offline ? 'network_unavailable' : 'recoverable_error',
          connectionStatus: offline ? 'offline' : 'backend_unavailable',
          isBusy: false,
          error: walletRes.error,
        });
        return;
      }

      set({
        profile: profileRes.data,
        walletSnapshot: walletRes.data,
        authUiPhase: 'authenticated_ready',
        connectionStatus: 'online',
        lastSyncedAtMs: walletRes.data.syncedAtMs,
        isSyncing: false,
        ...(silent ? {} : { isBusy: false, error: null }),
      });
      if (ctx.api.getMyDividendBridgeReceipts && walletRes.data.accountId) {
        void ctx.api.getMyDividendBridgeReceipts(walletRes.data.accountId).then((rRes) => {
          if (rRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
            set({ dividendBridgeReceipts: rRes.data });
          }
        });
      }
      if (ctx.api.getMyCoopWithdrawalReceipts && walletRes.data.accountId) {
        void ctx.api.getMyCoopWithdrawalReceipts(walletRes.data.accountId).then((wRes) => {
          if (wRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
            set({ withdrawalBridgeReceipts: wRes.data });
          }
        });
      }
    },

    async signOut(provider) {
      const authProvider = provider ?? createNativeGoogleAuthProvider();
      signInInFlight = false;
      getMultiplayerSyncCoordinator().stop();
      resetScopeSeqs();
      set({
        session: reduceMultiplayerSession(get().session, { type: 'SIGN_OUT_STARTED' }),
        authUiPhase: 'signing_out',
        authNotice: null,
        ...clearedDomainData(),
        syncStatus: 'idle',
        isSyncing: false,
        isBusy: true,
        error: null,
      });
      const config = resolveMultiplayerConfig();
      const client = getMultiplayerSupabaseClient(config);
      await Promise.allSettled([
        client?.auth.signOut() ?? Promise.resolve(),
        authProvider.signOutNative(),
      ]);
      set({
        session: reduceMultiplayerSession(get().session, { type: 'SIGNED_OUT' }),
        authUiPhase: 'signed_out',
        authNotice: null,
        ...clearedDomainData(),
        syncStatus: 'idle',
        isSyncing: false,
        isBusy: false,
        error: null,
      });
    },

    async refreshSocial(opts) {
      const ctx = captureContext();
      if (!ctx) return;
      const silent = Boolean(opts?.silent);
      const seq = nextScopeSeq('social');
      const res = await ctx.api.getSocialOverview();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('social', seq)) return;
      if (!res.ok) {
        if (silent) {
          const offline = res.error.code === 'network_unavailable' || res.error.code === 'timeout';
          set({ connectionStatus: offline ? 'offline' : 'backend_unavailable' });
          return;
        }
        applyConnError(res.error);
        return;
      }
      set({ social: res.data, connectionStatus: 'online', lastSyncedAtMs: Date.now(), ...(silent ? {} : { error: null }) });
    },

    async searchPlayers(query) {
      const ctx = captureContext();
      if (!ctx) return;
      if (query.trim().length < 2) {
        set({ searchResults: [] });
        return;
      }
      const res = await ctx.api.searchPlayers(query, 10);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        set({ error: res.error });
        return;
      }
      set({ searchResults: res.data, error: null });
    },

    async sendFriendRequest(targetUserId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.sendFriendRequest(targetUserId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().refreshSocial();
      return true;
    },

    async respondFriendRequest(requestId, accept) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.respondFriendRequest(requestId, accept);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().refreshSocial();
      return true;
    },

    async cancelFriendRequest(requestId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.cancelFriendRequest(requestId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().refreshSocial();
      return true;
    },

    async removeFriend(friendUserId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.removeFriend(friendUserId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().refreshSocial();
      return true;
    },

    async blockPlayer(targetUserId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.blockPlayer(targetUserId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await Promise.all([get().refreshSocial(), get().refreshCooperativeHub()]);
      return true;
    },

    async unblockPlayer(targetUserId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.unblockPlayer(targetUserId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().refreshSocial();
      return true;
    },

    async reportContent(targetKind, targetId, reasonCode) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.reportContent(targetKind, targetId, reasonCode);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      return true;
    },

    async refreshCooperativeHub(opts) {
      const ctx = captureContext();
      if (!ctx) return;
      const silent = Boolean(opts?.silent);
      const seq = nextScopeSeq('hub');
      if (!silent) {
        set({ isBusy: true, error: null });
      } else {
        set({ isSyncing: true });
      }
      const [compRes, invRes, mmRes, syncRes] = await Promise.all([
        ctx.api.getMyCompanies(),
        ctx.api.getMyInvitations(),
        ctx.api.getMatchmakingStatus(),
        ctx.api.syncMyCoopEarnings ? ctx.api.syncMyCoopEarnings() : Promise.resolve(null),
      ]);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('hub', seq)) return;
      if (syncRes && syncRes.ok) {
        set({
          walletSnapshot: syncRes.data.wallet,
          lastSyncCredited: syncRes.data.creditedThisSync,
          lastReceiptAmount: syncRes.data.lastReceiptAmount,
          lastReceiptAt: syncRes.data.lastReceiptAt,
          nextPortfolioAutoPayoutAt: syncRes.data.nextAutoPayoutAt,
        });
        if (ctx.api.getMyDividendBridgeReceipts && syncRes.data.wallet.accountId) {
          void ctx.api.getMyDividendBridgeReceipts(syncRes.data.wallet.accountId).then((rRes) => {
            if (rRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
              set({ dividendBridgeReceipts: rRes.data });
            }
          });
        }
        if (ctx.api.getMyCoopWithdrawalReceipts && syncRes.data.wallet.accountId) {
          void ctx.api.getMyCoopWithdrawalReceipts(syncRes.data.wallet.accountId).then((wRes) => {
            if (wRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
              set({ withdrawalBridgeReceipts: wRes.data });
            }
          });
        }
      }
      const firstErr = !compRes.ok ? compRes.error : !invRes.ok ? invRes.error : !mmRes.ok ? mmRes.error : null;
      if (firstErr) {
        if (silent) {
          const offline = firstErr.code === 'network_unavailable' || firstErr.code === 'timeout';
          set({ isSyncing: false, connectionStatus: offline ? 'offline' : 'backend_unavailable' });
          return;
        }
        applyConnError(firstErr);
        return;
      }
      const nextCompanies = compRes.ok ? compRes.data : get().myCompanies;
      set({
        myCompanies: nextCompanies,
        myInvitations: invRes.ok ? invRes.data : get().myInvitations,
        matchmaking: mmRes.ok ? mmRes.data : get().matchmaking,
        connectionStatus: 'online',
        lastSyncedAtMs: Date.now(),
        isSyncing: false,
        ...(silent ? {} : { isBusy: false, error: null }),
      });

      if (
        compRes.ok &&
        compRes.data.every((c) => !isOperationalCompanyStatus(c.status)) &&
        ctx.api.getStarterWorkOrder
      ) {
        void get().loadStarterWorkOrder();
      }
      if (ctx.api.getCoopSeedFundingStatus) {
        void get().loadCoopSeedFundingStatus();
      }

      // Hydrate authoritative overviews for portfolio cards (up to 3 for grandfathered legacy memberships).
      if (compRes.ok && compRes.data.length > 0) {
        const targets = compRes.data.slice(0, 3);
        const ovResults = await Promise.all(
          targets.map(async (c) => ({
            id: c.id,
            receivedAtMs: Date.now(),
            res: await ctx.api.getCompanyBusinessOverview(c.id),
          })),
        );
        if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('hub', seq)) return;
        const activeIds = new Set(compRes.data.map((c) => c.id));
        const nextMap: Record<string, CompanyBusinessOverview> = {};
        const nextTsMap: Record<string, number> = {};
        const prevMap = get().companyOverviewsById;
        const prevTsMap = get().snapshotReceivedAtMsByCompanyId;
        for (const [k, v] of Object.entries(prevMap)) {
          if (activeIds.has(k)) {
            nextMap[k] = v;
            if (prevTsMap[k]) nextTsMap[k] = prevTsMap[k];
          }
        }
        for (const item of ovResults) {
          if (item.res.ok) {
            const prev = nextMap[item.id];
            if (
              prev?.stateVersion !== undefined &&
              item.res.data.stateVersion !== undefined &&
              item.res.data.stateVersion < prev.stateVersion
            ) {
              continue;
            }
            nextMap[item.id] = item.res.data;
            nextTsMap[item.id] = Date.now();
          }
        }
        set({ companyOverviewsById: nextMap, snapshotReceivedAtMsByCompanyId: nextTsMap });
      } else if (compRes.ok && compRes.data.length === 0) {
        set({ companyOverviewsById: {}, snapshotReceivedAtMsByCompanyId: {} });
      }
    },

    async createCompany(input, operationId) {
      const ctx = captureContext();
      if (!ctx) return null;
      set({ isBusy: true, error: null });
      const res = await ctx.api.createCompany({ ...input, operationId: operationId ?? createOperationId() });
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return null;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return null;
      }
      set({ isBusy: false });
      await get().refreshCooperativeHub();
      if (res.data.companyId) {
        await get().loadCompanyDashboard(res.data.companyId);
        return res.data.companyId;
      }
      return null;
    },

    async refreshDiscoverCompanies(sector = 'any', lang = 'any', playStyle = 'any') {
      const ctx = captureContext();
      if (!ctx) return;
      const res = await ctx.api.discoverCompanies(sector, lang, playStyle, 15);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        set({ error: res.error });
        return;
      }
      set({ discoverableCompanies: res.data, error: null });
    },

    async joinPublicCompany(companyId, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.joinPublicCompany(companyId, operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().refreshCooperativeHub(), get().loadCompanyDashboard(companyId)]);
      return true;
    },

    async loadCompanyDashboard(companyId, opts) {
      const ctx = captureContext();
      if (!ctx) return;
      const silent = Boolean(opts?.silent);
      const seq = nextScopeSeq('company');
      const switching = get().activeDashboard?.company.id !== companyId;
      if (switching && !silent) {
        set({ activeBusinessOverview: null, activeContracts: null });
      }
      const res = await ctx.api.getCompanyDashboard(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('company', seq)) return;
      if (!res.ok) {
        if (silent) {
          const offline = res.error.code === 'network_unavailable' || res.error.code === 'timeout';
          set({ connectionStatus: offline ? 'offline' : 'backend_unavailable' });
          return;
        }
        set({ error: res.error });
        return;
      }
      set({
        activeDashboard: res.data,
        ...(switching && !silent ? { activeBusinessOverview: null, activeContracts: null } : {}),
        connectionStatus: 'online',
        lastSyncedAtMs: Date.now(),
        ...(silent ? {} : { error: null }),
      });
    },

    async assignCompanyDesks(companyId, targetUserId, desks) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.assignCompanyDesks(companyId, targetUserId, desks);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().loadCompanyDashboard(companyId);
      return true;
    },

    async updateCompanyRecruiting(companyId, visibility, lang, playStyle) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.updateCompanyRecruiting(companyId, visibility, lang, playStyle);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().loadCompanyDashboard(companyId);
      return true;
    },

    async leaveRecruitingCompany(companyId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.leaveRecruitingCompany(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      set({ activeDashboard: null, activeBusinessOverview: null, activeContracts: null });
      await get().refreshCooperativeHub();
      return true;
    },

    async sendCompanyInvitation(companyId, inviteeId, desks = []) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.sendCompanyInvitation(companyId, inviteeId, desks);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await Promise.all([get().refreshCooperativeHub(), get().loadCompanyDashboard(companyId)]);
      return true;
    },

    async cancelCompanyInvitation(invitationId, companyId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.cancelCompanyInvitation(invitationId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().refreshCooperativeHub();
      if (companyId) await get().loadCompanyDashboard(companyId);
      return true;
    },

    async respondCompanyInvitation(invitationId, accept, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.respondCompanyInvitation(invitationId, accept, operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().refreshCooperativeHub();
      if (accept && res.data.companyId) {
        await get().loadCompanyDashboard(res.data.companyId);
      }
      return true;
    },

    async createInviteCode(companyId, maxUses = 1) {
      const ctx = captureContext();
      if (!ctx) return null;
      const res = await ctx.api.createInviteCode(companyId, maxUses);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return null;
      if (!res.ok) {
        set({ error: res.error });
        return null;
      }
      set({ lastCreatedInviteCode: res.data });
      await get().loadCompanyDashboard(companyId);
      return res.data;
    },

    async revokeInviteCode(codeId, companyId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.revokeInviteCode(codeId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().loadCompanyDashboard(companyId);
      return true;
    },

    async redeemInviteCode(code, operationId) {
      const ctx = captureContext();
      if (!ctx) return null;
      set({ isBusy: true, error: null });
      const res = await ctx.api.redeemInviteCode(code, operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return null;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return null;
      }
      set({ isBusy: false });
      await Promise.all([get().refreshCooperativeHub(), get().loadCompanyDashboard(res.data.companyId)]);
      return res.data.companyId;
    },

    async startMatchmaking(prefs) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.startMatchmaking(prefs);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ matchmaking: res.data, isBusy: false, error: null });
      return true;
    },

    async acceptMatchmakingProposal(requestId, operationId) {
      const ctx = captureContext();
      if (!ctx) return null;
      set({ isBusy: true, error: null });
      const res = await ctx.api.acceptMatchmakingProposal(requestId, operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return null;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return null;
      }
      set({ isBusy: false, matchmaking: { active: false, proposal: null } });
      await Promise.all([get().refreshCooperativeHub(), get().loadCompanyDashboard(res.data.companyId)]);
      return res.data.companyId;
    },

    async cancelMatchmaking(requestId) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.cancelMatchmaking(requestId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      set({ matchmaking: { active: false, proposal: null } });
      return true;
    },

    async sendStructuredMessage(companyId, code) {
      const ctx = captureContext();
      if (!ctx) return false;
      const res = await ctx.api.sendStructuredMessage(companyId, code);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ error: res.error });
        return false;
      }
      await get().loadCompanyDashboard(companyId);
      return true;
    },

    async loadBusinessOverview(companyId, opts) {
      const ctx = captureContext();
      if (!ctx) return;
      const silent = Boolean(opts?.silent);
      const seq = nextScopeSeq('business');
      const res = await ctx.api.getCompanyBusinessOverview(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('business', seq)) return;
      if (!res.ok) {
        if (silent) {
          const offline = res.error.code === 'network_unavailable' || res.error.code === 'timeout';
          set({ connectionStatus: offline ? 'offline' : 'backend_unavailable' });
          return;
        }
        set({ error: res.error });
        return;
      }
      set((state) => {
        const prev = state.companyOverviewsById[companyId];
        if (
          prev?.stateVersion !== undefined &&
          res.data.stateVersion !== undefined &&
          res.data.stateVersion < prev.stateVersion
        ) {
          return state;
        }
        const now = Date.now();
        return {
          activeBusinessOverview:
            state.activeDashboard?.company.id === companyId || state.activeBusinessOverview === null
              ? res.data
              : state.activeBusinessOverview,
          companyOverviewsById: { ...state.companyOverviewsById, [companyId]: res.data },
          snapshotReceivedAtMsByCompanyId: { ...state.snapshotReceivedAtMsByCompanyId, [companyId]: now },
          connectionStatus: 'online',
          lastSyncedAtMs: now,
          ...(silent ? {} : { error: null }),
        };
      });
    },

    async loadCompanyContracts(companyId, opts) {
      const ctx = captureContext();
      if (!ctx) return;
      const silent = Boolean(opts?.silent);
      const seq = nextScopeSeq('contracts');
      const res = await ctx.api.getCompanyContracts(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId) || !isScopeSeqCurrent('contracts', seq)) return;
      if (!res.ok) {
        if (silent) {
          const offline = res.error.code === 'network_unavailable' || res.error.code === 'timeout';
          set({ connectionStatus: offline ? 'offline' : 'backend_unavailable' });
          return;
        }
        set({ error: res.error });
        return;
      }
      set({ activeContracts: res.data, connectionStatus: 'online', lastSyncedAtMs: Date.now(), ...(silent ? {} : { error: null }) });
    },

    async refreshActiveBusiness(companyId, opts) {
      const dash = get().activeDashboard;
      const isMaritime = dash?.company.id === companyId && dash.company.sectorId === 'maritime_fleet';
      await Promise.all([
        get().loadCompanyDashboard(companyId, opts),
        get().loadBusinessOverview(companyId, opts),
        get().loadCompanyContracts(companyId, opts),
        get().loadCapitalBridgeStatus(companyId),
        ...(isMaritime ? [get().loadMaritimeOverview(companyId)] : []),
      ]);
    },

    async acceptActivationConsent(companyId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.acceptActivationConsent(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().refreshActiveBusiness(companyId);
      return true;
    },

    async activateCompany(companyId, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.activateCompany(companyId, operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().refreshCooperativeHub(), get().refreshActiveBusiness(companyId)]);
      return true;
    },

    async executeExecutiveAction(companyId, actionCode, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.executeExecutiveAction(
        companyId,
        actionCode,
        operationId ?? createOperationId(),
      );
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        if (
          res.error.code === 'concurrent_conflict' ||
          res.error.code === 'insufficient_funds' ||
          res.error.code === 'campaign_already_active' ||
          res.error.code === 'action_on_cooldown' ||
          res.error.code === 'department_budget_exceeded'
        ) {
          void get().refreshActiveBusiness(companyId, { silent: true });
        }
        return false;
      }
      set({ isBusy: false, lastActionResult: res.data });
      await get().refreshActiveBusiness(companyId);
      return true;
    },

    async setDepartmentBudgets(companyId, ops, mkt, ceo, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.setDepartmentBudgets(
        companyId,
        ops,
        mkt,
        ceo,
        operationId ?? createOperationId(),
      );
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadBusinessOverview(companyId);
      return true;
    },

    async acceptContract(companyId, contractId, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.acceptContract(
        companyId,
        contractId,
        operationId ?? createOperationId(),
      );
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().refreshActiveBusiness(companyId);
      return true;
    },

    async claimContractReward(companyId, contractId, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.claimContractReward(
        companyId,
        contractId,
        operationId ?? createOperationId(),
      );
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().refreshActiveBusiness(companyId);
      return true;
    },

    async cancelContract(companyId, contractId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.cancelContract(companyId, contractId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadCompanyContracts(companyId);
      return true;
    },

    async createProposal(companyId, proposalType, payload, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.createProposal(
        companyId,
        proposalType,
        payload,
        operationId ?? createOperationId(),
      );
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadBusinessOverview(companyId);
      return true;
    },

    async voteProposal(companyId, proposalId, approve) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.voteProposal(proposalId, approve);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadBusinessOverview(companyId);
      return true;
    },

    async executeProposal(companyId, proposalId, operationId) {
      const ctx = captureContext();
      if (!ctx) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.executeProposal(
        proposalId,
        operationId ?? createOperationId(),
      );
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([
        get().refreshActiveBusiness(companyId),
        get().refreshAccount(),
        get().refreshCooperativeHub(),
      ]);
      return true;
    },

    async syncCoopEarnings(opts) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.syncMyCoopEarnings) return;
      const silent = Boolean(opts?.silent);
      const res = await ctx.api.syncMyCoopEarnings();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        if (!silent) applyConnError(res.error);
        return;
      }
      set({
        walletSnapshot: res.data.wallet,
        lastSyncCredited: res.data.creditedThisSync,
        lastReceiptAmount: res.data.lastReceiptAmount,
        lastReceiptAt: res.data.lastReceiptAt,
        nextPortfolioAutoPayoutAt: res.data.nextAutoPayoutAt,
        connectionStatus: 'online',
        lastSyncedAtMs: Date.now(),
      });
      if (ctx.api.getMyDividendBridgeReceipts && res.data.wallet.accountId) {
        void ctx.api.getMyDividendBridgeReceipts(res.data.wallet.accountId).then((rRes) => {
          if (rRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
            set({ dividendBridgeReceipts: rRes.data });
          }
        });
      }
      if (ctx.api.getMyCoopWithdrawalReceipts && res.data.wallet.accountId) {
        void ctx.api.getMyCoopWithdrawalReceipts(res.data.wallet.accountId).then((wRes) => {
          if (wRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
            set({ withdrawalBridgeReceipts: wRes.data });
          }
        });
      }
    },

    async loadCapitalBridgeStatus(companyId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.getCompanyCapitalBridgeStatus || !companyId) return;
      const res = await ctx.api.getCompanyCapitalBridgeStatus(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (res.ok) {
        set({
          capitalBridgeStatusByCompanyId: {
            ...get().capitalBridgeStatusByCompanyId,
            [companyId]: res.data,
          },
        });
      }
    },

    async contributeSoloCapital(companyId, amount, operationId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.contributeSoloCapital) {
        return { ok: false };
      }
      set({ isBusy: true, error: null });
      const res = await ctx.api.contributeSoloCapital(companyId, amount, operationId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
        return { ok: false };
      }
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return { ok: false };
      }
      const prevCap = get().capitalBridgeStatusByCompanyId[companyId];
      set({
        isBusy: false,
        connectionStatus: 'online',
        ...(prevCap
          ? {
              capitalBridgeStatusByCompanyId: {
                ...get().capitalBridgeStatusByCompanyId,
                [companyId]: {
                  ...prevCap,
                  dailyCap: res.data.dailyCap,
                  usedToday: res.data.usedToday,
                  remainingToday: res.data.remainingToday,
                  scaleTier: res.data.scaleTier,
                  companyLevel: res.data.companyLevel,
                  expansionTier: res.data.expansionTier,
                  partnerLevel: res.data.partnerLevel,
                },
              },
            }
          : {}),
      });
      await Promise.all([
        get().loadBusinessOverview(companyId),
        get().loadCapitalBridgeStatus(companyId),
      ]);
      return { ok: true, amount: res.data.amount, txId: res.data.txId };
    },

    async withdrawCoopToSolo(amount, operationId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.withdrawCoopToSolo) return false;
      const opId = operationId ?? createOperationId();
      set({ isBusy: true, error: null });
      const res = await ctx.api.withdrawCoopToSolo(amount, opId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      const prevWallet = get().walletSnapshot;
      const newReceipt: CoopDividendBridgeReceipt = {
        entryId: res.data.entryId,
        txId: res.data.txId,
        amount: res.data.amount,
        category: 'coop_to_solo_withdrawal',
        companyId: null,
        createdAt: res.data.createdAt,
      };
      const existing = get().withdrawalBridgeReceipts.filter((r) => r.entryId !== newReceipt.entryId);
      const merged = [...existing, newReceipt].sort((a, b) => a.entryId - b.entryId);
      set({
        isBusy: false,
        connectionStatus: 'online',
        withdrawalBridgeReceipts: merged,
        ...(prevWallet
          ? {
              walletSnapshot: {
                ...prevWallet,
                balance: res.data.walletBalance,
                syncedAtMs: Date.now(),
              },
            }
          : {}),
      });
      if (ctx.api.getMyCoopWithdrawalReceipts && prevWallet?.accountId) {
        void ctx.api.getMyCoopWithdrawalReceipts(prevWallet.accountId).then((wRes) => {
          if (wRes.ok && isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) {
            set({ withdrawalBridgeReceipts: wRes.data });
          }
        });
      }
      if (ctx.api.getCoopSeedFundingStatus) {
        void get().loadCoopSeedFundingStatus();
      }
      return true;
    },

    async setMySpecialty(companyId, specialty) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.setMySpecialty) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.setMySpecialty(companyId, specialty);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false, connectionStatus: 'online' });
      const isMaritime = get().activeDashboard?.company.sectorId === 'maritime_fleet';
      await Promise.all([
        get().loadCapitalBridgeStatus(companyId),
        get().loadBusinessOverview(companyId),
        ...(isMaritime ? [get().loadMaritimeOverview(companyId)] : []),
      ]);
      return true;
    },

    async loadMaritimeOverview(companyId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.getMaritimeOverview || !companyId) return;
      const res = await ctx.api.getMaritimeOverview(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (res.ok) {
        set({
          maritimeOverviewByCompanyId: {
            ...get().maritimeOverviewByCompanyId,
            [companyId]: res.data,
          },
          connectionStatus: 'online',
        });
      }
    },

    async maritimeUnlockRegion(companyId, regionId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeUnlockRegion) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeUnlockRegion(companyId, regionId, createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().loadMaritimeOverview(companyId), get().loadBusinessOverview(companyId)]);
      return true;
    },

    async maritimeBuyShip(companyId, shipClass) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeBuyShip) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeBuyShip(companyId, shipClass, createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().loadMaritimeOverview(companyId), get().loadBusinessOverview(companyId)]);
      return true;
    },

    async maritimeAssignShip(companyId, routeId, shipClass, delta) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeAssignShip) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeAssignShip(companyId, routeId, shipClass, delta);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().loadMaritimeOverview(companyId), get().loadBusinessOverview(companyId)]);
      return true;
    },

    async maritimeMaintainFleet(companyId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeMaintainFleet) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeMaintainFleet(companyId, createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().loadMaritimeOverview(companyId), get().loadBusinessOverview(companyId)]);
      return true;
    },

    async maritimeLaunchConvoy(companyId, routeId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeLaunchConvoy) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeLaunchConvoy(companyId, routeId, createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().loadMaritimeOverview(companyId), get().loadBusinessOverview(companyId)]);
      return true;
    },

    async maritimeJoinConvoy(companyId, convoyId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeJoinConvoy) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeJoinConvoy(companyId, convoyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadMaritimeOverview(companyId);
      return true;
    },

    async maritimeClaimConvoy(companyId, convoyId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.maritimeClaimConvoy) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.maritimeClaimConvoy(companyId, convoyId, createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([get().loadMaritimeOverview(companyId), get().loadBusinessOverview(companyId)]);
      return true;
    },

    async loadStarterWorkOrder() {
      const ctx = captureContext();
      if (!ctx || !ctx.api.getStarterWorkOrder) return;
      const res = await ctx.api.getStarterWorkOrder();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (res.ok) {
        set({ starterOrder: res.data });
      }
    },

    async startStarterWorkOrder() {
      const ctx = captureContext();
      if (!ctx || !ctx.api.startStarterWorkOrder) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.startStarterWorkOrder();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadStarterWorkOrder();
      return true;
    },

    async claimStarterWorkOrder(operationId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.claimStarterWorkOrder) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.claimStarterWorkOrder(operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await Promise.all([
        get().loadStarterWorkOrder(),
        get().refreshAccount(),
        ...(ctx.api.getCoopSeedFundingStatus ? [get().loadCoopSeedFundingStatus()] : []),
      ]);
      return true;
    },

    async loadCoopSeedFundingStatus() {
      const ctx = captureContext();
      if (!ctx || !ctx.api.getCoopSeedFundingStatus) return;
      const res = await ctx.api.getCoopSeedFundingStatus();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (res.ok) {
        set({ seedFundingStatus: res.data });
      }
    },

    async fundCoopWalletFromSolo(amount, operationId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.fundCoopWalletFromSolo) return { ok: false };
      const opId = operationId ?? createOperationId();
      set({ isBusy: true, error: null });
      const res = await ctx.api.fundCoopWalletFromSolo(amount, opId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return { ok: false };
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return { ok: false };
      }
      const prevWallet = get().walletSnapshot;
      set({
        isBusy: false,
        connectionStatus: 'online',
        ...(prevWallet
          ? {
              walletSnapshot: {
                ...prevWallet,
                balance: res.data.walletBalance,
                syncedAtMs: Date.now(),
              },
            }
          : {}),
      });
      await Promise.all([
        get().refreshAccount({ silent: true }),
        get().loadCoopSeedFundingStatus(),
      ]);
      return { ok: true, amount: res.data.amount, txId: res.data.txId };
    },

    async startBackupGig() {
      const ctx = captureContext();
      if (!ctx || !ctx.api.startBackupGig) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.startBackupGig();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      set({ isBusy: false });
      await get().loadCoopSeedFundingStatus();
      return true;
    },

    async claimBackupGig(operationId) {
      const ctx = captureContext();
      if (!ctx || !ctx.api.claimBackupGig) return false;
      set({ isBusy: true, error: null });
      const res = await ctx.api.claimBackupGig(operationId ?? createOperationId());
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return false;
      if (!res.ok) {
        set({ isBusy: false, error: res.error });
        return false;
      }
      const prevWallet = get().walletSnapshot;
      set({
        isBusy: false,
        connectionStatus: 'online',
        ...(prevWallet
          ? {
              walletSnapshot: {
                ...prevWallet,
                balance: res.data.walletBalance,
                syncedAtMs: Date.now(),
              },
            }
          : {}),
      });
      await Promise.all([
        get().loadCoopSeedFundingStatus(),
        get().refreshAccount({ silent: true }),
      ]);
      return true;
    },

    resetForTests() {
      detachAuthListener();
      if (syncCoordinatorSingleton) {
        syncCoordinatorSingleton.stop();
        syncCoordinatorSingleton = null;
      }
      resetScopeSeqs();
      signInInFlight = false;
      activeApiOverride = null;
      clearAuthDiagnostics();
      set({
        session: createInitialSessionState(),
        authUiPhase: 'initializing',
        authNotice: null,
        lastAuthDiag: null,
        ...clearedDomainData(),
        connectionStatus: 'online',
        syncStatus: 'idle',
        isSyncing: false,
        isBusy: false,
        error: null,
      });
    },
  };
});
