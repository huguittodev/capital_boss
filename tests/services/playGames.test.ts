import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import {
  NativePlayGamesAdapter,
  NoopPlayGamesService,
  createPlayGamesService,
  resolvePlayGamesAchievementId,
} from '@/services/playGames';

import type { CapitalBossPlayGamesNativeModule } from '../../modules/play-games';

function createMockNativeModule(
  overrides: Partial<CapitalBossPlayGamesNativeModule> = {},
): CapitalBossPlayGamesNativeModule {
  return {
    isAvailable: jest.fn(() => false),
    getCapabilitySnapshot: jest.fn(() => ({
      platform: 'android',
      nativeModuleAvailable: true,
      manifestConfigured: false,
      sdkInitialized: false,
      sdkVersion: '22.1.0',
    })),
    getSignInStatusAsync: jest.fn(async () => ({
      ok: false,
      code: 'not_configured',
      message: 'App ID missing.',
    })),
    signInAsync: jest.fn(async () => ({
      ok: false,
      code: 'not_configured',
      message: 'App ID missing.',
    })),
    unlockAchievementAsync: jest.fn(async () => ({
      ok: false,
      code: 'not_configured',
      message: 'App ID missing.',
    })),
    setAchievementStepsAsync: jest.fn(async () => ({
      ok: false,
      code: 'not_configured',
      message: 'App ID missing.',
    })),
    showAchievementsUIAsync: jest.fn(async () => ({
      ok: false,
      code: 'not_configured',
      message: 'App ID missing.',
    })),
    ...overrides,
  };
}

describe('services/playGames (Phase 1.1 Foundation)', () => {
  it('provides safe NoopPlayGamesService fallbacks on unsupported platforms and missing modules', async () => {
    const noop = new NoopPlayGamesService('ios', 'unsupported_platform');

    expect(noop.isAvailable()).toBe(false);
    await expect(noop.getCapabilities()).resolves.toMatchObject({
      platform: 'ios',
      supportedPlatform: false,
      nativeModuleAvailable: false,
      manifestConfigured: false,
      sdkInitialized: false,
      available: false,
      fallbackMode: 'noop',
      reason: 'unsupported_platform',
    });
    await expect(noop.getSignInStatus()).resolves.toEqual({
      available: false,
      signedIn: false,
      playerId: null,
      displayName: null,
    });
    await expect(noop.getSignInStatusDetailed()).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    await expect(noop.signInDetailed()).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    await expect(noop.unlockAchievement('CgkI_test')).resolves.toBe(false);
    await expect(noop.unlockAchievementDetailed('CgkI_test')).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    await expect(noop.setAchievementSteps('CgkI_test', 5)).resolves.toBe(false);
    await expect(noop.setAchievementStepsDetailed('CgkI_test', 5)).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    await expect(noop.showAchievementsUI()).resolves.toBe(false);
    await expect(noop.showAchievementsUIDetailed()).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    await expect(noop.loadAchievementsDetailed(true)).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    await expect(noop.saveCloudSnapshot('{}', 'test', 0)).resolves.toEqual({
      ok: false,
      reason: 'not_available',
    });
    await expect(noop.loadCloudSnapshot()).resolves.toEqual({
      ok: false,
      reason: 'not_available',
    });
  });

  it('selects NoopPlayGamesService on web, iOS, and Android without a linked native module', async () => {
    const iosSvc = createPlayGamesService({ platformOS: 'ios', nativeModule: createMockNativeModule() });
    const webSvc = createPlayGamesService({ platformOS: 'web', nativeModule: createMockNativeModule() });
    const androidNoMod = createPlayGamesService({ platformOS: 'android', nativeModule: null });

    await expect(iosSvc.getCapabilities()).resolves.toMatchObject({
      fallbackMode: 'noop',
      reason: 'unsupported_platform',
    });
    await expect(webSvc.getCapabilities()).resolves.toMatchObject({
      fallbackMode: 'noop',
      reason: 'unsupported_platform',
    });
    await expect(androidNoMod.getCapabilities()).resolves.toMatchObject({
      supportedPlatform: true,
      nativeModuleAvailable: false,
      fallbackMode: 'noop',
      reason: 'native_module_missing',
    });
  });

  it('reports not_configured cleanly when Android native module exists without Play Console APP_ID', async () => {
    const nativeModule = createMockNativeModule();
    const adapter = new NativePlayGamesAdapter(nativeModule);

    expect(adapter.isAvailable()).toBe(false);
    await expect(adapter.getCapabilities()).resolves.toEqual({
      platform: 'android',
      supportedPlatform: true,
      nativeModuleAvailable: true,
      manifestConfigured: false,
      sdkInitialized: false,
      available: false,
      fallbackMode: 'noop',
      reason: 'not_configured',
    });
    await expect(adapter.unlockAchievementDetailed('CgkI_test')).resolves.toMatchObject({
      ok: false,
      code: 'not_configured',
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_test', 3)).resolves.toMatchObject({
      ok: false,
      code: 'not_configured',
    });
    await expect(adapter.showAchievementsUI()).resolves.toBe(false);
  });

  it('reports guarded not_implemented stubs when SDK is initialized in Phase 1.1', async () => {
    const nativeModule = createMockNativeModule({
      isAvailable: jest.fn(() => true),
      getCapabilitySnapshot: jest.fn(() => ({
        platform: 'android',
        nativeModuleAvailable: true,
        manifestConfigured: true,
        sdkInitialized: true,
        sdkVersion: '22.1.0',
      })),
      unlockAchievementAsync: jest.fn(async () => ({
        ok: false,
        code: 'not_implemented',
        message: 'Scheduled for Phase 1.4.',
      })),
      setAchievementStepsAsync: jest.fn(async () => ({
        ok: false,
        code: 'not_implemented',
        message: 'Scheduled for Phase 1.4.',
      })),
    });

    const adapter = createPlayGamesService({ platformOS: 'android', nativeModule });
    expect(adapter.isAvailable()).toBe(true);
    await expect(adapter.getCapabilities()).resolves.toMatchObject({
      available: true,
      fallbackMode: 'native',
      manifestConfigured: true,
      sdkInitialized: true,
    });
    await expect(adapter.unlockAchievementDetailed('CgkI_test')).resolves.toMatchObject({
      ok: false,
      code: 'not_implemented',
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_test', 2)).resolves.toMatchObject({
      ok: false,
      code: 'not_implemented',
    });
  });

  it('catches native bridge exceptions safely and validates achievement IDs and step counts', async () => {
    const throwingModule = createMockNativeModule({
      isAvailable: jest.fn(() => {
        throw new Error('bridge crash');
      }),
      getCapabilitySnapshot: jest.fn(() => {
        throw new Error('snapshot crash');
      }),
      unlockAchievementAsync: jest.fn(async () => {
        throw new Error('unlock crash');
      }),
      setAchievementStepsAsync: jest.fn(async () => {
        throw new Error('steps crash');
      }),
    });

    const adapter = new NativePlayGamesAdapter(throwingModule);
    expect(adapter.isAvailable()).toBe(false);
    await expect(adapter.getCapabilities()).resolves.toMatchObject({
      fallbackMode: 'noop',
      available: false,
    });
    await expect(adapter.unlockAchievementDetailed('   ')).resolves.toMatchObject({
      ok: false,
      code: 'invalid_achievement_id',
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_valid', 0)).resolves.toMatchObject({
      ok: false,
      code: 'invalid_achievement_id',
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_valid', 1.5)).resolves.toMatchObject({
      ok: false,
      code: 'invalid_achievement_id',
    });
    await expect(adapter.unlockAchievementDetailed('CgkI_valid')).resolves.toEqual({
      ok: false,
      code: 'unknown_error',
      message: 'unlock crash',
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_valid', 3)).resolves.toEqual({
      ok: false,
      code: 'unknown_error',
      message: 'steps crash',
    });
  });

  it('preserves all 70 unique achievement playGamesEnvKey mappings without modifying the catalog', () => {
    expect(ACHIEVEMENTS_CATALOG).toHaveLength(70);
    const keys = new Set(ACHIEVEMENTS_CATALOG.map((spec) => spec.playGamesEnvKey));
    expect(keys.size).toBe(70);
    for (const key of keys) {
      expect(key).toMatch(/^EXPO_PUBLIC_PG_ACH_[A-Z0-9_]+$/);
    }

    expect(
      resolvePlayGamesAchievementId('net_worth_1k', {
        EXPO_PUBLIC_PG_ACH_NET_WORTH_1K: '  CgkI12345  ',
      }),
    ).toBe('CgkI12345');
    expect(
      resolvePlayGamesAchievementId('net_worth_1k', {
        EXPO_PUBLIC_PG_ACH_NET_WORTH_1K: '   ',
      }),
    ).toBe('CgkIqIrr3JwEEAIQQw');
    expect(resolvePlayGamesAchievementId('unknown_id', {})).toBeNull();
  });

  it('handles Phase 1.3 getSignInStatusDetailed and signInDetailed outcomes cleanly', async () => {
    const readyBase = {
      isAvailable: jest.fn(() => true),
      getCapabilitySnapshot: jest.fn(() => ({
        platform: 'android',
        nativeModuleAvailable: true,
        manifestConfigured: true,
        sdkInitialized: true,
        sdkVersion: '22.1.0',
      })),
    };

    const signedInAdapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        ...readyBase,
        getSignInStatusAsync: jest.fn(async () => ({
          ok: true,
          data: { signedIn: true, playerId: 'p_123', displayName: 'CapitalBoss' },
        })),
        signInAsync: jest.fn(async () => ({
          ok: true,
          data: { signedIn: true, playerId: 'p_123', displayName: 'CapitalBoss' },
        })),
      }),
    );

    await expect(signedInAdapter.getSignInStatusDetailed()).resolves.toEqual({
      ok: true,
      data: {
        available: true,
        signedIn: true,
        playerId: 'p_123',
        displayName: 'CapitalBoss',
      },
    });
    await expect(signedInAdapter.signInDetailed()).resolves.toEqual({
      ok: true,
      data: {
        available: true,
        signedIn: true,
        playerId: 'p_123',
        displayName: 'CapitalBoss',
      },
    });

    const cancelledAdapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        ...readyBase,
        signInAsync: jest.fn(async () => ({
          ok: false,
          code: 'cancelled',
          message: 'User cancelled.',
        })),
      }),
    );
    await expect(cancelledAdapter.signInDetailed()).resolves.toEqual({
      ok: false,
      code: 'cancelled',
      message: 'User cancelled.',
    });

    const networkErrAdapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        ...readyBase,
        getSignInStatusAsync: jest.fn(async () => ({
          ok: false,
          code: 'network_error',
          message: 'Offline.',
        })),
      }),
    );
    await expect(networkErrAdapter.getSignInStatusDetailed()).resolves.toEqual({
      ok: false,
      code: 'network_error',
      message: 'Offline.',
    });

    const unavailableAdapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        ...readyBase,
        getSignInStatusAsync: jest.fn(async () => ({
          ok: false,
          code: 'service_unavailable',
          message: 'No Activity.',
        })),
        signInAsync: jest.fn(async () => ({
          ok: false,
          code: 'not_signed_in',
          message: 'Sign in required.',
        })),
      }),
    );
    await expect(unavailableAdapter.getSignInStatusDetailed()).resolves.toMatchObject({
      ok: false,
      code: 'service_unavailable',
    });
    await expect(unavailableAdapter.signInDetailed()).resolves.toMatchObject({
      ok: false,
      code: 'not_signed_in',
    });

    const throwingAdapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        ...readyBase,
        getSignInStatusAsync: jest.fn(async () => {
          throw new Error('auth check boom');
        }),
        signInAsync: jest.fn(async () => {
          throw new Error('sign in boom');
        }),
      }),
    );
    await expect(throwingAdapter.getSignInStatusDetailed()).resolves.toEqual({
      ok: false,
      code: 'unknown_error',
      message: 'auth check boom',
    });
    await expect(throwingAdapter.signInDetailed()).resolves.toEqual({
      ok: false,
      code: 'unknown_error',
      message: 'sign in boom',
    });
  });

  it('supports Phase 1.4 unlock/steps deliveryState, bounds check, loadAchievementsDetailed, and showAchievementsUIDetailed', async () => {
    const adapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        isAvailable: jest.fn(() => true),
        getCapabilitySnapshot: jest.fn(() => ({
          platform: 'android',
          nativeModuleAvailable: true,
          manifestConfigured: true,
          sdkInitialized: true,
          sdkVersion: '22.1.0',
        })),
        unlockAchievementAsync: jest.fn(async () => ({
          ok: true,
          data: { unlocked: true, deliveryState: 'remotely_confirmed' as const },
        })),
        setAchievementStepsAsync: jest.fn(async () => ({
          ok: true,
          data: { unlocked: true, steps: 10, deliveryState: 'sdk_accepted' as const },
        })),
        loadAchievementsAsync: jest.fn(async () => ({
          ok: true,
          data: {
            isStale: false,
            items: [
              {
                remoteId: 'CgkI_abc',
                unlocked: true,
                incremental: false,
                currentSteps: null,
                totalSteps: null,
              },
            ],
          },
        })),
        showAchievementsUIAsync: jest.fn(async () => ({
          ok: true,
          data: { shown: true, resultCode: 0 },
        })),
      }),
    );

    await expect(adapter.unlockAchievementDetailed('CgkI_abc')).resolves.toEqual({
      ok: true,
      data: { unlocked: true, deliveryState: 'remotely_confirmed' },
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_inc', 10001)).resolves.toMatchObject({
      ok: false,
      code: 'invalid_achievement_id',
    });
    await expect(adapter.setAchievementStepsDetailed('CgkI_inc', 10)).resolves.toEqual({
      ok: true,
      data: { unlocked: true, steps: 10, deliveryState: 'sdk_accepted' },
    });
    await expect(adapter.loadAchievementsDetailed(true)).resolves.toEqual({
      ok: true,
      data: {
        isStale: false,
        items: [
          {
            remoteId: 'CgkI_abc',
            unlocked: true,
            incremental: false,
            currentSteps: null,
            totalSteps: null,
          },
        ],
      },
    });
    await expect(adapter.showAchievementsUIDetailed()).resolves.toEqual({
      ok: true,
      data: { shown: true },
    });
    await expect(adapter.showAchievementsUI()).resolves.toBe(true);
  });

  it('forwards expectedPlayerId to native bridge and normalizes account_mismatch errors', async () => {
    const unlockAchievementAsync = jest.fn(async () => ({
      ok: false,
      code: 'account_mismatch',
      message: 'Active player differs.',
    }));
    const setAchievementStepsAsync = jest.fn(async () => ({
      ok: true,
      data: { unlocked: false, steps: 4, deliveryState: 'sdk_accepted' as const },
    }));
    const loadAchievementsAsync = jest.fn(async () => ({
      ok: true,
      data: { isStale: true, items: [] },
    }));
    const adapter = new NativePlayGamesAdapter(
      createMockNativeModule({
        isAvailable: jest.fn(() => true),
        getCapabilitySnapshot: jest.fn(() => ({
          platform: 'android',
          nativeModuleAvailable: true,
          manifestConfigured: true,
          sdkInitialized: true,
          sdkVersion: '22.1.0',
        })),
        unlockAchievementAsync,
        setAchievementStepsAsync,
        loadAchievementsAsync,
      }),
    );

    await expect(adapter.unlockAchievementDetailed('CgkI_abc', ' player_A ')).resolves.toEqual({
      ok: false,
      code: 'account_mismatch',
      message: 'Active player differs.',
    });
    expect(unlockAchievementAsync).toHaveBeenCalledWith('CgkI_abc', 'player_A');

    await expect(adapter.setAchievementStepsDetailed('CgkI_inc', 4, 'player_A')).resolves.toEqual({
      ok: true,
      data: { unlocked: false, steps: 4, deliveryState: 'sdk_accepted' },
    });
    expect(setAchievementStepsAsync).toHaveBeenCalledWith('CgkI_inc', 4, 'player_A');

    await expect(adapter.loadAchievementsDetailed(false, 'player_A')).resolves.toEqual({
      ok: true,
      data: { isStale: true, items: [] },
    });
    expect(loadAchievementsAsync).toHaveBeenCalledWith(false, 'player_A');
  });
});
