import {
  addMoney,
  advanceSimulationTo,
  boostPublishedGame,
  buyBusiness,
  computeAllBusinessesHourly,
  createInitialGameState,
  getActiveIncomeBoostRatio,
  getBusinessActionableCount,
  getBusinessHourlyNumbers,
  migrateRawGameState,
  patchPublishedGame,
  releaseGameDlc,
  releaseGameProject,
  startBusinessUpgrade,
  startGameProject,
  subMoney,
  toDecimal,
  type GameState,
} from '@/engine';
import { createSessionClock } from '@/services/sessionClock';
import { useGameStore } from '@/stores/useGameStore';

const T0 = 1_700_000_000_000;

function createStudioState(startMs: number = T0): { state: GameState; studioId: string } {
  let state = createInitialGameState(77, startMs, 'Boss');
  state = {
    ...state,
    profile: { ...state.profile, balance: '500000.00' },
  };
  const opened = buyBusiness(state, 'game_studio', 'Wildmind Studio', startMs);
  if (!opened.ok) {
    throw new Error(`Failed to buy game_studio: ${opened.reason}`);
  }
  return { state: opened.state, studioId: opened.business.id };
}

describe('engine/clockAndGameStudioPublication (Phase 1.6.1)', () => {
  it('reflects newly published game revenue & net profit immediately at lastTickAtMs right after macro cycle', () => {
    const { state: init, studioId } = createStudioState(T0);
    // Start 5s after macro cycle anchor (economy.lastUpdatedAtMs === T0)
    const started = startGameProject(
      init,
      studioId,
      'Chrono Boss',
      'rpg',
      'indie',
      'story',
      T0 + 5_000,
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    // Advance 50s -> still 245s before next macro update
    const readyState = advanceSimulationTo(started.state, T0 + 55_000).state;
    expect(readyState.economy.lastUpdatedAtMs).toBe(T0);

    const released = releaseGameProject(readyState, studioId, T0 + 55_000);
    expect(released.ok).toBe(true);
    if (!released.ok) return;

    expect(released.state.lastTickAtMs).toBe(T0 + 55_000);
    expect(released.state.economy.lastUpdatedAtMs).toBe(T0);
    expect(released.game.launchPayout).toBe(released.payout);
    expect(released.game.totalRevenueEarned).toBe('0.00');
    expect(released.fansGained).toBeGreaterThan(0);

    const studio = released.state.businesses.find((b) => b.id === studioId)!;

    // Demonstrate old stale anchor bug vs fixed lastTickAtMs
    const staleHourly = getBusinessHourlyNumbers(
      studio,
      released.state.economy,
      released.state.economy.lastUpdatedAtMs,
      released.state.businesses,
      released.state.holdings,
      released.state.ecosystemLinks,
      0,
    );
    expect(staleHourly.hourlyRevenue).toBe('0.00');
    expect(toDecimal(staleHourly.hourlyNetProfit).isNegative()).toBe(true);

    const liveHourly = getBusinessHourlyNumbers(
      studio,
      released.state.economy,
      released.state.lastTickAtMs,
      released.state.businesses,
      released.state.holdings,
      released.state.ecosystemLinks,
      0,
    );
    expect(toDecimal(liveHourly.hourlyRevenue).gt(0)).toBe(true);
    expect(liveHourly.hourlyRevenue).toBe(released.game.peakHourlyRoyalty);
    expect(toDecimal(liveHourly.hourlyNetProfit).gt(0)).toBe(true);

    const allBundle = computeAllBusinessesHourly(
      released.state.businesses,
      released.state.economy,
      released.state.lastTickAtMs,
      released.state.holdings,
      released.state.ecosystemLinks,
      0,
    );
    expect(allBundle.byId.get(studioId)?.hourlyRevenue).toBe(liveHourly.hourlyRevenue);
    expect(allBundle.totalNet).toBe(liveHourly.hourlyNetProfit);
  });

  it('reflects game published shortly before the next macroeconomic update (295s after previous anchor)', () => {
    const { state: init, studioId } = createStudioState(T0);
    const started = startGameProject(
      init,
      studioId,
      'Late Cycle Hit',
      'rpg',
      'indie',
      'story',
      T0 + 250_000,
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const releaseAt = T0 + 295_000;
    const settled = advanceSimulationTo(started.state, releaseAt).state;
    const released = releaseGameProject(settled, studioId, releaseAt);
    expect(released.ok).toBe(true);
    if (!released.ok) return;

    const studio = released.state.businesses.find((b) => b.id === studioId)!;
    const liveHourly = getBusinessHourlyNumbers(
      studio,
      released.state.economy,
      released.state.lastTickAtMs,
      released.state.businesses,
    );
    expect(toDecimal(liveHourly.hourlyRevenue).gt(0)).toBe(true);
    expect(toDecimal(liveHourly.hourlyNetProfit).gt(0)).toBe(true);
  });

  it('immediately reflects patch, boost, and DLC royalty changes at lastTickAtMs', () => {
    const { state: init, studioId } = createStudioState(T0);
    const started = startGameProject(
      init,
      studioId,
      'Live Ops Hit',
      'rpg',
      'indie',
      'story',
      T0 + 10_000,
    );
    if (!started.ok) throw new Error('start failed');
    const released = releaseGameProject(started.state, studioId, T0 + 60_000);
    if (!released.ok) throw new Error('release failed');

    const baseStudio = released.state.businesses.find((b) => b.id === studioId)!;
    const baseRev = getBusinessHourlyNumbers(
      baseStudio,
      released.state.economy,
      released.state.lastTickAtMs,
    ).hourlyRevenue;

    // Patch
    const patched = patchPublishedGame(released.state, studioId, released.game.id, T0 + 61_000);
    expect(patched.ok).toBe(true);
    if (!patched.ok) return;
    const patchedStudio = patched.state.businesses.find((b) => b.id === studioId)!;
    const patchedRev = getBusinessHourlyNumbers(
      patchedStudio,
      patched.state.economy,
      patched.state.lastTickAtMs,
    ).hourlyRevenue;
    expect(toDecimal(patchedRev).gt(toDecimal(baseRev))).toBe(true);

    // Boost
    const boosted = boostPublishedGame(patched.state, studioId, released.game.id, T0 + 62_000);
    expect(boosted.ok).toBe(true);
    if (!boosted.ok) return;
    const boostedStudio = boosted.state.businesses.find((b) => b.id === studioId)!;
    const boostedRev = getBusinessHourlyNumbers(
      boostedStudio,
      boosted.state.economy,
      boosted.state.lastTickAtMs,
    ).hourlyRevenue;
    expect(toDecimal(boostedRev).gt(toDecimal(patchedRev))).toBe(true);

    // DLC (only if score >= G4 DLC_MIN_SCORE; patch preserves originalScore)
    const dlc = releaseGameDlc(boosted.state, studioId, released.game.id, T0 + 63_000);
    if (boosted.game.score >= 7.2) {
      expect(dlc.ok).toBe(true);
      if (!dlc.ok) return;
      const dlcStudio = dlc.state.businesses.find((b) => b.id === studioId)!;
      const dlcRev = getBusinessHourlyNumbers(
        dlcStudio,
        dlc.state.economy,
        dlc.state.lastTickAtMs,
      ).hourlyRevenue;
      expect(toDecimal(dlcRev).gt(toDecimal(boostedRev))).toBe(true);
    } else {
      expect(dlc.ok).toBe(false);
    }
  });

  it('prevents premature publication, duplicate launch payouts, and rejects too-early release', () => {
    const { state: init, studioId } = createStudioState(T0);
    const started = startGameProject(
      init,
      studioId,
      'No Dupes',
      'rpg',
      'indie',
      'story',
      T0 + 10_000,
    );
    if (!started.ok) throw new Error('start failed');

    const beforeReadyBalance = started.state.profile.balance;
    const early = releaseGameProject(started.state, studioId, T0 + 20_000);
    expect(early.ok).toBe(false);
    if (!early.ok) {
      expect(early.reason).toBe('project_not_ready');
    }
    expect(early.state.profile.balance).toBe(beforeReadyBalance);
    expect(early.state.businesses.find((b) => b.id === studioId)?.gameStudioState?.activeProject).not.toBeNull();

    const settledBeforeRelease = advanceSimulationTo(started.state, T0 + 60_000, {
      logOfflineTransaction: false,
    }).state;
    const first = releaseGameProject(started.state, studioId, T0 + 60_000);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const balanceAfterFirst = first.state.profile.balance;
    // GS-001: release settles pending payroll/income up to T0+60s BEFORE crediting payout
    expect(balanceAfterFirst).toBe(addMoney(settledBeforeRelease.profile.balance, first.payout));
    expect(toDecimal(balanceAfterFirst).lt(toDecimal(addMoney(beforeReadyBalance, first.payout)))).toBe(true);

    // Rapid duplicate attempt
    const second = releaseGameProject(first.state, studioId, T0 + 60_000);
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.reason).toBe('invalid_action');
    }
    expect(second.state.profile.balance).toBe(balanceAfterFirst);
    expect(
      second.state.businesses.find((b) => b.id === studioId)?.gameStudioState?.publishedGames.length,
    ).toBe(1);
  });

  it('evaluates pending upgrade countdowns, actionable count, and income boost expiry accurately at lastTickAtMs', () => {
    let state = createInitialGameState(12, T0, 'Boss');
    state = {
      ...state,
      profile: { ...state.profile, balance: '50000.00' },
      adBoosts: {
        tapBoostEndsAtMs: 0,
        tapBoostMultiplier: 6,
        incomeBoostEndsAtMs: T0 + 60_000,
        incomeBoostBonusRatio: 0.3,
      },
    };
    const bought = buyBusiness(state, 'street_stand', 'Stand A', T0);
    if (!bought.ok) throw new Error('buy failed');
    const startedUpg = startBusinessUpgrade(bought.state, bought.business.id, T0);
    if (!startedUpg.ok) throw new Error('upgrade failed');

    const biz = startedUpg.state.businesses.find((b) => b.id === bought.business.id)!;
    expect(biz.pendingUpgrade).not.toBeNull();
    const endsAt = biz.pendingUpgrade!.completesAtMs;

    expect(getActiveIncomeBoostRatio(startedUpg.state.adBoosts, T0 + 59_000)).toBe(0.3);
    expect(getActiveIncomeBoostRatio(startedUpg.state.adBoosts, T0 + 60_000)).toBe(0);

    // Remaining time shrinks as lastTickAtMs advances (without waiting for macro cycle)
    const halfway = advanceSimulationTo(startedUpg.state, T0 + 10_000).state;
    const halfwayBiz = halfway.businesses.find((b) => b.id === bought.business.id)!;
    expect(halfwayBiz.pendingUpgrade ? halfwayBiz.pendingUpgrade.completesAtMs - halfway.lastTickAtMs : 0).toBeLessThan(
      endsAt - T0,
    );

    // Ready-to-release action badge flips immediately at endsAtMs using lastTickAtMs
    const studioPrep = createStudioState(T0);
    const proj = startGameProject(
      studioPrep.state,
      studioPrep.studioId,
      'Badge Check',
      'rpg',
      'indie',
      'story',
      T0,
    );
    if (!proj.ok) throw new Error('proj failed');
    const studioBiz = proj.state.businesses.find((b) => b.id === studioPrep.studioId)!;
    const countBefore = getBusinessActionableCount(studioBiz, proj.state.profile.balance, T0 + 44_000);
    const countAtReady = getBusinessActionableCount(studioBiz, proj.state.profile.balance, T0 + 45_000);
    expect(countAtReady).toBe(countBefore + 1);
  });

  it('guards monotonic sessionClock and rollback safely during resume and release', () => {
    let wall = T0;
    let mono = 1000;
    const clock = createSessionClock(
      () => wall,
      () => mono,
    );

    expect(clock.nowMs()).toBe(T0);
    // Wall clock jumps backwards by 10 minutes while foreground continues
    wall = T0 - 600_000;
    mono = 6000;
    expect(clock.nowMs()).toBe(T0 + 5_000);

    // Resume synchronizes to rolled-back wall clock; engine clockGuard shifts active timers,
    // records rollback telemetry, preserves maxObservedWallClockMs, and pays $0.00.
    const resumedWall = clock.syncOnResume();
    const { state: init, studioId } = createStudioState(T0 + 5_000);
    const activeStart = startGameProject(
      init,
      studioId,
      'Rollback Guard',
      'rpg',
      'indie',
      'story',
      T0 + 5_000,
    );
    if (!activeStart.ok) throw new Error('start failed');
    const originalRemainingMs =
      activeStart.state.businesses.find((b) => b.id === studioId)!.gameStudioState!.activeProject!
        .endsAtMs - activeStart.state.lastTickAtMs;

    const guarded = advanceSimulationTo(activeStart.state, resumedWall);
    expect(guarded.summary.earned).toBe('0.00');
    expect(guarded.state.lastTickAtMs).toBe(resumedWall);
    expect(guarded.state.clockMeta.totalClockRollbacks).toBe(1);
    expect(guarded.state.clockMeta.maxObservedWallClockMs).toBe(T0 + 5_000);

    const shiftedProject = guarded.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .activeProject!;
    expect(shiftedProject.endsAtMs - guarded.state.lastTickAtMs).toBe(originalRemainingMs);
    const prematureAfterRollback = releaseGameProject(guarded.state, studioId, resumedWall);
    expect(prematureAfterRollback.ok).toBe(false);
    if (!prematureAfterRollback.ok) {
      expect(prematureAfterRollback.reason).toBe('project_not_ready');
    }
  });

  it('keeps legacy published games without launchPayout honest through migration', () => {
    const { state: init, studioId } = createStudioState(T0);
    const started = startGameProject(init, studioId, 'Legacy Title', 'rpg', 'indie', 'story', T0);
    if (!started.ok) throw new Error('start failed');
    const released = releaseGameProject(started.state, studioId, T0 + 60_000);
    if (!released.ok) throw new Error('release failed');

    const cloned = JSON.parse(JSON.stringify(released.state)) as GameState;
    const legacyStudio = cloned.businesses.find((b) => b.id === studioId)!;
    const legacyGame = { ...legacyStudio.gameStudioState!.publishedGames[0]! };
    delete (legacyGame as { launchPayout?: string }).launchPayout;

    const rawV15 = {
      ...cloned,
      schemaVersion: 15,
      businesses: cloned.businesses.map((b) =>
        b.id === studioId
          ? {
              ...b,
              gameStudioState: {
                ...b.gameStudioState!,
                publishedGames: [legacyGame],
              },
            }
          : b,
      ),
    };

    const migrated = migrateRawGameState(rawV15, T0 + 70_000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    const migratedGame = migrated.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .publishedGames[0]!;
    expect(migratedGame.launchPayout).toBeUndefined();
  });

  it('supports releaseGameProjectDetailed in useGameStore returning exact ID for consecutive launches', () => {
    const { state: init, studioId } = createStudioState(Date.now() - 120_000);
    useGameStore.setState({ gameState: init, isHydrated: true, autosaveBlocked: true });

    const s1 = useGameStore
      .getState()
      .startGameProject(studioId, 'First Launch', 'rpg', 'indie', 'story', null);
    expect(s1).toBe(true);

    // Not ready immediately -> typed failure
    const failEarly = useGameStore.getState().releaseGameProjectDetailed(studioId);
    expect(failEarly.ok).toBe(false);
    if (!failEarly.ok) {
      expect(failEarly.reason).toBe('project_not_ready');
    }

    // Fast-forward active project endsAtMs cleanly in synthetic store state
    const curState = useGameStore.getState().gameState;
    const pastNow = curState.lastTickAtMs - 60_000;
    useGameStore.setState({
      gameState: {
        ...curState,
        businesses: curState.businesses.map((b) =>
          b.id === studioId && b.gameStudioState?.activeProject
            ? {
                ...b,
                gameStudioState: {
                  ...b.gameStudioState,
                  activeProject: {
                    ...b.gameStudioState.activeProject,
                    startedAtMs: pastNow,
                    endsAtMs: pastNow + 45_000,
                  },
                },
              }
            : b,
        ),
      },
    });

    const balBefore = useGameStore.getState().gameState.profile.balance;
    const r1 = useGameStore.getState().releaseGameProjectDetailed(studioId);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.game.title).toBe('First Launch');
    expect(r1.game.launchPayout).toBe(r1.payout);
    // GS-001: store action settles tiny elapsed payroll tick before crediting payout
    const netDelta = subMoney(useGameStore.getState().gameState.profile.balance, balBefore);
    expect(Math.abs(toDecimal(netDelta).minus(toDecimal(r1.payout)).toNumber())).toBeLessThan(0.5);

    // Duplicate immediate call fails cleanly without extra payout
    const balAfter = useGameStore.getState().gameState.profile.balance;
    const dup = useGameStore.getState().releaseGameProjectDetailed(studioId);
    expect(dup.ok).toBe(false);
    expect(useGameStore.getState().gameState.profile.balance).toBe(balAfter);

    // Second consecutive publication produces a distinct ID
    const s2 = useGameStore
      .getState()
      .startGameProject(studioId, 'Second Launch', 'survival', 'indie', 'gameplay', null);
    expect(s2).toBe(true);
    const curState2 = useGameStore.getState().gameState;
    const pastNow2 = curState2.lastTickAtMs - 60_000;
    useGameStore.setState({
      gameState: {
        ...curState2,
        businesses: curState2.businesses.map((b) =>
          b.id === studioId && b.gameStudioState?.activeProject
            ? {
                ...b,
                gameStudioState: {
                  ...b.gameStudioState,
                  activeProject: {
                    ...b.gameStudioState.activeProject,
                    startedAtMs: pastNow2,
                    endsAtMs: pastNow2 + 45_000,
                  },
                },
              }
            : b,
        ),
      },
    });
    const r2 = useGameStore.getState().releaseGameProjectDetailed(studioId);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.game.id).not.toBe(r1.game.id);
    expect(r2.game.title).toBe('Second Launch');
  });
});
