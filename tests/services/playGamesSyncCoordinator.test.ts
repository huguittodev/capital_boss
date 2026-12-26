import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { PLAY_GAMES_ACHIEVEMENT_MAP } from '@/config/playGamesAchievementMap';
import { bindPlayGamesSaveOwner, createInitialGameState, type GameState } from '@/engine';
import type { PlayGamesService } from '@/services/playGames';
import {
  PlayGamesSyncCoordinator,
  SYNC_BASE_BACKOFF_MS,
  SYNC_BATCH_CONTINUATION_MS,
  SYNC_MAX_BACKOFF_MS,
  computeRetryBackoffMs,
  type SyncAuthSnapshot,
} from '@/services/playGamesSyncCoordinator';
import type { PlayGamesSyncUiState } from '@/stores/usePlayGamesSyncStore';

function createMockService(overrides: Partial<PlayGamesService> = {}): PlayGamesService {
  return {
    isAvailable: jest.fn(() => true),
    getCapabilities: jest.fn(async () => ({
      platform: 'android',
      supportedPlatform: true,
      nativeModuleAvailable: true,
      manifestConfigured: true,
      sdkInitialized: true,
      available: true,
      fallbackMode: 'native' as const,
    })),
    getSignInStatus: jest.fn(async () => ({
      available: true,
      signedIn: true,
      playerId: 'player_A',
      displayName: 'Boss A',
    })),
    getSignInStatusDetailed: jest.fn(async () => ({
      ok: true as const,
      data: { available: true, signedIn: true, playerId: 'player_A', displayName: 'Boss A' },
    })),
    signIn: jest.fn(async () => ({
      available: true,
      signedIn: true,
      playerId: 'player_A',
      displayName: 'Boss A',
    })),
    signInDetailed: jest.fn(async () => ({
      ok: true as const,
      data: { available: true, signedIn: true, playerId: 'player_A', displayName: 'Boss A' },
    })),
    unlockAchievement: jest.fn(async () => true),
    unlockAchievementDetailed: jest.fn(async () => ({
      ok: true as const,
      data: { unlocked: true, deliveryState: 'sdk_accepted' as const },
    })),
    setAchievementSteps: jest.fn(async () => true),
    setAchievementStepsDetailed: jest.fn(async (_id, steps) => ({
      ok: true as const,
      data: { unlocked: false, steps, deliveryState: 'sdk_accepted' as const },
    })),
    loadAchievementsDetailed: jest.fn(async () => ({
      ok: true as const,
      data: { isStale: false, items: [] },
    })),
    showAchievementsUI: jest.fn(async () => true),
    showAchievementsUIDetailed: jest.fn(async () => ({
      ok: true as const,
      data: { shown: true },
    })),
    saveCloudSnapshot: jest.fn(async () => ({ ok: false, reason: 'not_available' as const })),
    loadCloudSnapshot: jest.fn(async () => ({ ok: false, reason: 'not_available' as const })),
    ...overrides,
  };
}

function createHarness(
  initialState: GameState,
  initialAuth: SyncAuthSnapshot,
  service: PlayGamesService,
  extra?: {
    readonly onAccountMismatch?: () => void;
    readonly bindSaveOwner?: (
      playerId: string,
    ) => Promise<{ readonly ok: boolean; readonly reason?: string }>;
  },
) {
  let state = initialState;
  let auth = initialAuth;
  let now = 1_000_000;
  let stateGen = 0;
  let ui: {
    syncState: PlayGamesSyncUiState;
    pendingCount: number;
    lastErrorCode: string | null;
    nextRetryAtMs: number | null;
    bindingInProgress: boolean;
    openingUi: boolean;
    userDeclinedBindThisSession: boolean;
  } = {
    syncState: 'idle',
    pendingCount: 0,
    lastErrorCode: null,
    nextRetryAtMs: null,
    bindingInProgress: false,
    openingUi: false,
    userDeclinedBindThisSession: false,
  };
  const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
  const flushSave = jest.fn(async () => undefined);

  const coordinator = new PlayGamesSyncCoordinator({
    getService: () => service,
    getMappings: () => PLAY_GAMES_ACHIEVEMENT_MAP,
    getGameState: () => state,
    getStateGeneration: () => stateGen,
    getAuthSnapshot: () => auth,
    applyGameStateUpdate: async (updater) => {
      state = updater(state);
    },
    bindSaveOwner:
      extra?.bindSaveOwner ??
      (async (playerId) => {
        const res = bindPlayGamesSaveOwner(state, playerId, now);
        if (!res.ok) return { ok: false, reason: res.reason };
        state = res.state;
        return { ok: true };
      }),
    flushSave,
    setSyncUi: (partial) => {
      ui = { ...ui, ...partial };
    },
    getSyncUi: () => ({ nextRetryAtMs: ui.nextRetryAtMs, syncState: ui.syncState }),
    nowMs: () => now,
    onAccountMismatch: extra?.onAccountMismatch,
    jitterFn: () => 0,
    scheduleTimer: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      timers.push(entry);
      return entry as unknown as ReturnType<typeof setTimeout>;
    },
    clearScheduledTimer: (handle) => {
      (handle as unknown as { cleared: boolean }).cleared = true;
    },
  });

  return {
    coordinator,
    flushSave,
    timers,
    getState: () => state,
    setState: (next: GameState) => {
      state = next;
    },
    setAuth: (next: SyncAuthSnapshot) => {
      auth = next;
    },
    advanceTime: (ms: number) => {
      now += ms;
    },
    bumpStateGen: () => {
      stateGen += 1;
    },
    getUi: () => ui,
  };
}

describe('services/playGamesSyncCoordinator (Phase 1.4)', () => {
  it('blocks auto-upload on unbound save until explicit confirmation, and blocks mismatch completely', async () => {
    const base = createInitialGameState(1, 1000);
    const withAch: GameState = {
      ...base,
      achievements: {
        ...base.achievements!,
        unlocked: [{ id: 'first_business', unlockedAtMs: 1000, syncedToPlayGames: false }],
      },
    };
    const svc = createMockService();
    const h = createHarness(
      withAch,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );

    const beforeBind = await h.coordinator.runSyncNow('resume');
    expect(beforeBind.state).toBe('paused_unbound');
    expect(svc.unlockAchievementDetailed).not.toHaveBeenCalled();

    h.coordinator.declineBindForSession();
    expect(h.getUi().userDeclinedBindThisSession).toBe(true);
    expect(svc.unlockAchievementDetailed).not.toHaveBeenCalled();

    const bindRes = await h.coordinator.confirmBindCurrentAccount();
    expect(bindRes).toEqual({ ok: true });
    expect(h.getState().playGamesSync?.ownerPlayerId).toBe('player_A');
    expect(svc.unlockAchievementDetailed).toHaveBeenCalledTimes(1);
    expect(h.getState().playGamesSync?.records.first_business?.status).toBe('sdk_accepted');

    // Switching to player_B pauses sync without uploading or mutating owner
    h.setAuth({ available: true, signedIn: true, playerId: 'player_B', sessionGeneration: 2 });
    const mismatch = await h.coordinator.runSyncNow('resume');
    expect(mismatch.state).toBe('paused_mismatch');
    expect(h.getState().playGamesSync?.ownerPlayerId).toBe('player_A');
    expect(svc.unlockAchievementDetailed).toHaveBeenCalledTimes(1);
  });

  it('aborts mid-batch and discards stale callback when account switches during submission', async () => {
    const base = createInitialGameState(2, 1000);
    const bound = bindPlayGamesSaveOwner(
      {
        ...base,
        achievements: {
          ...base.achievements!,
          unlocked: [
            { id: 'first_business', unlockedAtMs: 1000, syncedToPlayGames: false },
            { id: 'first_car', unlockedAtMs: 1100, syncedToPlayGames: false },
          ],
        },
      },
      'player_A',
      1000,
    );
    if (!bound.ok) throw new Error('bind failed');

    let resolveFirst!: () => void;
    const svc = createMockService({
      unlockAchievementDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { unlocked: true; deliveryState: 'sdk_accepted' };
          }>((resolve) => {
            resolveFirst = () =>
              resolve({ ok: true, data: { unlocked: true, deliveryState: 'sdk_accepted' } });
          }),
      ),
    });

    const h = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );

    const runPromise = h.coordinator.runSyncNow('manual');
    await Promise.resolve();
    await Promise.resolve();

    // Switch account mid-flight BEFORE first callback resolves
    h.setAuth({ available: true, signedIn: true, playerId: 'player_B', sessionGeneration: 2 });
    resolveFirst();
    const summary = await runPromise;

    expect(summary.state).toBe('paused_mismatch');
    expect(svc.unlockAchievementDetailed).toHaveBeenCalledTimes(1);
    expect(h.getState().playGamesSync?.records.first_business).toBeUndefined();
    expect(h.getState().playGamesSync?.records.first_car).toBeUndefined();
  });

  it('handles offline transient backoff, permanent errors, coalescing, and manual retry', async () => {
    expect(computeRetryBackoffMs(0, () => 0)).toBe(SYNC_BASE_BACKOFF_MS);
    expect(computeRetryBackoffMs(20, () => 0.2)).toBe(SYNC_MAX_BACKOFF_MS);

    const base = createInitialGameState(3, 1000);
    const bound = bindPlayGamesSaveOwner(
      {
        ...base,
        achievements: {
          ...base.achievements!,
          unlocked: [{ id: 'first_business', unlockedAtMs: 1000, syncedToPlayGames: false }],
        },
      },
      'player_A',
      1000,
    );
    if (!bound.ok) throw new Error('bind failed');

    const svc = createMockService({
      unlockAchievementDetailed: jest
        .fn()
        .mockResolvedValueOnce({ ok: false, code: 'network_error', message: 'offline' })
        .mockResolvedValue({
          ok: true,
          data: { unlocked: true, deliveryState: 'remotely_confirmed' },
        }),
    });

    const h = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );

    const failRun = await h.coordinator.runSyncNow('resume');
    expect(failRun.state).toBe('error_transient');
    expect(failRun.failedTransient).toBe(1);
    expect(h.getUi().nextRetryAtMs).not.toBeNull();

    // Immediate non-manual retry respects backoff
    const skipped = await h.coordinator.runSyncNow('resume');
    expect(skipped.executed).toBe(false);
    expect(svc.unlockAchievementDetailed).toHaveBeenCalledTimes(1);

    // Advance past backoff -> syncs both `first_business` (standard) and `obsidian_legend` (1/69 incremental)
    h.advanceTime(SYNC_BASE_BACKOFF_MS + 100);
    const okRun = await h.coordinator.runSyncNow('resume');
    expect(okRun.state).toBe('synced');
    expect(okRun.succeeded).toBe(2);
    expect(h.getState().playGamesSync?.records.first_business?.status).toBe('remotely_confirmed');
    expect(h.getState().playGamesSync?.records.obsidian_legend?.syncedSteps).toBe(1);

    // Progress debouncing coalesces repeated calls into a single timer
    h.coordinator.requestSync('progress');
    h.coordinator.requestSync('progress');
    h.coordinator.requestSync('progress');
    expect(h.timers.filter((t) => !t.cleared)).toHaveLength(1);
    // Unlock upgrades the pending progress timer
    h.coordinator.requestSync('unlock');
    expect(h.timers.filter((t) => !t.cleared)).toHaveLength(1);
    h.coordinator.dispose();
  });

  it('opens native achievements UI safely and treats cancellation as non-error', async () => {
    const svc = createMockService({
      showAchievementsUIDetailed: jest.fn(async () => ({
        ok: false as const,
        code: 'cancelled' as const,
        message: 'Closed by user',
      })),
    });
    const h = createHarness(
      createInitialGameState(4, 1000),
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );
    await expect(h.coordinator.openNativeAchievementsUI()).resolves.toEqual({ ok: true });
    expect(h.getUi().openingUi).toBe(false);
  });

  it('converges all 70 historical achievements across continuation batches of 10', async () => {
    const base = createInitialGameState(10, 1000);
    const bound = bindPlayGamesSaveOwner(
      {
        ...base,
        achievements: {
          ...base.achievements!,
          unlocked: ACHIEVEMENTS_CATALOG.map((spec, idx) => ({
            id: spec.id,
            unlockedAtMs: 1000 + idx,
            syncedToPlayGames: false,
          })),
        },
      },
      'player_A',
      1000,
    );
    if (!bound.ok) throw new Error('bind failed');

    const svc = createMockService({
      setAchievementStepsDetailed: jest.fn(async (_id, steps) => ({
        ok: true as const,
        data: { unlocked: true, steps, deliveryState: 'remotely_confirmed' as const },
      })),
    });
    const h = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );

    const first = await h.coordinator.runSyncNow('bind');
    expect(first.attempted).toBe(10);
    expect(first.pendingRemaining).toBe(60);

    // Fire continuation timers until all 70 converge (6 more batches of 10)
    for (let batch = 0; batch < 6; batch += 1) {
      const cont = h.timers.find((t) => !t.cleared && t.ms === SYNC_BATCH_CONTINUATION_MS);
      expect(cont).toBeDefined();
      cont!.cleared = true;
      cont!.fn();
      await new Promise((r) => setTimeout(r, 0));
    }

    const totalCalls =
      (svc.unlockAchievementDetailed as jest.Mock).mock.calls.length +
      (svc.setAchievementStepsDetailed as jest.Mock).mock.calls.length;
    expect(totalCalls).toBe(70);
    expect(h.getUi().syncState).toBe('synced');
    expect(h.getUi().pendingCount).toBe(0);
    h.coordinator.dispose();
  });

  it('recovers automatically in foreground via scheduled retryTimer after transient failure', async () => {
    const base = createInitialGameState(11, 1000);
    const bound = bindPlayGamesSaveOwner(
      {
        ...base,
        achievements: {
          ...base.achievements!,
          unlocked: [{ id: 'first_business', unlockedAtMs: 1000, syncedToPlayGames: false }],
        },
      },
      'player_A',
      1000,
    );
    if (!bound.ok) throw new Error('bind failed');

    const svc = createMockService({
      unlockAchievementDetailed: jest
        .fn()
        .mockResolvedValueOnce({ ok: false, code: 'network_error', message: 'offline' })
        .mockResolvedValue({
          ok: true,
          data: { unlocked: true, deliveryState: 'remotely_confirmed' },
        }),
    });
    const h = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );

    const fail = await h.coordinator.runSyncNow('unlock');
    expect(fail.state).toBe('error_transient');

    const retryTimer = h.timers.find((t) => !t.cleared && t.ms === SYNC_BASE_BACKOFF_MS);
    expect(retryTimer).toBeDefined();
    h.advanceTime(SYNC_BASE_BACKOFF_MS);
    retryTimer!.cleared = true;
    retryTimer!.fn();
    await new Promise((r) => setTimeout(r, 0));

    expect(h.getUi().syncState).toBe('synced');
    expect(h.getState().playGamesSync?.records.first_business?.status).toBe('remotely_confirmed');
    h.coordinator.dispose();
  });

  it('aborts on account switch during reconciliation, save replacement, native account_mismatch, and failed durable bind', async () => {
    const base = createInitialGameState(12, 1000);
    const unboundWithAch: GameState = {
      ...base,
      achievements: {
        ...base.achievements!,
        unlocked: [{ id: 'first_business', unlockedAtMs: 1000, syncedToPlayGames: false }],
      },
    };
    const svc0 = createMockService();
    const bindFailHarness = createHarness(
      unboundWithAch,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc0,
      {
        bindSaveOwner: async () => ({ ok: false, reason: 'persistence_failed' }),
      },
    );
    const bindFail = await bindFailHarness.coordinator.confirmBindCurrentAccount();
    expect(bindFail).toEqual({ ok: false, reason: 'persistence_failed' });
    expect(svc0.unlockAchievementDetailed).not.toHaveBeenCalled();

    // Account switch during loadAchievementsDetailed (remote reconciliation)
    const bound = bindPlayGamesSaveOwner(unboundWithAch, 'player_A', 1000);
    if (!bound.ok) throw new Error('bind failed');
    let resolveLoad!: () => void;
    const svcLoad = createMockService({
      loadAchievementsDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { isStale: false; items: Array<{ remoteId: string; unlocked: boolean; incremental: boolean; currentSteps: null; totalSteps: null }> };
          }>((resolve) => {
            resolveLoad = () =>
              resolve({
                ok: true,
                data: {
                  isStale: false,
                  items: [
                    {
                      remoteId: PLAY_GAMES_ACHIEVEMENT_MAP.first_business!.remoteId!,
                      unlocked: true,
                      incremental: false,
                      currentSteps: null,
                      totalSteps: null,
                    },
                  ],
                },
              });
          }),
      ),
    });
    const hLoad = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svcLoad,
    );
    const loadRun = hLoad.coordinator.runSyncNow('manual');
    await Promise.resolve();
    hLoad.setAuth({ available: true, signedIn: true, playerId: 'player_B', sessionGeneration: 2 });
    resolveLoad();
    const loadSummary = await loadRun;
    expect(loadSummary.state).toBe('paused_mismatch');
    expect(hLoad.getState().playGamesSync?.records.first_business).toBeUndefined();

    // Save replacement (stateGeneration bump) + native account_mismatch
    const onAccountMismatch = jest.fn();
    const svcMismatch = createMockService({
      unlockAchievementDetailed: jest.fn(async () => ({
        ok: false as const,
        code: 'account_mismatch' as const,
        message: 'Mismatch',
      })),
    });
    const hMismatch = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svcMismatch,
      { onAccountMismatch },
    );
    const mismatchRun = await hMismatch.coordinator.runSyncNow('resume');
    expect(mismatchRun.state).toBe('paused_mismatch');
    expect(onAccountMismatch).toHaveBeenCalledTimes(1);

    // Save replacement mid-batch discards stale callback
    let resolveUnlock!: () => void;
    const svcGen = createMockService({
      unlockAchievementDetailed: jest.fn(
        () =>
          new Promise<{
            ok: true;
            data: { unlocked: true; deliveryState: 'sdk_accepted' };
          }>((resolve) => {
            resolveUnlock = () =>
              resolve({ ok: true, data: { unlocked: true, deliveryState: 'sdk_accepted' } });
          }),
      ),
    });
    const hGen = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svcGen,
    );
    const genRun = hGen.coordinator.runSyncNow('resume');
    await Promise.resolve();
    await Promise.resolve();
    hGen.bumpStateGen();
    resolveUnlock();
    await genRun;
    expect(hGen.getState().playGamesSync?.records.first_business).toBeUndefined();
  });

  it('keeps leading-edge coalescing under 20 rapid progress triggers so submissions are never postponed indefinitely', async () => {
    const base = createInitialGameState(13, 1000);
    const bound = bindPlayGamesSaveOwner(
      { ...base, profile: { ...base.profile, totalTaps: 12 } },
      'player_A',
      1000,
    );
    if (!bound.ok) throw new Error('bind failed');
    const svc = createMockService();
    const h = createHarness(
      bound.state,
      { available: true, signedIn: true, playerId: 'player_A', sessionGeneration: 1 },
      svc,
    );

    for (let i = 0; i < 20; i += 1) {
      h.coordinator.requestSync('progress');
    }
    const activeTimers = h.timers.filter((t) => !t.cleared);
    expect(activeTimers).toHaveLength(1);
    activeTimers[0]!.cleared = true;
    activeTimers[0]!.fn();
    await new Promise((r) => setTimeout(r, 0));

    expect(svc.setAchievementStepsDetailed).toHaveBeenCalledTimes(1);
    expect(svc.setAchievementStepsDetailed).toHaveBeenCalledWith(
      PLAY_GAMES_ACHIEVEMENT_MAP.taps_100!.remoteId,
      12,
      'player_A',
    );
    h.coordinator.dispose();
  });
});
