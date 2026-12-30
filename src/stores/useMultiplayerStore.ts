import { create } from 'zustand';

import { resolveMultiplayerConfig, type ResolvedMultiplayerConfig } from '@/config/multiplayer';
import { createMultiplayerApi, type MultiplayerApi } from '@/services/multiplayer/api/multiplayerApi';
import {
  createNativeGoogleAuthProvider,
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
  CompanyContractsOverview,
  CompanyDashboard,
  CompanySummary,
  CooperativeDesk,
  CooperativeSectorId,
  CreateCompanyInput,
  CreatedInviteCode,
  DiscoverableCompany,
  ExecutiveActionCode,
  MatchmakingPreferences,
  MatchmakingState,
  MultiplayerConnectionStatus,
  MultiplayerError,
  MultiplayerProfile,
  MultiplayerWalletSnapshot,
  MyInvitationsOverview,
  PlayStyle,
  ProposalType,
  PublicPlayerSummary,
  ReportReasonCode,
  SocialOverview,
  StructuredMessageCode,
} from '@/services/multiplayer/contracts/types';
import { createOperationId } from '@/services/multiplayer/contracts/validation';
import { getMultiplayerSupabaseClient } from '@/services/multiplayer/supabaseClient';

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

export interface MultiplayerStoreState {
  readonly session: MultiplayerSessionState;
  readonly profile: MultiplayerProfile | null;
  readonly walletSnapshot: MultiplayerWalletSnapshot | null;
  readonly connectionStatus: MultiplayerConnectionStatus;
  readonly lastSyncedAtMs: number | null;
  readonly isBusy: boolean;
  readonly error: MultiplayerError | null;

  // Phase 2.2 Social & Cooperative state (strictly cleared on sign-out / account switch)
  readonly social: SocialOverview;
  readonly searchResults: readonly PublicPlayerSummary[];
  readonly myCompanies: readonly CompanySummary[];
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
  readonly provisionProfile: (handle: string, displayName: string, lang: 'en' | 'es') => Promise<boolean>;
  readonly refreshAccount: () => Promise<void>;
  readonly signOut: (provider?: MultiplayerAuthProvider) => Promise<void>;
  readonly setConnectionStatus: (status: MultiplayerConnectionStatus) => void;
  readonly clearError: () => void;

  // Social actions
  readonly refreshSocial: () => Promise<void>;
  readonly searchPlayers: (query: string) => Promise<void>;
  readonly sendFriendRequest: (targetUserId: string) => Promise<boolean>;
  readonly respondFriendRequest: (requestId: string, accept: boolean) => Promise<boolean>;
  readonly cancelFriendRequest: (requestId: string) => Promise<boolean>;
  readonly removeFriend: (friendUserId: string) => Promise<boolean>;
  readonly blockPlayer: (targetUserId: string) => Promise<boolean>;
  readonly unblockPlayer: (targetUserId: string) => Promise<boolean>;
  readonly reportContent: (targetKind: 'profile' | 'company', targetId: string, reasonCode: ReportReasonCode) => Promise<boolean>;

  // Company actions
  readonly refreshCooperativeHub: () => Promise<void>;
  readonly createCompany: (input: Omit<CreateCompanyInput, 'operationId'>, operationId?: string) => Promise<string | null>;
  readonly refreshDiscoverCompanies: (sector?: CooperativeSectorId | 'any', lang?: 'en' | 'es' | 'any', playStyle?: PlayStyle | 'any') => Promise<void>;
  readonly joinPublicCompany: (companyId: string, operationId?: string) => Promise<boolean>;
  readonly loadCompanyDashboard: (companyId: string) => Promise<void>;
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
  readonly loadBusinessOverview: (companyId: string) => Promise<void>;
  readonly loadCompanyContracts: (companyId: string) => Promise<void>;
  readonly refreshActiveBusiness: (companyId: string) => Promise<void>;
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

  readonly resetForTests: () => void;
}

let activeApiOverride: MultiplayerApi | null = null;

export function setMultiplayerApiForTests(api: MultiplayerApi | null): void {
  activeApiOverride = api;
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

  return {
    session: createInitialSessionState(),
    ...clearedDomainData(),
    connectionStatus: 'online',
    isBusy: false,
    error: null,

    setConnectionStatus(status) {
      set({ connectionStatus: status });
    },

    clearError() {
      set({ error: null });
    },

    clearLastCreatedInviteCode() {
      set({ lastCreatedInviteCode: null });
    },

    async initialize(overrideConfig) {
      const config = overrideConfig ?? resolveMultiplayerConfig();
      if (!config.enabled || !config.isConfigured) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          ...clearedDomainData(),
          error: { code: 'provider_not_configured', retryable: false },
        });
        return;
      }
      const client = getMultiplayerSupabaseClient(config);
      if (!client) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          ...clearedDomainData(),
        });
        return;
      }

      const restoring = reduceMultiplayerSession(get().session, { type: 'RESTORE_STARTED' });
      set({ session: restoring, isBusy: true, error: null });
      const gen = restoring.sessionGeneration;

      try {
        const { data, error } = await client.auth.getSession();
        if (!isResponseGenerationCurrent(get().session, gen)) return;
        if (error || !data.session?.user?.id) {
          set({
            session: reduceMultiplayerSession(get().session, { type: 'RESTORE_EMPTY' }),
            ...clearedDomainData(),
            isBusy: false,
          });
          return;
        }
        const nextSession = reduceMultiplayerSession(get().session, {
          type: 'AUTHENTICATED',
          userId: data.session.user.id,
        });
        set({ session: nextSession, isBusy: false });
        await get().refreshAccount();
      } catch {
        if (!isResponseGenerationCurrent(get().session, gen)) return;
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'ERROR',
            errorCode: 'backend_unavailable',
          }),
          connectionStatus: 'backend_unavailable',
          isBusy: false,
        });
      }
    },

    async signInWithGoogle(provider, overrideConfig) {
      const config = overrideConfig ?? resolveMultiplayerConfig();
      if (!config.enabled || !config.isConfigured) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          error: { code: 'provider_not_configured', retryable: false },
        });
        return;
      }

      const authProvider = provider ?? createNativeGoogleAuthProvider();
      const next = reduceMultiplayerSession(get().session, { type: 'SIGN_IN_STARTED' });
      set({ session: next, isBusy: true, error: null });
      const gen = next.sessionGeneration;

      const tokenRes = await authProvider.getGoogleIdToken(config.googleWebClientId);
      if (!isResponseGenerationCurrent(get().session, gen)) return;
      if (!tokenRes.ok) {
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'ERROR',
            errorCode: tokenRes.errorCode,
          }),
          isBusy: false,
          error: { code: tokenRes.errorCode, retryable: tokenRes.errorCode === 'network_unavailable' },
        });
        return;
      }

      const client = getMultiplayerSupabaseClient(config);
      if (!client) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
          isBusy: false,
        });
        return;
      }

      const { data, error } = await client.auth.signInWithIdToken({
        provider: 'google',
        token: tokenRes.idToken,
        ...(tokenRes.nonce ? { nonce: tokenRes.nonce } : {}),
      });
      if (!isResponseGenerationCurrent(get().session, gen)) return;
      if (error || !data.user?.id) {
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'ERROR',
            errorCode: 'invalid_credentials',
          }),
          isBusy: false,
          error: { code: 'invalid_credentials', retryable: false },
        });
        return;
      }

      const authed = reduceMultiplayerSession(get().session, {
        type: 'AUTHENTICATED',
        userId: data.user.id,
      });
      set({ session: authed, ...clearedDomainData(), isBusy: false, error: null });
      await get().refreshAccount();
    },

    async provisionProfile(handle, displayName, lang) {
      const ctx = captureContext();
      if (!ctx) return false;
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
            ...clearedDomainData(),
            isBusy: false,
            error: res.error,
          });
        } else {
          set({ isBusy: false, error: res.error });
        }
        return false;
      }
      set({ profile: res.data, isBusy: false, error: null });
      await get().refreshAccount();
      return true;
    },

    async refreshAccount() {
      const ctx = captureContext();
      if (!ctx) return;
      set({ isBusy: true, error: null });
      const profileRes = await ctx.api.getOwnProfile(ctx.userId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!profileRes.ok) {
        applyConnError(profileRes.error);
        return;
      }
      if (!profileRes.data) {
        set({ ...clearedDomainData(), connectionStatus: 'online', isBusy: false });
        return;
      }
      if (profileRes.data.lifecycleStatus !== 'active') {
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'RESTRICTED',
            errorCode: 'account_restricted',
          }),
          ...clearedDomainData(),
          profile: profileRes.data,
          isBusy: false,
          error: { code: 'account_restricted', retryable: false },
        });
        return;
      }

      const walletRes = await ctx.api.getOwnWallet();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!walletRes.ok) {
        set({ profile: profileRes.data });
        applyConnError(walletRes.error);
        return;
      }

      set({
        profile: profileRes.data,
        walletSnapshot: walletRes.data,
        connectionStatus: 'online',
        lastSyncedAtMs: walletRes.data.syncedAtMs,
        isBusy: false,
        error: null,
      });
    },

    async signOut(provider) {
      const authProvider = provider ?? createNativeGoogleAuthProvider();
      set({
        session: reduceMultiplayerSession(get().session, { type: 'SIGN_OUT_STARTED' }),
        ...clearedDomainData(),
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
        ...clearedDomainData(),
        isBusy: false,
        error: null,
      });
    },

    async refreshSocial() {
      const ctx = captureContext();
      if (!ctx) return;
      const res = await ctx.api.getSocialOverview();
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        applyConnError(res.error);
        return;
      }
      set({ social: res.data, connectionStatus: 'online', error: null });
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

    async refreshCooperativeHub() {
      const ctx = captureContext();
      if (!ctx) return;
      set({ isBusy: true, error: null });
      const [compRes, invRes, mmRes] = await Promise.all([
        ctx.api.getMyCompanies(),
        ctx.api.getMyInvitations(),
        ctx.api.getMatchmakingStatus(),
      ]);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      const firstErr = !compRes.ok ? compRes.error : !invRes.ok ? invRes.error : !mmRes.ok ? mmRes.error : null;
      if (firstErr) {
        applyConnError(firstErr);
        return;
      }
      set({
        myCompanies: compRes.ok ? compRes.data : get().myCompanies,
        myInvitations: invRes.ok ? invRes.data : get().myInvitations,
        matchmaking: mmRes.ok ? mmRes.data : get().matchmaking,
        connectionStatus: 'online',
        isBusy: false,
        error: null,
      });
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

    async loadCompanyDashboard(companyId) {
      const ctx = captureContext();
      if (!ctx) return;
      const switching = get().activeDashboard?.company.id !== companyId;
      if (switching) {
        set({ activeBusinessOverview: null, activeContracts: null });
      }
      const res = await ctx.api.getCompanyDashboard(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        set({ error: res.error });
        return;
      }
      set({
        activeDashboard: res.data,
        ...(switching ? { activeBusinessOverview: null, activeContracts: null } : {}),
        connectionStatus: 'online',
        error: null,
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

    async loadBusinessOverview(companyId) {
      const ctx = captureContext();
      if (!ctx) return;
      const res = await ctx.api.getCompanyBusinessOverview(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        set({ error: res.error });
        return;
      }
      set({ activeBusinessOverview: res.data, connectionStatus: 'online', error: null });
    },

    async loadCompanyContracts(companyId) {
      const ctx = captureContext();
      if (!ctx) return;
      const res = await ctx.api.getCompanyContracts(companyId);
      if (!isResponseGenerationCurrent(get().session, ctx.gen, ctx.userId)) return;
      if (!res.ok) {
        set({ error: res.error });
        return;
      }
      set({ activeContracts: res.data, connectionStatus: 'online', error: null });
    },

    async refreshActiveBusiness(companyId) {
      await Promise.all([
        get().loadCompanyDashboard(companyId),
        get().loadBusinessOverview(companyId),
        get().loadCompanyContracts(companyId),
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
        return false;
      }
      set({ isBusy: false });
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

    resetForTests() {
      activeApiOverride = null;
      set({
        session: createInitialSessionState(),
        ...clearedDomainData(),
        connectionStatus: 'online',
        isBusy: false,
        error: null,
      });
    },
  };
});
