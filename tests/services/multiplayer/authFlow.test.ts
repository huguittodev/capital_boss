import type { SupabaseClient } from '@supabase/supabase-js';

import type { ResolvedMultiplayerConfig } from '@/config/multiplayer';
import type { MultiplayerApi } from '@/services/multiplayer/api/multiplayerApi';
import {
  clearAuthDiagnostics,
  getAuthDiagnosticHistory,
} from '@/services/multiplayer/auth/authDiagnostics';
import {
  mapNativeGoogleSignInError,
  mapSupabaseAuthError,
  type MultiplayerAuthProvider,
} from '@/services/multiplayer/auth/googleAuthAdapter';
import {
  resetMultiplayerSupabaseClientForTests,
  setMultiplayerSupabaseClientForTests,
} from '@/services/multiplayer/supabaseClient';
import { setMultiplayerApiForTests, useMultiplayerStore } from '@/stores/useMultiplayerStore';

const DEV_CONFIG: ResolvedMultiplayerConfig = {
  appEnv: 'development',
  multiplayerEnv: 'local',
  enabled: true,
  isConfigured: true,
  supabaseUrl: 'http://192.168.0.17:54321',
  supabasePublishableKey: 'sb_publishable_test_only',
  googleWebClientId: 'test-web-client-id.apps.googleusercontent.com',
  storageNamespace: 'local_test1234',
  reason: null,
};

type AuthListener = (event: string, session: { user: { id: string } } | null) => void;

function makeMockSupabaseClient(overrides: {
  getSession?: () => Promise<{ data: { session: { user: { id: string } } | null }; error: unknown }>;
  signInWithIdToken?: () => Promise<{
    data: { user: { id: string } | null; session: { user: { id: string } } | null };
    error: unknown;
  }>;
  signOut?: () => Promise<{ error: null }>;
} = {}) {
  let listener: AuthListener | null = null;
  const mock = {
    auth: {
      getSession:
        overrides.getSession ?? (async () => ({ data: { session: null }, error: null })),
      signInWithIdToken:
        overrides.signInWithIdToken ??
        (async () => ({
          data: {
            user: { id: 'user-new' },
            session: { user: { id: 'user-new' } },
          },
          error: null,
        })),
      signOut: overrides.signOut ?? (async () => ({ error: null })),
      onAuthStateChange: (cb: AuthListener) => {
        listener = cb;
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                listener = null;
              },
            },
          },
        };
      },
    },
  };
  return {
    client: mock as unknown as SupabaseClient,
    emitAuthEvent: (event: string, session: { user: { id: string } } | null) => listener?.(event, session),
  };
}

function makeMockApi(overrides: Partial<MultiplayerApi> = {}): MultiplayerApi {
  return {
    async getOwnProfile() {
      return { ok: true, data: null };
    },
    async provisionProfile(handle, displayName, lang) {
      return {
        ok: true,
        data: {
          id: 'user-new',
          handle,
          displayName,
          avatarId: 'default_01',
          preferredLang: lang,
          playStyle: 'balanced',
          preferredDesk: 'any',
          lifecycleStatus: 'active',
          moderationStatus: 'clear',
        },
      };
    },
    async updateProfile(displayName, avatarId, lang) {
      return {
        ok: true,
        data: {
          id: 'user-new',
          handle: 'new_boss',
          displayName,
          avatarId,
          preferredLang: lang,
          playStyle: 'balanced',
          preferredDesk: 'any',
          lifecycleStatus: 'active',
          moderationStatus: 'clear',
        },
      };
    },
    async getOwnWallet() {
      return {
        ok: true,
        data: { accountId: 'acc-1', balance: '100.00', updatedAt: '2026-12-30T19:00:00Z', syncedAtMs: 1000 },
      };
    },
    async getOperationResult() { return { ok: true, data: { found: false } }; },
    async requestAccountDeletion() { return { ok: true, data: { lifecycleStatus: 'deletion_requested', pendingCompanyDeparture: false } }; },
    async searchPlayers() { return { ok: true, data: [] }; },
    async getSocialOverview() { return { ok: true, data: { friends: [], incomingRequests: [], outgoingRequests: [], blockedPlayers: [] } }; },
    async sendFriendRequest() { return { ok: true, data: { status: 'pending' } }; },
    async respondFriendRequest() { return { ok: true, data: { status: 'accepted' } }; },
    async cancelFriendRequest() { return { ok: true, data: { status: 'cancelled' } }; },
    async removeFriend() { return { ok: true, data: { removed: true } }; },
    async blockPlayer() { return { ok: true, data: { blockedId: 'x' } }; },
    async unblockPlayer() { return { ok: true, data: { unblockedId: 'x' } }; },
    async reportContent() { return { ok: true, data: { reported: true } }; },
    async createCompany() { return { ok: true, data: { companyId: 'co-1' } }; },
    async getMyCompanies() { return { ok: true, data: [] }; },
    async discoverCompanies() { return { ok: true, data: [] }; },
    async joinPublicCompany() { return { ok: true, data: { companyId: 'co-1', memberCount: 2 } }; },
    async getCompanyDashboard() { return { ok: false, error: { code: 'company_not_found', retryable: false } }; },
    async assignCompanyDesks() { return { ok: true, data: { leadDesks: ['ceo'] } }; },
    async updateCompanyRecruiting() { return { ok: true, data: { ok: true } }; },
    async leaveRecruitingCompany() { return { ok: true, data: { companyStatus: 'closed', memberCount: 0 } }; },
    async getMyInvitations() { return { ok: true, data: { incoming: [], outgoing: [] } }; },
    async sendCompanyInvitation() { return { ok: true, data: { invitationId: 'inv-1' } }; },
    async cancelCompanyInvitation() { return { ok: true, data: { status: 'cancelled' } }; },
    async respondCompanyInvitation() { return { ok: true, data: { status: 'accepted', companyId: 'co-1' } }; },
    async createInviteCode() { return { ok: true, data: { codeId: 'c1', inviteCode: 'CB-1111-2222-3333', codeHint: '3333', maxUses: 1, expiresAt: '' } }; },
    async revokeInviteCode() { return { ok: true, data: { status: 'revoked' } }; },
    async redeemInviteCode() { return { ok: true, data: { companyId: 'co-1' } }; },
    async startMatchmaking() { return { ok: true, data: { active: false, proposal: null } }; },
    async getMatchmakingStatus() { return { ok: true, data: { active: false, proposal: null } }; },
    async acceptMatchmakingProposal() { return { ok: true, data: { companyId: 'co-1' } }; },
    async cancelMatchmaking() { return { ok: true, data: { status: 'cancelled' } }; },
    async sendStructuredMessage() { return { ok: true, data: { messageId: 'm-1' } }; },
    async getCompanyBusinessOverview() { return { ok: false, error: { code: 'company_not_found', retryable: false } }; },
    async acceptActivationConsent() { return { ok: true, data: { fingerprint: 'a'.repeat(64), acceptedCount: 1, requiredCount: 2, unanimousReady: false } }; },
    async activateCompany() { return { ok: true, data: { companyId: 'co-1', status: 'active', ownershipFinalized: true, operatingFunded: '2000.00', restrictedFunded: '3000.00', txId: 'tx-1' } }; },
    async executeExecutiveAction() { return { ok: true, data: { txId: 'tx-2', actionCode: 'ops_expand_capacity', costCharged: '450.00', settledBeforeAction: '0.00', operatingBalance: '1550.00', companyXp: 25, companyLevel: 1 } }; },
    async setDepartmentBudgets() { return { ok: true, data: { budgetOps: '0.00', budgetMkt: '0.00', budgetCeo: '0.00' } }; },
    async getCompanyContracts() { return { ok: true, data: { available: [], active: null, completed: [] } }; },
    async acceptContract() { return { ok: true, data: { contractId: 'ct-1', status: 'accepted' } }; },
    async claimContractReward() { return { ok: true, data: { contractId: 'ct-1', rewardAmount: '350.00', companyXp: 60, companyLevel: 1 } }; },
    async cancelContract() { return { ok: true, data: { contractId: 'ct-1', status: 'cancelled' } }; },
    async createProposal() { return { ok: true, data: { proposalId: 'p-1', status: 'open', requiredBps: 10000, requiredVoters: 2 } }; },
    async voteProposal() { return { ok: true, data: { proposalId: 'p-1', status: 'approved', yesBps: 10000, yesVoters: 2 } }; },
    async executeProposal() { return { ok: true, data: { proposalId: 'p-1', proposalType: 'dividend_distribution', status: 'executed', txId: 'tx-3' } }; },
    ...overrides,
  };
}

function makeGoogleProvider(
  result: Awaited<ReturnType<MultiplayerAuthProvider['getGoogleIdToken']>>,
): MultiplayerAuthProvider {
  return {
    getGoogleIdToken: jest.fn(async () => result),
    signOutNative: jest.fn(async () => {}),
  };
}

describe('Phase 2.3.1.3 multiplayer auth recovery, session persistence & onboarding (mocked)', () => {
  beforeEach(() => {
    jest.spyOn(console, 'info').mockImplementation(() => {});
    useMultiplayerStore.getState().resetForTests();
    resetMultiplayerSupabaseClientForTests();
    clearAuthDiagnostics();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('completes full new-player Google auth -> onboarding (avatar) -> ready dashboard with sanitized diagnostics', async () => {
    let created = false;
    const { client } = makeMockSupabaseClient();
    setMultiplayerSupabaseClientForTests(client);
    setMultiplayerApiForTests(
      makeMockApi({
        async getOwnProfile(uid) {
          if (!created) return { ok: true, data: null };
          return {
            ok: true,
            data: {
              id: uid,
              handle: 'new_boss',
              displayName: 'New Boss',
              avatarId: 'founder_02',
              preferredLang: 'es',
              playStyle: 'balanced',
              preferredDesk: 'any',
              lifecycleStatus: 'active',
              moderationStatus: 'clear',
            },
          };
        },
        async provisionProfile(handle, displayName, lang) {
          created = true;
          return {
            ok: true,
            data: {
              id: 'user-new',
              handle,
              displayName,
              avatarId: 'default_01',
              preferredLang: lang,
              playStyle: 'balanced',
              preferredDesk: 'any',
              lifecycleStatus: 'active',
              moderationStatus: 'clear',
            },
          };
        },
      }),
    );

    const provider = makeGoogleProvider({ ok: true, idToken: 'secret-fake-id-token-never-logged' });
    await useMultiplayerStore.getState().signInWithGoogle(provider, DEV_CONFIG);

    const afterAuth = useMultiplayerStore.getState();
    expect(afterAuth.session.status).toBe('signed_in');
    expect(afterAuth.authUiPhase).toBe('profile_setup_required');
    expect(afterAuth.profile).toBeNull();
    expect(afterAuth.isBusy).toBe(false);

    // Complete onboarding with custom avatar
    const ok = await useMultiplayerStore.getState().provisionProfile('new_boss', 'New Boss', 'es', 'founder_02');
    expect(ok).toBe(true);
    const afterOnboard = useMultiplayerStore.getState();
    expect(afterOnboard.authUiPhase).toBe('authenticated_ready');
    expect(afterOnboard.profile?.handle).toBe('new_boss');
    expect(afterOnboard.profile?.avatarId).toBe('founder_02');
    expect(afterOnboard.walletSnapshot?.balance).toBe('100.00');

    // Verify sanitized diagnostic stages contain zero tokens or IDs
    const history = getAuthDiagnosticHistory();
    expect(history.map((e) => e.stage)).toEqual([
      'GOOGLE_SIGN_IN_STARTED',
      'GOOGLE_ACCOUNT_SELECTED',
      'GOOGLE_ID_TOKEN_RECEIVED',
      'SUPABASE_AUTH_STARTED',
      'SUPABASE_AUTH_SUCCEEDED',
      'SESSION_STORAGE_SUCCEEDED',
      'PROFILE_FETCH_STARTED',
      'PROFILE_SETUP_REQUIRED',
      'PROFILE_CREATED',
      'PROFILE_FETCH_STARTED',
    ]);
    const serialized = JSON.stringify(history);
    expect(serialized).not.toContain('secret-fake-id-token-never-logged');
    expect(serialized).not.toContain('user-new');
  });

  it('restores existing player session and opens dashboard directly on cold start', async () => {
    const { client, emitAuthEvent } = makeMockSupabaseClient({
      getSession: async () => ({ data: { session: { user: { id: 'returning-user' } } }, error: null }),
    });
    setMultiplayerSupabaseClientForTests(client);
    setMultiplayerApiForTests(
      makeMockApi({
        async getOwnProfile(uid) {
          return {
            ok: true,
            data: {
              id: uid,
              handle: 'veteran_ceo',
              displayName: 'Veteran CEO',
              avatarId: 'ops_01',
              preferredLang: 'en',
              playStyle: 'balanced',
              preferredDesk: 'any',
              lifecycleStatus: 'active',
              moderationStatus: 'clear',
            },
          };
        },
      }),
    );

    await useMultiplayerStore.getState().initialize(DEV_CONFIG);
    const st = useMultiplayerStore.getState();
    expect(st.authUiPhase).toBe('authenticated_ready');
    expect(st.profile?.handle).toBe('veteran_ceo');
    expect(getAuthDiagnosticHistory().some((e) => e.stage === 'SESSION_RESTORED')).toBe(true);

    // Silent TOKEN_REFRESHED must preserve active profile & state
    emitAuthEvent('TOKEN_REFRESHED', { user: { id: 'returning-user' } });
    expect(useMultiplayerStore.getState().authUiPhase).toBe('authenticated_ready');
    expect(useMultiplayerStore.getState().profile?.handle).toBe('veteran_ceo');
  });

  it('catches session storage exception thrown by supabase _saveSession instead of hanging', async () => {
    const { client } = makeMockSupabaseClient({
      signInWithIdToken: async () => {
        throw new Error('Invalid key provided to SecureStore. Keys must not be empty...');
      },
    });
    setMultiplayerSupabaseClientForTests(client);
    setMultiplayerApiForTests(makeMockApi());

    await useMultiplayerStore.getState().signInWithGoogle(
      makeGoogleProvider({ ok: true, idToken: 'tok-123' }),
      DEV_CONFIG,
    );

    const st = useMultiplayerStore.getState();
    expect(st.isBusy).toBe(false);
    expect(st.authUiPhase).toBe('recoverable_error');
    expect(st.error?.code).toBe('secure_storage_failure');
    expect(st.session.userId).toBeNull();
  });

  it('handles cancellation gracefully with neutral notice and no alarming error', async () => {
    const { client } = makeMockSupabaseClient();
    setMultiplayerSupabaseClientForTests(client);
    await useMultiplayerStore.getState().signInWithGoogle(
      makeGoogleProvider({ ok: false, errorCode: 'user_cancelled' }),
      DEV_CONFIG,
    );

    const st = useMultiplayerStore.getState();
    expect(st.authUiPhase).toBe('signed_out');
    expect(st.authNotice).toBe('user_cancelled');
    expect(st.error).toBeNull();
    expect(st.isBusy).toBe(false);
  });

  it('maps missing ID token, Supabase rejection, wrong audience, and network timeout accurately', () => {
    expect(mapNativeGoogleSignInError({ message: 'Missing id token' })).toBe('invalid_id_token');
    expect(mapNativeGoogleSignInError({ code: 'IN_PROGRESS' })).toBe('sign_in_in_progress');
    expect(mapSupabaseAuthError({ message: 'Unacceptable audience in id_token' }).code).toBe('invalid_id_token');
    expect(mapSupabaseAuthError({ message: 'Invalid login credentials' }).code).toBe('invalid_credentials');
    expect(mapSupabaseAuthError({ message: 'timeout' }).code).toBe('timeout');
    expect(mapSupabaseAuthError({ message: 'Failed to fetch' }).code).toBe('network_unavailable');
    expect(mapSupabaseAuthError({ message: 'crypto.getRandomValues must be defined' }).code).toBe('secure_storage_failure');
  });

  it('handles duplicate username rejection during onboarding cleanly without losing auth session', async () => {
    setMultiplayerApiForTests(
      makeMockApi({
        async provisionProfile() {
          return { ok: false, error: { code: 'handle_unavailable', retryable: false } };
        },
      }),
    );
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'u-1', errorCode: null },
      authUiPhase: 'profile_setup_required',
    });

    const ok = await useMultiplayerStore.getState().provisionProfile('taken_name', 'Taken', 'en');
    expect(ok).toBe(false);
    expect(useMultiplayerStore.getState().error?.code).toBe('handle_unavailable');
    expect(useMultiplayerStore.getState().session.status).toBe('signed_in');
    expect(useMultiplayerStore.getState().authUiPhase).toBe('profile_setup_required');
  });

  it('prevents duplicate signInWithGoogle calls while an attempt is already in flight', async () => {
    let resolveToken!: (r: { ok: true; idToken: string }) => void;
    const provider: MultiplayerAuthProvider = {
      getGoogleIdToken: jest.fn(
        () => new Promise<{ ok: true; idToken: string }>((r) => { resolveToken = r; }),
      ),
      signOutNative: jest.fn(async () => {}),
    };
    const { client } = makeMockSupabaseClient();
    setMultiplayerSupabaseClientForTests(client);
    setMultiplayerApiForTests(makeMockApi());

    const p1 = useMultiplayerStore.getState().signInWithGoogle(provider, DEV_CONFIG);
    const p2 = useMultiplayerStore.getState().signInWithGoogle(provider, DEV_CONFIG);
    expect(useMultiplayerStore.getState().authUiPhase).toBe('opening_google_selector');
    expect(provider.getGoogleIdToken).toHaveBeenCalledTimes(1);

    resolveToken({ ok: true, idToken: 'tok-once' });
    await Promise.all([p1, p2]);
    expect(useMultiplayerStore.getState().authUiPhase).toBe('profile_setup_required');
  });

  it('does not flash profile onboarding when getOwnProfile fails due to network unavailability', async () => {
    setMultiplayerApiForTests(
      makeMockApi({
        async getOwnProfile() {
          return { ok: false, error: { code: 'network_unavailable', retryable: true } };
        },
      }),
    );
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'u-net', errorCode: null },
    });

    await useMultiplayerStore.getState().refreshAccount();
    const st = useMultiplayerStore.getState();
    expect(st.authUiPhase).toBe('network_unavailable');
    expect(st.error?.code).toBe('network_unavailable');
  });

  it('records sanitized operation, method, path, and HTTP status on profile permission denial (42501/403)', async () => {
    setMultiplayerApiForTests(
      makeMockApi({
        async getOwnProfile() {
          return {
            ok: false,
            error: { code: 'forbidden', retryable: false, httpStatus: 403 },
          };
        },
      }),
    );
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'private-uid-never-logged', errorCode: null },
    });

    await useMultiplayerStore.getState().refreshAccount();
    const st = useMultiplayerStore.getState();
    expect(st.authUiPhase).toBe('recoverable_error');
    expect(st.error?.code).toBe('forbidden');
    expect(st.lastAuthDiag).toMatchObject({
      stage: 'AUTH_STAGE_FAILED',
      operation: 'getOwnProfile',
      method: 'GET',
      path: '/rest/v1/profiles',
      httpStatus: 403,
      errorCode: 'forbidden',
    });
    expect(JSON.stringify(getAuthDiagnosticHistory())).not.toContain('private-uid-never-logged');
  });

  it('clears session and profile cleanly on signOut and allows re-signing in', async () => {
    const { client } = makeMockSupabaseClient();
    setMultiplayerSupabaseClientForTests(client);
    setMultiplayerApiForTests(
      makeMockApi({
        async getOwnProfile(uid) {
          return {
            ok: true,
            data: {
              id: uid,
              handle: 'relogin_ceo',
              displayName: 'Relogin CEO',
              avatarId: 'default_01',
              preferredLang: 'en',
              playStyle: 'balanced',
              preferredDesk: 'any',
              lifecycleStatus: 'active',
              moderationStatus: 'clear',
            },
          };
        },
      }),
    );

    const provider = makeGoogleProvider({ ok: true, idToken: 'tok-a' });
    await useMultiplayerStore.getState().signInWithGoogle(provider, DEV_CONFIG);
    expect(useMultiplayerStore.getState().authUiPhase).toBe('authenticated_ready');

    await useMultiplayerStore.getState().signOut(provider);
    expect(useMultiplayerStore.getState().authUiPhase).toBe('signed_out');
    expect(useMultiplayerStore.getState().profile).toBeNull();
    expect(provider.signOutNative).toHaveBeenCalledTimes(1);
  });
});
