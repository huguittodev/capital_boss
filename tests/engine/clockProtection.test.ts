import {
  ZERO_MONEY,
  advanceSimulationTo,
  buyBusiness,
  createInitialGameState,
  performTap,
  releaseGameProject,
  settleTimeElapsed,
  signEsportsPlayer,
  startEsportsTournament,
  startGameProject,
} from '@/engine';
import { createSessionClock } from '@/services/sessionClock';

describe('engine/clockProtection (Block 3.0.5)', () => {
  const START_MS = 1_700_000_000_000;

  function buildFundedState(seed = 101) {
    const base = createInitialGameState(seed, START_MS, 'Clock Boss');
    return {
      ...base,
      profile: {
        ...base.profile,
        balance: '25000000.00',
        totalEarnedLifetime: '25000000.00',
      },
    };
  }

  it('handles -5s, -1h, and -24h clock rollbacks cleanly with zero duplicate income or asset loss', () => {
    let state = buildFundedState();
    const coffee = buyBusiness(state, 'coffee_chain', 'Chrono Roast', START_MS + 100);
    expect(coffee.ok).toBe(true);
    if (!coffee.ok) return;
    state = coffee.state;

    // Advance 2 hours legitimately so cash, history, and maxObservedWallClockMs advance
    const legitimate = settleTimeElapsed(state, START_MS + 2 * 3_600_000);
    expect(Number(legitimate.summary.earned)).toBeGreaterThan(0);

    const deltas = [5_000, 3_600_000, 24 * 3_600_000];
    for (const backMs of deltas) {
      const preRollback = legitimate.state;
      const rolledBackNow = preRollback.lastTickAtMs - backMs;
      const rolled = settleTimeElapsed(preRollback, rolledBackNow);

      expect(rolled.summary.earned).toBe(ZERO_MONEY);
      expect(rolled.summary.cappedElapsedMs).toBe(0);
      expect(rolled.state.profile.balance).toBe(preRollback.profile.balance);
      expect(rolled.state.profile.totalEarnedLifetime).toBe(
        preRollback.profile.totalEarnedLifetime,
      );
      expect(rolled.state.businesses).toHaveLength(preRollback.businesses.length);
      expect(rolled.state.lastTickAtMs).toBe(rolledBackNow);
      expect(rolled.state.clockMeta.maxObservedWallClockMs).toBe(preRollback.lastTickAtMs);
      expect(rolled.state.clockMeta.totalClockRollbacks).toBe(1);
      expect(rolled.state.clockMeta.lastRollbackDeltaMs).toBe(backMs);

      // Immediate foreground recovery (+1s, +10s) must NOT freeze
      const plus1s = settleTimeElapsed(rolled.state, rolledBackNow + 1000);
      expect(plus1s.summary.cappedElapsedMs).toBe(1000);
      const plus10s = settleTimeElapsed(plus1s.state, rolledBackNow + 10_000);
      expect(plus10s.summary.cappedElapsedMs).toBe(9000);
      expect(plus10s.state.lastTickAtMs).toBe(rolledBackNow + 10_000);
      expect(Number(plus10s.state.profile.balance)).toBeGreaterThanOrEqual(
        Number(preRollback.profile.balance),
      );
    }
  });

  it('preserves remaining duration on active MarketEvents, GameStudio projects, and Esports tournaments after rollback', () => {
    let state = buildFundedState(77);
    const studioBuy = buyBusiness(state, 'game_studio', 'Time Studio', START_MS + 100);
    const esportsBuy = buyBusiness(
      studioBuy.state,
      'esports_club',
      'Time Esports',
      START_MS + 200,
    );
    expect(studioBuy.ok && esportsBuy.ok).toBe(true);
    if (!studioBuy.ok || !esportsBuy.ok) return;
    state = esportsBuy.state;

    // Start an indie game (45s) and local open tournament (30s), plus attach an active MarketEvent (120s)
    const projStart = startGameProject(
      state,
      studioBuy.business.id,
      'Echo Drift',
      'rpg',
      'indie',
      'gameplay',
      START_MS + 1000,
    );
    expect(projStart.ok).toBe(true);
    if (!projStart.ok) return;

    const signed = signEsportsPlayer(projStart.state, esportsBuy.business.id, 'champion', START_MS + 900);
    expect(signed.ok).toBe(true);
    if (!signed.ok) return;

    const tourStart = startEsportsTournament(
      signed.state,
      esportsBuy.business.id,
      'city_open',
      START_MS + 1000,
    );
    expect(tourStart.ok).toBe(true);
    if (!tourStart.ok) return;

    const customEventEnd = START_MS + 1000 + 120_000;
    const preAdvance: typeof state = {
      ...tourStart.state,
      economy: {
        ...tourStart.state.economy,
        activeEvents: [
          {
            id: 'ev-custom-clock',
            titleKey: 't',
            summaryKey: 's',
            affectedSectors: ['coffee_chain'],
            revenueMultiplier: 1.4,
            expenseMultiplier: 1.0,
            startsAtMs: START_MS + 1000,
            endsAtMs: customEventEnd,
          },
        ],
      },
    };

    // Advance 10s so game (35s left), tournament (20s left), and event (110s left) are mid-flight
    const advanced = settleTimeElapsed(preAdvance, START_MS + 11_000).state;
    const preEventRemaining =
      advanced.economy.activeEvents.find((e) => e.id === 'ev-custom-clock')!.endsAtMs -
      advanced.lastTickAtMs;
    const preGameRemaining =
      advanced.businesses.find((b) => b.id === studioBuy.business.id)!.gameStudioState!
        .activeProject!.endsAtMs - advanced.lastTickAtMs;
    const preTourRemaining =
      advanced.businesses.find((b) => b.id === esportsBuy.business.id)!.esportsState!
        .activeTournament!.endsAtMs - advanced.lastTickAtMs;

    // Roll device clock back 1 hour
    const rolled = settleTimeElapsed(advanced, advanced.lastTickAtMs - 3_600_000).state;
    const postEventRemaining =
      rolled.economy.activeEvents.find((e) => e.id === 'ev-custom-clock')!.endsAtMs -
      rolled.lastTickAtMs;
    const postGameRemaining =
      rolled.businesses.find((b) => b.id === studioBuy.business.id)!.gameStudioState!
        .activeProject!.endsAtMs - rolled.lastTickAtMs;
    const postTourRemaining =
      rolled.businesses.find((b) => b.id === esportsBuy.business.id)!.esportsState!
        .activeTournament!.endsAtMs - rolled.lastTickAtMs;

    expect(postEventRemaining).toBe(preEventRemaining);
    expect(postGameRemaining).toBe(preGameRemaining);
    expect(postTourRemaining).toBe(preTourRemaining);

    // Already-finished projects stay claimable after rollback
    const finishedAdvance = settleTimeElapsed(rolled, rolled.lastTickAtMs + 60_000).state;
    const rolledAfterFinish = settleTimeElapsed(
      finishedAdvance,
      finishedAdvance.lastTickAtMs - 500_000,
    ).state;
    const released = releaseGameProject(
      rolledAfterFinish,
      studioBuy.business.id,
      rolledAfterFinish.lastTickAtMs,
    );
    expect(released.ok).toBe(true);
  });

  it('blocks duplicate offline payouts across +8h -> -8h -> +8h and credits only net new hours on +10h', () => {
    const base = buildFundedState(333);
    const coffee = buyBusiness(base, 'coffee_chain', 'Vault Roast', START_MS + 100);
    expect(coffee.ok).toBe(true);
    if (!coffee.ok) return;

    const t0 = coffee.state.lastTickAtMs;
    const eightHoursMs = 8 * 3_600_000;

    // Step 1: Legitimate +8h offline payout
    const after8h = settleTimeElapsed(coffee.state, t0 + eightHoursMs);
    expect(Number(after8h.summary.earned)).toBeGreaterThan(0);

    // Reference: direct 10h continuous trajectory (8h + 2h) for net 2h income comparison
    const after10hClean = advanceSimulationTo(after8h.state, t0 + 10 * 3_600_000);

    // Step 2: Roll device clock back -8h to t0
    const rolledBack = settleTimeElapsed(after8h.state, t0);
    expect(rolledBack.summary.earned).toBe(ZERO_MONEY);

    // Active tap on rolled-back clock does not lose state or unlock duplicate window
    const tapped = performTap(rolledBack.state, t0 + 500).state;

    // Step 3A: Move clock forward +8h -> full overlap must pay $0.00 offline income
    const replay8h = settleTimeElapsed(tapped, t0 + eightHoursMs);
    expect(replay8h.summary.earned).toBe(ZERO_MONEY);
    expect(replay8h.state.profile.balance).toBe(tapped.profile.balance);

    // Step 3B: Move clock from rollback to +10h -> credits ONLY the genuinely new 2 hours [t0+8h, t0+10h]
    const replay10h = settleTimeElapsed(rolledBack.state, t0 + 10 * 3_600_000);
    expect(replay10h.summary.earned).toBe(after10hClean.summary.earned);
    expect(replay10h.state.profile.balance).toBe(after10hClean.state.profile.balance);
  });

  it('keeps SessionClock monotonic during active foreground sessions and re-anchors on resume', () => {
    let wallMs = 1_700_000_000_000;
    let monoMs = 10_000;

    const clock = createSessionClock(
      () => wallMs,
      () => monoMs,
    );

    expect(clock.nowMs()).toBe(1_700_000_000_000);

    // Simulate OS wall-clock jumping backwards by 1 hour while app stays open in foreground
    wallMs -= 3_600_000;
    monoMs += 5_000;
    expect(clock.nowMs()).toBe(1_700_000_005_000);

    // Simulate monotonic clock jitter going backwards slightly
    monoMs -= 2_000;
    expect(clock.nowMs()).toBe(1_700_000_005_000);

    // Re-anchoring on resume adopts the new wall clock cleanly so clockGuard can rebase
    expect(clock.syncOnResume()).toBe(1_700_000_000_000 - 3_600_000);
    monoMs += 1_000;
    expect(clock.nowMs()).toBe(1_700_000_000_000 - 3_600_000 + 1_000);
  });

  it('caps large forward jumps (+24h / +7d) to MAX_OFFLINE_HOURS coherently without backlog replay', () => {
    const base = buildFundedState(515);
    const coffee = buyBusiness(base, 'coffee_chain', 'Forward Cap Cafe', START_MS + 100);
    expect(coffee.ok).toBe(true);
    if (!coffee.ok) return;

    const t0 = coffee.state.lastTickAtMs;
    const eightHours = settleTimeElapsed(coffee.state, t0 + 8 * 3_600_000);
    const jump24h = settleTimeElapsed(coffee.state, t0 + 24 * 3_600_000);
    const jump7d = settleTimeElapsed(coffee.state, t0 + 7 * 24 * 3_600_000);

    expect(jump24h.summary.wasCapped).toBe(true);
    expect(jump7d.summary.wasCapped).toBe(true);
    expect(jump24h.summary.earned).toBe(eightHours.summary.earned);
    expect(jump7d.summary.earned).toBe(eightHours.summary.earned);
    expect(jump7d.state.clockMeta.maxObservedWallClockMs).toBe(t0 + 7 * 24 * 3_600_000);

    // Follow-up 1s tick credits only 1s (no backlog replay after multi-day skip)
    const plus1s = settleTimeElapsed(jump7d.state, t0 + 7 * 24 * 3_600_000 + 1000);
    expect(plus1s.summary.cappedElapsedMs).toBe(1000);
    expect(plus1s.summary.wasCapped).toBe(false);
  });
});
