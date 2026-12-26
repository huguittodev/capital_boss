import type { PlayGamesCapabilityStatus, PlayGamesService } from '@/services/playGames';
import { usePlayGamesAuthStore } from '@/stores/usePlayGamesAuthStore';

const AVAILABLE_CAPABILITIES: PlayGamesCapabilityStatus = {
  platform: 'android',
  supportedPlatform: true,
  nativeModuleAvailable: true,
  manifestConfigured: true,
  sdkInitialized: true,
  available: true,
  fallbackMode: 'native',
};

const UNAVAILABLE_CAPABILITIES: PlayGamesCapabilityStatus = {
  platform: 'ios',
  supportedPlatform: false,
  nativeModuleAvailable: false,
  manifestConfigured: false,
  sdkInitialized: false,
  available: false,
  fallbackMode: 'noop',
  reason: 'unsupported_platform',
};

function createMockService(overrides: Partial<PlayGamesService> = {}): PlayGamesService {
  return {
    isAvailable: jest.fn(() => true),
    getCapabilities: jest.fn(async () => AVAILABLE_CAPABILITIES),
    getSignInStatus: jest.fn(async () => ({
      available: true,
      signedIn: false,
      playerId: null,
      displayName: null,
    })),
    getSignInStatusDetailed: jest.fn(async () => ({
      ok: true as const,
      data: { available: true, signedIn: false, playerId: null, displayName: null },
    })),
    signIn: jest.fn(async () => ({
      available: true,
      signedIn: false,
      playerId: null,
      displayName: null,
    })),
    signInDetailed: jest.fn(async () => ({
      ok: false as const,
      code: 'cancelled' as const,
      message: 'Cancelled',
    })),
    unlockAchievement: jest.fn(async () => false),
    unlockAchievementDetailed: jest.fn(async () => ({
      ok: false as const,
      code: 'not_implemented' as const,
      message: 'Phase 1.4',
    })),
    setAchievementSteps: jest.fn(async () => false),
    setAchievementStepsDetailed: jest.fn(async () => ({
      ok: false as const,
      code: 'not_implemented' as const,
      message: 'Phase 1.4',
    })),
    loadAchievementsDetailed: jest.fn(async () => ({
      ok: false as const,
      code: 'not_implemented' as const,
      message: 'Phase 1.4',
    })),
    showAchievementsUI: jest.fn(async () => false),
    showAchievementsUIDetailed: jest.fn(async () => ({
      ok: false as const,
      code: 'not_implemented' as const,
      message: 'Phase 1.4',
    })),
    saveCloudSnapshot: jest.fn(async () => ({ ok: false, reason: 'not_available' as const })),
    loadCloudSnapshot: jest.fn(async () => ({ ok: false, reason: 'not_available' as const })),
    ...overrides,
  };
}

describe('stores/usePlayGamesAuthStore (Phase 1.3)', () => {
  beforeEach(() => {
    usePlayGamesAuthStore.getState().resetSession();
  });

  it('handles silent startup checks across signed_in, signed_out, unavailable, and network_error', async () => {
    const signedInSvc = createMockService({
      getSignInStatusDetailed: jest.fn(async () => ({
        ok: true as const,
        data: { available: true, signedIn: true, playerId: 'player_A', displayName: 'Boss A' },
      })),
    });
    await usePlayGamesAuthStore.getState().checkSignInStatus(signedInSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_in',
      available: true,
      signedIn: true,
      playerId: 'player_A',
      displayName: 'Boss A',
      lastKnownPlayerId: 'player_A',
      accountSwitched: false,
    });

    const signedOutSvc = createMockService({
      getSignInStatusDetailed: jest.fn(async () => ({
        ok: false as const,
        code: 'not_signed_in' as const,
        message: 'Not signed in',
      })),
    });
    await usePlayGamesAuthStore.getState().checkSignInStatus(signedOutSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_out',
      available: true,
      signedIn: false,
      playerId: null,
      lastErrorCode: null,
    });

    const unavailableSvc = createMockService({
      getCapabilities: jest.fn(async () => UNAVAILABLE_CAPABILITIES),
    });
    await usePlayGamesAuthStore.getState().checkSignInStatus(unavailableSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'unavailable',
      available: false,
      signedIn: false,
      lastErrorCode: 'unsupported_platform',
    });

    const networkErrSvc = createMockService({
      getSignInStatusDetailed: jest.fn(async () => ({
        ok: false as const,
        code: 'network_error' as const,
        message: 'No network',
      })),
    });
    await usePlayGamesAuthStore.getState().checkSignInStatus(networkErrSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'error',
      available: true,
      signedIn: false,
      lastErrorCode: 'network_error',
    });
  });

  it('handles interactive signIn success, cancellation, error, and concurrency deduplication', async () => {
    let resolveSignIn!: () => void;
    const signInDetailed = jest.fn(
      () =>
        new Promise<{
          ok: true;
          data: { available: true; signedIn: true; playerId: string; displayName: string };
        }>((resolve) => {
          resolveSignIn = () =>
            resolve({
              ok: true,
              data: { available: true, signedIn: true, playerId: 'p_1', displayName: 'Tycoon' },
            });
        }),
    );
    const svc = createMockService({ signInDetailed });

    const p1 = usePlayGamesAuthStore.getState().signIn(svc);
    const p2 = usePlayGamesAuthStore.getState().signIn(svc);
    // While signing in, a silent check must wait/deduplicate instead of calling the bridge twice
    const p3 = usePlayGamesAuthStore.getState().checkSignInStatus(svc);
    await Promise.resolve();
    await Promise.resolve();
    resolveSignIn();
    await Promise.all([p1, p2, p3]);

    expect(signInDetailed).toHaveBeenCalledTimes(1);
    expect(svc.getSignInStatusDetailed).toHaveBeenCalledTimes(0);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_in',
      playerId: 'p_1',
      displayName: 'Tycoon',
    });

    const cancelSvc = createMockService({
      signInDetailed: jest.fn(async () => ({
        ok: false as const,
        code: 'cancelled' as const,
        message: 'User cancelled',
      })),
    });
    await usePlayGamesAuthStore.getState().signIn(cancelSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_out',
      signedIn: false,
      lastErrorCode: 'cancelled',
    });

    const errSvc = createMockService({
      signInDetailed: jest.fn(async () => ({
        ok: false as const,
        code: 'service_unavailable' as const,
        message: 'Unavailable',
      })),
    });
    await usePlayGamesAuthStore.getState().signIn(errSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'error',
      signedIn: false,
      lastErrorCode: 'service_unavailable',
    });
  });

  it('detects account switches (player_A -> player_B) and allows dismissing the notice', async () => {
    const playerASvc = createMockService({
      getSignInStatusDetailed: jest.fn(async () => ({
        ok: true as const,
        data: { available: true, signedIn: true, playerId: 'player_A', displayName: 'Alice' },
      })),
    });
    await usePlayGamesAuthStore.getState().checkSignInStatus(playerASvc);
    expect(usePlayGamesAuthStore.getState().accountSwitched).toBe(false);

    // Same account should NOT trigger accountSwitched
    await usePlayGamesAuthStore.getState().checkSignInStatus(playerASvc);
    expect(usePlayGamesAuthStore.getState().accountSwitched).toBe(false);

    // Switching to player_B MUST trigger accountSwitched with previousPlayerId = player_A
    const playerBSvc = createMockService({
      getSignInStatusDetailed: jest.fn(async () => ({
        ok: true as const,
        data: { available: true, signedIn: true, playerId: 'player_B', displayName: 'Bob' },
      })),
    });
    await usePlayGamesAuthStore.getState().checkSignInStatus(playerBSvc);
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_in',
      playerId: 'player_B',
      displayName: 'Bob',
      lastKnownPlayerId: 'player_B',
      accountSwitched: true,
      previousPlayerId: 'player_A',
    });

    usePlayGamesAuthStore.getState().dismissAccountSwitchNotice();
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      accountSwitched: false,
      previousPlayerId: null,
    });
  });

  it('ignores stale checkSignInStatus and signIn results after resetSession()', async () => {
    let resolveCheck!: () => void;
    const staleCheckSvc = createMockService({
      getSignInStatusDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { available: true; signedIn: true; playerId: string; displayName: string };
          }>((resolve) => {
            resolveCheck = () =>
              resolve({
                ok: true,
                data: { available: true, signedIn: true, playerId: 'stale_A', displayName: 'Stale A' },
              });
          }),
      ),
    });

    const checkPromise = usePlayGamesAuthStore.getState().checkSignInStatus(staleCheckSvc);
    await Promise.resolve();
    await Promise.resolve();
    usePlayGamesAuthStore.getState().resetSession();
    resolveCheck();
    await checkPromise;

    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'idle',
      signedIn: false,
      playerId: null,
      lastKnownPlayerId: null,
    });

    let resolveSignIn!: () => void;
    const staleSignInSvc = createMockService({
      signInDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { available: true; signedIn: true; playerId: string; displayName: string };
          }>((resolve) => {
            resolveSignIn = () =>
              resolve({
                ok: true,
                data: { available: true, signedIn: true, playerId: 'stale_B', displayName: 'Stale B' },
              });
          }),
      ),
    });

    const signInPromise = usePlayGamesAuthStore.getState().signIn(staleSignInSvc);
    await Promise.resolve();
    await Promise.resolve();
    usePlayGamesAuthStore.getState().resetSession();
    resolveSignIn();
    await signInPromise;

    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'idle',
      signedIn: false,
      playerId: null,
      lastKnownPlayerId: null,
    });
  });

  it('prevents a slower overlapping checkSignInStatus from overwriting a newer signIn() result', async () => {
    let resolveSlowCheck!: () => void;
    let resolveNewSignIn!: () => void;

    const svc = createMockService({
      getSignInStatusDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { available: true; signedIn: true; playerId: string; displayName: string };
          }>((resolve) => {
            resolveSlowCheck = () =>
              resolve({
                ok: true,
                data: { available: true, signedIn: true, playerId: 'old_player', displayName: 'Old' },
              });
          }),
      ),
      signInDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { available: true; signedIn: true; playerId: string; displayName: string };
          }>((resolve) => {
            resolveNewSignIn = () =>
              resolve({
                ok: true,
                data: { available: true, signedIn: true, playerId: 'new_player', displayName: 'New' },
              });
          }),
      ),
    });

    const slowCheck = usePlayGamesAuthStore.getState().checkSignInStatus(svc);
    await Promise.resolve();
    await Promise.resolve();

    const newerSignIn = usePlayGamesAuthStore.getState().signIn(svc);
    await Promise.resolve();
    await Promise.resolve();

    resolveNewSignIn();
    await newerSignIn;
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_in',
      playerId: 'new_player',
      displayName: 'New',
    });

    // Now the older check resolves — it MUST NOT overwrite new_player with old_player
    resolveSlowCheck();
    await slowCheck;
    expect(usePlayGamesAuthStore.getState()).toMatchObject({
      status: 'signed_in',
      playerId: 'new_player',
      displayName: 'New',
      accountSwitched: false,
    });
  });
});
