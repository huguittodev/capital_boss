import { setMultiplayerApiForTests, useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { getMultiplayerSupabaseClient, resetMultiplayerSupabaseClientForTests } from '@/services/multiplayer/supabaseClient';
import { resolveMultiplayerConfig } from '@/config/multiplayer';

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

  it('rejects stale wallet/profile responses after switching accounts or signing out', async () => {
    let resolveDelayedWallet!: (v: unknown) => void;
    const delayedWalletPromise = new Promise((res) => { resolveDelayedWallet = res; });

    setMultiplayerApiForTests({
      async getOwnProfile(uid) {
        return {
          ok: true,
          data: {
            id: uid,
            handle: `h_${uid}`,
            displayName: uid,
            avatarId: 'default_01',
            preferredLang: 'en',
            lifecycleStatus: 'active',
            moderationStatus: 'clear',
          },
        };
      },
      async provisionProfile() {
        return { ok: false, error: { code: 'unexpected', retryable: false } };
      },
      async updateProfile() {
        return { ok: false, error: { code: 'unexpected', retryable: false } };
      },
      async getOwnWallet() {
        return (await delayedWalletPromise) as never;
      },
      async getOperationResult() {
        return { ok: true, data: { found: false } };
      },
      async requestAccountDeletion() {
        return { ok: true, data: { lifecycleStatus: 'deletion_requested', pendingCompanyDeparture: false } };
      },
    });

    // Simulate signed-in user-a starting refreshAccount
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 1, userId: 'user-a', errorCode: null },
    });
    const inflight = useMultiplayerStore.getState().refreshAccount();

    // Before wallet resolves, user signs out and switches to user-b!
    useMultiplayerStore.setState({
      session: { status: 'signed_in', sessionGeneration: 2, userId: 'user-b', errorCode: null },
      profile: null,
      walletSnapshot: null,
    });

    // Now user-a's stale wallet response arrives -> MUST be ignored!
    resolveDelayedWallet({
      ok: true,
      data: { accountId: 'acc-a', balance: '999999.00', updatedAt: '2026-12-30T00:00:00Z', syncedAtMs: 123 },
    });
    await inflight;

    expect(useMultiplayerStore.getState().session.userId).toBe('user-b');
    expect(useMultiplayerStore.getState().walletSnapshot).toBeNull();
  });
});
