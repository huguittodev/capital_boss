import { PLAY_GAMES_ACHIEVEMENT_MAP } from '@/config/playGamesAchievementMap';
import {
  applyPlayGamesSyncOutcome,
  bindPlayGamesSaveOwner,
  computeIncrementalStepDeltaThreshold,
  computePendingPlayGamesSyncOps,
  createInitialGameState,
  evaluateAchievements,
  normalizePlayGamesSyncMetadata,
  reconcileRemotePlayGamesAchievements,
  resolvePlayGamesOwnershipStatus,
  type GameState,
} from '@/engine';

function makeUnlockedState(achievementIds: readonly string[], syncedLegacy = false): GameState {
  const base = createInitialGameState(12345, 1_700_000_000_000);
  return {
    ...base,
    achievements: {
      ...base.achievements!,
      unlocked: achievementIds.map((id, idx) => ({
        id,
        unlockedAtMs: 1_700_000_000_000 + idx * 1000,
        syncedToPlayGames: syncedLegacy,
      })),
    },
  };
}

describe('engine/playGamesSync (Phase 1.4 pure domain)', () => {
  it('handles ownership status and binding strictly without overwriting another owner', () => {
    const base = makeUnlockedState(['first_business'], true);
    expect(resolvePlayGamesOwnershipStatus(base, null)).toBe('signed_out');
    expect(resolvePlayGamesOwnershipStatus(base, 'player_A')).toBe('unbound');

    expect(bindPlayGamesSaveOwner(base, '   ', 1000)).toEqual({
      ok: false,
      reason: 'invalid_player_id',
    });

    const bound = bindPlayGamesSaveOwner(base, 'player_A', 5000);
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;
    expect(bound.alreadyBound).toBe(false);
    expect(bound.state.playGamesSync?.ownerPlayerId).toBe('player_A');
    expect(bound.state.playGamesSync?.ownerBoundAtMs).toBe(5000);
    // Legacy syncedToPlayGames=true MUST NOT be trusted as proof of sync for newly bound account
    expect(bound.state.playGamesSync?.records).toEqual({});

    expect(resolvePlayGamesOwnershipStatus(bound.state, 'player_A')).toBe('owner_match');
    expect(resolvePlayGamesOwnershipStatus(bound.state, 'player_B')).toBe('owner_mismatch');

    const reboundSame = bindPlayGamesSaveOwner(bound.state, 'player_A', 9000);
    expect(reboundSame.ok).toBe(true);
    if (reboundSame.ok) {
      expect(reboundSame.alreadyBound).toBe(true);
      expect(reboundSame.state.playGamesSync?.ownerBoundAtMs).toBe(5000);
    }

    const reboundOther = bindPlayGamesSaveOwner(bound.state, 'player_B', 9000);
    expect(reboundOther).toEqual({ ok: false, reason: 'already_bound_to_other_owner' });

    // Legacy synced achievement must still be queued after binding!
    const ops = computePendingPlayGamesSyncOps(bound.state, PLAY_GAMES_ACHIEVEMENT_MAP);
    expect(ops.map((o) => o.localId)).toContain('first_business');
  });

  it('computes standard & incremental ops with coalescing, clamping, and completion convergence', () => {
    const base = createInitialGameState(42, 1000);
    const withProgress: GameState = {
      ...base,
      profile: {
        ...base.profile,
        totalTaps: 3, // below threshold (5) for taps_100
      },
      achievements: {
        ...base.achievements!,
        unlocked: [{ id: 'net_worth_1t', unlockedAtMs: 1000, syncedToPlayGames: false }],
        counters: {
          ...base.achievements!.counters,
          crisesResolved: 2, // threshold 1 for maxSteps=3
          excellentGamesReleased: 999, // exceeds maxSteps=10 -> must clamp to 10
        },
      },
    };

    expect(computeIncrementalStepDeltaThreshold(3)).toBe(1);
    expect(computeIncrementalStepDeltaThreshold(100)).toBe(5);
    expect(computeIncrementalStepDeltaThreshold(1000)).toBe(25);
    expect(computeIncrementalStepDeltaThreshold(10000)).toBe(100);

    // Without forceAllProgress, taps_100 (3 < 5) is coalesced out
    const coalesced = computePendingPlayGamesSyncOps(withProgress, PLAY_GAMES_ACHIEVEMENT_MAP);
    expect(coalesced.find((o) => o.localId === 'taps_100')).toBeUndefined();
    expect(coalesced.find((o) => o.localId === 'net_worth_1t')).toMatchObject({
      type: 'standard',
      targetSteps: 1,
      isUnlockedLocally: true,
    });
    expect(coalesced.find((o) => o.localId === 'crisis_proof')).toMatchObject({
      type: 'incremental',
      targetSteps: 2,
      maxSteps: 3,
      isUnlockedLocally: false,
    });
    expect(coalesced.find((o) => o.localId === 'gaming_legend')).toMatchObject({
      type: 'incremental',
      targetSteps: 10,
      maxSteps: 10,
    });

    // With forceAllProgress (resume/bind/manual), partial taps_100 IS included
    const forced = computePendingPlayGamesSyncOps(withProgress, PLAY_GAMES_ACHIEVEMENT_MAP, {
      forceAllProgress: true,
    });
    expect(forced.find((o) => o.localId === 'taps_100')).toMatchObject({
      type: 'incremental',
      targetSteps: 3,
      maxSteps: 100,
    });

    // Once net_worth_1t is marked sdk_accepted, it is no longer queued
    const afterSync = applyPlayGamesSyncOutcome(
      withProgress,
      'net_worth_1t',
      { status: 'sdk_accepted', syncedSteps: 1, unlocked: true },
      2000,
    );
    const remaining = computePendingPlayGamesSyncOps(afterSync, PLAY_GAMES_ACHIEVEMENT_MAP);
    expect(remaining.find((o) => o.localId === 'net_worth_1t')).toBeUndefined();

    // Permanent failure skipped unless includePermanentFailures=true
    const permFailed = applyPlayGamesSyncOutcome(
      withProgress,
      'crisis_proof',
      { status: 'failed_permanent', errorCode: 'invalid_achievement_id' },
      3000,
    );
    expect(
      computePendingPlayGamesSyncOps(permFailed, PLAY_GAMES_ACHIEVEMENT_MAP).find(
        (o) => o.localId === 'crisis_proof',
      ),
    ).toBeUndefined();
    expect(
      computePendingPlayGamesSyncOps(permFailed, PLAY_GAMES_ACHIEVEMENT_MAP, {
        includePermanentFailures: true,
      }).find((o) => o.localId === 'crisis_proof'),
    ).toBeDefined();
  });

  it('reconciles remote achievements ahead of local without mutating local unlocks, counters, or balance', () => {
    const base = createInitialGameState(7, 1000);
    const beforeBalance = base.profile.balance;
    const beforeUnlocked = base.achievements!.unlocked;
    const beforeCounters = base.achievements!.counters;

    const firstBusId = PLAY_GAMES_ACHIEVEMENT_MAP.first_business!.remoteId!;
    const taps100Id = PLAY_GAMES_ACHIEVEMENT_MAP.taps_100!.remoteId!;

    const reconciled = reconcileRemotePlayGamesAchievements(
      base,
      [
        {
          remoteId: firstBusId,
          unlocked: true,
          incremental: false,
          currentSteps: null,
          totalSteps: null,
        },
        {
          remoteId: taps100Id,
          unlocked: false,
          incremental: true,
          currentSteps: 42,
          totalSteps: 100,
        },
      ],
      PLAY_GAMES_ACHIEVEMENT_MAP,
      5000,
    );

    // Local gameplay state MUST remain untouched (zero remote grants!)
    expect(reconciled.profile.balance).toBe(beforeBalance);
    expect(reconciled.achievements!.unlocked).toEqual(beforeUnlocked);
    expect(reconciled.achievements!.counters).toEqual(beforeCounters);
    expect(reconciled.profile.totalTaps).toBe(0);

    // Remote progress metadata updated cleanly
    expect(reconciled.playGamesSync?.records.first_business).toMatchObject({
      status: 'remotely_confirmed',
      syncedSteps: 1,
    });
    expect(reconciled.playGamesSync?.records.taps_100).toMatchObject({
      status: 'remotely_confirmed',
      syncedSteps: 42,
    });
    expect(reconciled.playGamesSync?.lastReconciledAtMs).toBe(5000);

    // Local taps=10 (<42) MUST NOT push backwards over remote progress
    const lowerLocal: GameState = {
      ...reconciled,
      profile: { ...reconciled.profile, totalTaps: 10 },
    };
    expect(
      computePendingPlayGamesSyncOps(lowerLocal, PLAY_GAMES_ACHIEVEMENT_MAP, {
        forceAllProgress: true,
      }).find((o) => o.localId === 'taps_100'),
    ).toBeUndefined();
  });

  it('skips missing remote mappings and handles huge decimal.js net worth milestones as Standard safely', () => {
    const base = createInitialGameState(9, 1000);
    const megaRich: GameState = {
      ...base,
      profile: {
        ...base.profile,
        balance: '999999999999999999999999.00',
      },
    };
    const evaluated = evaluateAchievements(megaRich, 2000).state;
    const ops = computePendingPlayGamesSyncOps(evaluated, {
      ...PLAY_GAMES_ACHIEVEMENT_MAP,
      net_worth_1k: {
        ...PLAY_GAMES_ACHIEVEMENT_MAP.net_worth_1k!,
        remoteId: null,
      },
    });

    expect(ops.find((o) => o.localId === 'net_worth_1k')).toBeUndefined();
    expect(ops.find((o) => o.localId === 'net_worth_1t')).toMatchObject({
      type: 'standard',
      targetSteps: 1,
      isUnlockedLocally: true,
    });
  });

  it('locks down corrupted ownership metadata and prevents silent re-binding', () => {
    const validIds = new Set(['first_business', 'taps_100']);
    const corruptedMeta = normalizePlayGamesSyncMetadata(
      {
        ownerPlayerId: '   ',
        ownerBoundAtMs: 12345,
        records: {
          first_business: {
            status: 'sdk_accepted',
            syncedSteps: 1,
            lastAttemptAtMs: 12345,
            lastSyncedAtMs: 12345,
            lastErrorCode: null,
            retryCount: 0,
          },
        },
        lastSuccessfulSyncAtMs: 12345,
        lastReconciledAtMs: null,
      },
      validIds,
    );

    expect(corruptedMeta.ownerPlayerId).toBeNull();
    expect(corruptedMeta.ownershipCorrupted).toBe(true);

    const state: GameState = {
      ...createInitialGameState(12, 1000),
      playGamesSync: corruptedMeta,
    };
    expect(resolvePlayGamesOwnershipStatus(state, 'player_B')).toBe('owner_mismatch');
    expect(bindPlayGamesSaveOwner(state, 'player_B', 2000)).toEqual({
      ok: false,
      reason: 'already_bound_to_other_owner',
    });
  });

  it('distinguishes stale cache snapshots from fresh remote reconciliation and recovers unconfirmed sdk_accepted items', () => {
    const firstBusId = PLAY_GAMES_ACHIEVEMENT_MAP.first_business!.remoteId!;
    const taps100Id = PLAY_GAMES_ACHIEVEMENT_MAP.taps_100!.remoteId!;
    const base = makeUnlockedState(['first_business']);
    const withAccepted: GameState = {
      ...base,
      profile: { ...base.profile, totalTaps: 20 },
      playGamesSync: {
        ownerPlayerId: 'player_A',
        ownerBoundAtMs: 1000,
        records: {
          first_business: {
            status: 'sdk_accepted',
            syncedSteps: 1,
            lastAttemptAtMs: 1000,
            lastSyncedAtMs: 1000,
            lastErrorCode: null,
            retryCount: 0,
          },
          taps_100: {
            status: 'sdk_accepted',
            syncedSteps: 20,
            lastAttemptAtMs: 1000,
            lastSyncedAtMs: 1000,
            lastErrorCode: null,
            retryCount: 0,
          },
        },
        lastSuccessfulSyncAtMs: 1000,
        lastReconciledAtMs: null,
      },
    };

    // Stale cache reporting unlocked MUST NOT promote to remotely_confirmed or advance lastReconciledAtMs
    const afterStale = reconcileRemotePlayGamesAchievements(
      withAccepted,
      [
        {
          remoteId: firstBusId,
          unlocked: true,
          incremental: false,
          currentSteps: null,
          totalSteps: null,
        },
      ],
      PLAY_GAMES_ACHIEVEMENT_MAP,
      2000,
      { isStale: true },
    );
    expect(afterStale.playGamesSync?.records.first_business?.status).toBe('sdk_accepted');
    expect(afterStale.playGamesSync?.lastReconciledAtMs).toBeNull();

    // Fresh remote reporting NOT unlocked & lower steps MUST demote unconfirmed sdk_accepted to pending
    const afterFreshMissing = reconcileRemotePlayGamesAchievements(
      withAccepted,
      [
        {
          remoteId: firstBusId,
          unlocked: false,
          incremental: false,
          currentSteps: null,
          totalSteps: null,
        },
        {
          remoteId: taps100Id,
          unlocked: false,
          incremental: true,
          currentSteps: 5,
          totalSteps: 100,
        },
      ],
      PLAY_GAMES_ACHIEVEMENT_MAP,
      3000,
      { isStale: false },
    );
    expect(afterFreshMissing.playGamesSync?.records.first_business).toMatchObject({
      status: 'pending',
      syncedSteps: 0,
    });
    expect(afterFreshMissing.playGamesSync?.records.taps_100).toMatchObject({
      status: 'pending',
      syncedSteps: 5,
    });
    expect(afterFreshMissing.playGamesSync?.lastReconciledAtMs).toBe(3000);

    // Recovered items are immediately re-queued for idempotent retry
    const reQueued = computePendingPlayGamesSyncOps(
      afterFreshMissing,
      PLAY_GAMES_ACHIEVEMENT_MAP,
      { forceAllProgress: true },
    );
    expect(reQueued.map((o) => o.localId)).toContain('first_business');
    expect(reQueued.find((o) => o.localId === 'taps_100')?.targetSteps).toBe(20);
  });
});
