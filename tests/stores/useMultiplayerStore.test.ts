import { setMultiplayerApiForTests, useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { getMultiplayerSupabaseClient, resetMultiplayerSupabaseClientForTests } from '@/services/multiplayer/supabaseClient';
import { resolveMultiplayerConfig } from '@/config/multiplayer';
import type { MultiplayerApi } from '@/services/multiplayer/api/multiplayerApi';

function createMockApi(overrides: Partial<MultiplayerApi> = {}): MultiplayerApi {
  return {
    async getOwnProfile(uid) {
      return {
        ok: true,
        data: {
          id: uid,
          handle: `h_${uid}`,
          displayName: uid,
          avatarId: 'default_01',
          preferredLang: 'en',
          playStyle: 'balanced',
          preferredDesk: 'any',
          lifecycleStatus: 'active',
          moderationStatus: 'clear',
        },
      };
    },
    async provisionProfile() { return { ok: false, error: { code: 'unexpected', retryable: false } }; },
    async updateProfile() { return { ok: false, error: { code: 'unexpected', retryable: false } }; },
    async getOwnWallet() {
      return { ok: true, data: { accountId: 'acc', balance: '0.00', updatedAt: '2026-12-30T00:00:00Z', syncedAtMs: 1 } };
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
    ...overrides,
  };
}

describe('useMultiplayerStore isolation, disabled flag & stale-response protection', () => {
  beforeEach(() => {
    useMultiplayerStore.getState().resetForTests();
    resetMultiplayerSupabaseClientForTests();
  });

  it('never creates a Supabase client when multiplayer is disabled or in production', () => {
    expect(getMultiplayerSupabaseClient(resolveMultiplayerConfig({ appEnv: 'development', enabled: 'false' }))).toBeNull();
    expect(
      getMultiplayerSupabaseClient(
        resolveMultiplayerConfig({
          appEnv: 'production',
          enabled: 'true',
          supabaseUrl: 'https://example.supabase.co',
          supabasePublishableKey: 'sb_publishable_123',
        }),
      ),
    ).toBeNull();
  });

  it('rejects stale wallet/profile responses after switching accounts or signing out (E06)', async () => {
    let resolveDelayedWallet!: (v: unknown) => void;
    const delayedWalletPromise = new Promise((res) => { resolveDelayedWallet = res; });

    setMultiplayerApiForTests(createMockApi({
      async getOwnWallet() {
        return (await delayedWalletPromise) as never;
      },
    }));

    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'user-a', errorCode: null },
    });
    const inflight = useMultiplayerStore.getState().refreshAccount();

    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 2, userId: 'user-b', errorCode: null },
      profile: null,
      walletSnapshot: null,
    });

    resolveDelayedWallet({
      ok: true,
      data: { accountId: 'acc-a', balance: '999999.00', updatedAt: '2026-12-30T00:00:00Z', syncedAtMs: 123 },
    });
    await inflight;

    expect(useMultiplayerStore.getState().session.userId).toBe('user-b');
    expect(useMultiplayerStore.getState().walletSnapshot).toBeNull();
  });

  it('discards stale social, company, and matchmaking responses after account switch (E06)', async () => {
    let resolveSocial!: (v: unknown) => void;
    let resolveSearch!: (v: unknown) => void;
    let resolveHub!: (v: unknown) => void;
    let resolveMatch!: (v: unknown) => void;

    setMultiplayerApiForTests(createMockApi({
      async getSocialOverview() { return (await new Promise<unknown>((r) => { resolveSocial = r; })) as never; },
      async searchPlayers() { return (await new Promise<unknown>((r) => { resolveSearch = r; })) as never; },
      async getMyCompanies() { return (await new Promise<unknown>((r) => { resolveHub = r; })) as never; },
      async startMatchmaking() { return (await new Promise<unknown>((r) => { resolveMatch = r; })) as never; },
    }));

    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'user-a', errorCode: null },
    });
    const p1 = useMultiplayerStore.getState().refreshSocial();
    const p2 = useMultiplayerStore.getState().searchPlayers('al');
    const p3 = useMultiplayerStore.getState().refreshCooperativeHub();
    const p4 = useMultiplayerStore.getState().startMatchmaking({
      preferredSector: 'tech_studio',
      preferredDesk: 'any',
      preferredSize: 4,
      preferredLang: 'en',
      playStyle: 'balanced',
    });

    // Switch to user-b
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 2, userId: 'user-b', errorCode: null },
      social: { friends: [], incomingRequests: [], outgoingRequests: [], blockedPlayers: [] },
      searchResults: [],
      myCompanies: [],
      matchmaking: { active: false, proposal: null },
    });

    resolveSocial({ ok: true, data: { friends: [{ id: 'secret-a', handle: 'secret_a', displayName: 'Secret A', avatarId: 'default_01', preferredLang: 'en', since: '' }], incomingRequests: [], outgoingRequests: [], blockedPlayers: [] } });
    resolveSearch({ ok: true, data: [{ id: 'sr-a', handle: 'sr_a', displayName: 'SR A', avatarId: 'default_01', preferredLang: 'en', playStyle: 'balanced', preferredDesk: 'any' }] });
    resolveHub({ ok: true, data: [{ id: 'co-a', name: 'Private A', sectorId: 'tech_studio', visibility: 'private', status: 'recruiting', memberCount: 1, maxMembers: 4, ownershipFinalized: false, preferredLang: 'en', playStyle: 'balanced', myOwnershipBps: 10000, myDesks: ['ceo'], isFounder: true }] });
    resolveMatch({ ok: true, data: { active: true, requestId: 'mm-a', status: 'searching', proposal: null } });

    await Promise.all([p1, p2, p3, p4]);
    const st = useMultiplayerStore.getState();
    expect(st.social.friends).toHaveLength(0);
    expect(st.searchResults).toHaveLength(0);
    expect(st.myCompanies).toHaveLength(0);
    expect(st.matchmaking.active).toBe(false);
  });

  it('reuses caller-supplied operationId when retrying company creation (E07)', async () => {
    const seenOps: string[] = [];
    setMultiplayerApiForTests(createMockApi({
      async createCompany(input) {
        seenOps.push(input.operationId);
        return seenOps.length === 1
          ? { ok: false, error: { code: 'network_unavailable', retryable: true } }
          : { ok: true, data: { companyId: 'co-stable' } };
      },
    }));

    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'user-retry', errorCode: null },
    });
    const opId = '11111111-2222-4333-8444-555555555555';
    const first = await useMultiplayerStore.getState().createCompany({
      name: 'Retry Venture',
      sectorId: 'tech_studio',
      visibility: 'private',
      maxMembers: 4,
      preferredLang: 'en',
      playStyle: 'balanced',
    }, opId);
    expect(first).toBeNull();

    const second = await useMultiplayerStore.getState().createCompany({
      name: 'Retry Venture',
      sectorId: 'tech_studio',
      visibility: 'private',
      maxMembers: 4,
      preferredLang: 'en',
      playStyle: 'balanced',
    }, opId);
    expect(second).toBe('co-stable');
    expect(seenOps).toEqual([opId, opId]);
  });

  it('clears all multiplayer social/company state on signOut without touching solo data (E08)', async () => {
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 3, userId: 'user-x', errorCode: null },
      social: { friends: [{ id: 'f1', handle: 'f1', displayName: 'F1', avatarId: 'default_01', preferredLang: 'en', since: '' }], incomingRequests: [], outgoingRequests: [], blockedPlayers: [] },
      myCompanies: [{ id: 'c1', name: 'Co1', sectorId: 'tech_studio', visibility: 'private', status: 'recruiting', memberCount: 1, maxMembers: 4, ownershipFinalized: false, preferredLang: 'en', playStyle: 'balanced', myOwnershipBps: 10000, myDesks: ['ceo'], isFounder: true }],
    });
    await useMultiplayerStore.getState().signOut({
      getGoogleIdToken: async () => ({ ok: false, errorCode: 'user_cancelled' }),
      signOutNative: async () => {},
    });
    const st = useMultiplayerStore.getState();
    expect(st.session.status).toBe('signed_out');
    expect(st.social.friends).toHaveLength(0);
    expect(st.myCompanies).toHaveLength(0);
  });
});
