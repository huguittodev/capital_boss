jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(async () => ({
    runAsync: jest.fn(async () => undefined),
    getFirstAsync: jest.fn(async () => null),
    getAllAsync: jest.fn(async () => []),
    withTransactionAsync: jest.fn(async (cb: () => Promise<void>) => cb()),
  })),
}));

jest.mock('@/services/sound', () => ({
  soundService: {
    init: jest.fn(async () => undefined),
    setPreferences: jest.fn(),
    playSfx: jest.fn(),
  },
}));

jest.mock('@/locales/i18n', () => ({
  __esModule: true,
  default: {
    language: 'en',
    changeLanguage: jest.fn(async () => undefined),
  },
}));

import { AD_BOOST_CONFIG } from '@/config/ads';
import { COFFEE_CHAIN_CONFIG } from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  ZERO_MONEY,
  activateTapAdBoost,
  buyBusiness,
  buyRealEstateProperty,
  buyStockShares,
  consumeTapToken,
  createInitialGameState,
  createTapRateLimiterState,
  getTapReward,
  performTap,
  settleTimeElapsed,
  startBusinessUpgrade,
  toDecimal,
  toMoneyString,
  type GameState,
} from '@/engine';
import { createSessionClock, sessionClock } from '@/services/sessionClock';
import { soundService } from '@/services/sound';
import { useGameStore } from '@/stores/useGameStore';

import { FIXTURE_BASE_MS } from '../fixtures/saves';

function simulateTapsAtRate(
  cps: number,
  durationSec: number,
  options: { withAdBoost: boolean },
) {
  const startWallMs = FIXTURE_BASE_MS;
  const startMonoMs = 10_000;
  let state = createInitialGameState(404, startWallMs, 'RateTester');
  if (options.withAdBoost) {
    const boostRes = activateTapAdBoost(state, 'rate-boost-1', startWallMs);
    if (!boostRes.ok) {
      throw new Error('Expected activateTapAdBoost to succeed');
    }
    state = boostRes.state;
  }

  let limiter = createTapRateLimiterState();
  const totalAttempts = cps * durationSec;
  let acceptedCount = 0;
  let rejectedCount = 0;
  let steadyAccepted = 0;
  let steadyRejected = 0;

  for (let i = 0; i < totalAttempts; i += 1) {
    const offsetMs = Math.floor((i * 1000) / cps);
    const prevBalance = state.profile.balance;
    const prevLifetime = state.profile.totalEarnedLifetime;
    const prevTotalTaps = state.profile.totalTaps;

    const res = performTap(state, startWallMs + offsetMs, {
      rateLimiter: limiter,
      monotonicNowMs: startMonoMs + offsetMs,
    });
    limiter = res.rateLimiter!;
    state = res.state;

    if (res.accepted) {
      acceptedCount += 1;
      if (offsetMs >= 1000) {
        steadyAccepted += 1;
      }
      const expectedPerTap = options.withAdBoost ? '12.00' : '2.00';
      expect(res.earned).toBe(expectedPerTap);
      expect(state.profile.totalTaps).toBe(prevTotalTaps + 1);
    } else {
      rejectedCount += 1;
      if (offsetMs >= 1000) {
        steadyRejected += 1;
      }
      expect(res.earned).toBe(ZERO_MONEY);
      expect(state.profile.balance).toBe(prevBalance);
      expect(state.profile.totalEarnedLifetime).toBe(prevLifetime);
      expect(state.profile.totalTaps).toBe(prevTotalTaps);
    }
  }

  return {
    state,
    acceptedCount,
    rejectedCount,
    steadyAccepted,
    steadyRejected,
    limiter,
  };
}

describe('engine/tapRateLimiter (Monotonic Token Bucket & Passive Integrity)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('preserves economy difficulty invariants alongside centralized rate-limit bounds', () => {
    expect(ECONOMY_CONFIG.MAX_TAPS_PER_SECOND).toBe(10);
    expect(ECONOMY_CONFIG.TAP_BURST_CAPACITY).toBe(4);
    expect(getTapReward(1)).toBe('2.00');
    expect(COFFEE_CHAIN_CONFIG.OPENING_COST).toBe('3500.00');
    expect(AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER).toBe(6);
    expect(AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS).toBe(30_000);
  });

  it('accepts up to 4 simultaneous multitouch taps immediately and rejects excess without mutating state', () => {
    let state = createInitialGameState(12, FIXTURE_BASE_MS);
    let limiter = createTapRateLimiterState();

    // 4 simultaneous contacts at identical monotonic timestamp
    for (let i = 0; i < 4; i += 1) {
      const res = performTap(state, FIXTURE_BASE_MS, {
        rateLimiter: limiter,
        monotonicNowMs: 5_000,
      });
      expect(res.accepted).toBe(true);
      expect(res.earned).toBe('2.00');
      state = res.state;
      limiter = res.rateLimiter!;
    }
    expect(state.profile.balance).toBe('8.00');
    expect(state.profile.totalEarnedLifetime).toBe('8.00');
    expect(state.profile.totalTaps).toBe(4);

    // 5th simultaneous contact is cleanly rejected with zero side effects
    const fifth = performTap(state, FIXTURE_BASE_MS, {
      rateLimiter: limiter,
      monotonicNowMs: 5_000,
    });
    expect(fifth.accepted).toBe(false);
    expect(fifth.earned).toBe(ZERO_MONEY);
    expect(fifth.state).toBe(state);
    expect(fifth.state.profile.balance).toBe('8.00');
    expect(fifth.state.profile.totalEarnedLifetime).toBe('8.00');
    expect(fifth.state.profile.totalTaps).toBe(4);
  });

  it('caps bucket tokens at TAP_BURST_CAPACITY after long idle periods and resists backward monotonic jitter', () => {
    let limiter = createTapRateLimiterState();

    // Drain burst (4 taps) at mono=10_000
    for (let i = 0; i < 4; i += 1) {
      const consumed = consumeTapToken(limiter, 10_000);
      expect(consumed.accepted).toBe(true);
      limiter = consumed.state;
    }

    // 1 hour of inactivity must cap at burstCapacity = 4 (never 36,000 tokens!)
    const oneHourLaterMono = 10_000 + 3_600_000;
    const afterIdle1 = consumeTapToken(limiter, oneHourLaterMono);
    expect(afterIdle1.accepted).toBe(true);
    expect(afterIdle1.state.tokens).toBe(3);

    // Backward monotonic jitter does not generate negative elapsed panic or bonus tokens
    const jittered = consumeTapToken(afterIdle1.state, oneHourLaterMono - 50_000);
    expect(jittered.accepted).toBe(true);
    expect(jittered.state.tokens).toBe(2);
    expect(jittered.state.lastRefillMonotonicMs).toBe(oneHourLaterMono);

    // SessionClock monotonicNowMs stays strictly non-decreasing across OS wall-clock rollbacks & syncOnResume
    let wall = 1_700_000_000_000;
    let mono = 20_000;
    const clock = createSessionClock(
      () => wall,
      () => mono,
    );
    expect(clock.monotonicNowMs()).toBe(20_000);
    wall -= 7_200_000;
    mono += 500;
    expect(clock.syncOnResume()).toBe(1_700_000_000_000 - 7_200_000);
    expect(clock.monotonicNowMs()).toBe(20_500);
    mono -= 250; // monotonic jitter ignored
    expect(clock.monotonicNowMs()).toBe(20_500);
  });

  it.each([5, 10, 15, 20, 25])(
    'enforces sustained 10 CPS ceiling cleanly at %i CPS both without ads and with active 6x ad boost',
    (cps) => {
      const noAd = simulateTapsAtRate(cps, 10, { withAdBoost: false });
      const withAd = simulateTapsAtRate(cps, 30, { withAdBoost: true });

      const baseTapDec = toDecimal(getTapReward(1));

      if (cps <= ECONOMY_CONFIG.MAX_TAPS_PER_SECOND) {
        expect(noAd.acceptedCount).toBe(cps * 10);
        expect(noAd.rejectedCount).toBe(0);
        expect(noAd.state.profile.balance).toBe(toMoneyString(baseTapDec.times(cps * 10)));

        expect(withAd.acceptedCount).toBe(cps * 30);
        expect(withAd.rejectedCount).toBe(0);
        expect(withAd.state.profile.balance).toBe(
          toMoneyString(baseTapDec.times(cps * 30).times(6)),
        );
      } else {
        // After draining initial burst of 4 tokens in the first second, steady-state rate is capped at exactly 10 CPS.
        expect(noAd.acceptedCount).toBeLessThanOrEqual(10 * 10 + ECONOMY_CONFIG.TAP_BURST_CAPACITY);
        expect(noAd.steadyAccepted).toBeLessThanOrEqual(9 * 10);
        expect(noAd.steadyAccepted).toBeGreaterThanOrEqual(9 * 10 - 1);
        expect(noAd.rejectedCount).toBeGreaterThan(0);
        expect(noAd.state.profile.totalTaps).toBe(noAd.acceptedCount);
        expect(noAd.state.profile.balance).toBe(
          toMoneyString(baseTapDec.times(noAd.acceptedCount)),
        );

        // Active 30s 6x ad window at >10 CPS is bounded by 30s * 10 CPS = 300 + burst = ~303–304 valid taps.
        expect(withAd.acceptedCount).toBeLessThanOrEqual(30 * 10 + ECONOMY_CONFIG.TAP_BURST_CAPACITY);
        expect(withAd.steadyAccepted).toBeLessThanOrEqual(29 * 10);
        expect(withAd.rejectedCount).toBeGreaterThan(0);
        expect(withAd.state.profile.totalTaps).toBe(withAd.acceptedCount);
        expect(withAd.state.profile.balance).toBe(
          toMoneyString(baseTapDec.times(withAd.acceptedCount).times(6)),
        );
      }
    },
  );

  it('enforces the token bucket centrally in useGameStore tap() and tapBatch() without mutating state on rejects', async () => {
    let wallMs = FIXTURE_BASE_MS;
    let monoMs = 50_000;
    jest.spyOn(sessionClock, 'nowMs').mockImplementation(() => wallMs);
    jest.spyOn(sessionClock, 'monotonicNowMs').mockImplementation(() => monoMs);
    jest.spyOn(sessionClock, 'syncOnResume').mockImplementation(() => wallMs);

    await useGameStore.getState().resetProgress();
    (soundService.playSfx as jest.Mock).mockClear();

    // 4-finger multitouch batch succeeds in one store update
    const batch1 = useGameStore.getState().tapBatch(4);
    expect(batch1).toEqual(['2.00', '2.00', '2.00', '2.00']);
    expect(useGameStore.getState().gameState.profile.balance).toBe('8.00');
    expect(useGameStore.getState().gameState.profile.totalTaps).toBe(4);
    expect(soundService.playSfx).toHaveBeenCalledTimes(1);

    // Immediate 5th single tap and 4-finger batch are rejected cleanly
    expect(useGameStore.getState().tap()).toBeNull();
    expect(useGameStore.getState().tapBatch(4)).toEqual([]);
    expect(useGameStore.getState().gameState.profile.balance).toBe('8.00');
    expect(useGameStore.getState().gameState.profile.totalTaps).toBe(4);
    expect(soundService.playSfx).toHaveBeenCalledTimes(1);

    // Advancing monotonic clock by 200ms refills 2 tokens; partial batch of 4 only accepts 2
    wallMs += 200;
    monoMs += 200;
    const partialBatch = useGameStore.getState().tapBatch(4);
    expect(partialBatch).toEqual(['2.00', '2.00']);
    expect(useGameStore.getState().gameState.profile.balance).toBe('12.00');
    expect(useGameStore.getState().gameState.profile.totalTaps).toBe(6);
  });

  it('never drops business income, stock dividends, real estate rent, or pending upgrades during continuous 25 CPS tapping', () => {
    let setup: GameState = createInitialGameState(999, FIXTURE_BASE_MS, 'PassiveTester');
    setup = {
      ...setup,
      profile: {
        ...setup.profile,
        balance: '5000000.00',
        totalEarnedLifetime: '5000000.00',
      },
    };

    const bizBuy = buyBusiness(setup, 'coffee_chain', 'Bean Empire', FIXTURE_BASE_MS);
    if (!bizBuy.ok) throw new Error('Expected coffee_chain buy to succeed');
    setup = bizBuy.state;

    const upgStart = startBusinessUpgrade(setup, bizBuy.business.id, FIXTURE_BASE_MS);
    if (!upgStart.ok) throw new Error('Expected startBusinessUpgrade to succeed');
    setup = upgStart.state;

    const stockBuy = buyStockShares(setup, 'add', 5000, FIXTURE_BASE_MS);
    if (!stockBuy.ok) throw new Error('Expected dividend stock buy to succeed');
    setup = stockBuy.state;

    const propBuy = buyRealEstateProperty(setup, 're_lisbon_studio', FIXTURE_BASE_MS);
    if (!propBuy.ok) throw new Error('Expected real estate buy to succeed');
    setup = propBuy.state;

    // Run 10 minutes (600 seconds):
    // - Branch A: idle with 1s foreground settlement ticks (no tapping)
    // - Branch B: constant 25 CPS tapping interleaved with 1s foreground settlement ticks
    const totalSeconds = 600;
    let idleState = setup;
    let tapState = setup;
    let limiter = createTapRateLimiterState();
    let tapEarnings = toDecimal('0.00');

    for (let sec = 0; sec < totalSeconds; sec += 1) {
      const secBaseMs = FIXTURE_BASE_MS + sec * 1000;

      // 25 tap attempts within this 1-second window
      for (let t = 0; t < 25; t += 1) {
        const tapNowMs = secBaseMs + t * 40;
        const tapRes = performTap(tapState, tapNowMs, {
          rateLimiter: limiter,
          monotonicNowMs: 100_000 + sec * 1000 + t * 40,
        });
        limiter = tapRes.rateLimiter!;
        tapState = tapRes.state;
        if (tapRes.accepted) {
          tapEarnings = tapEarnings.plus(toDecimal(tapRes.earned));
        }
      }

      // 1-second foreground loop tick (matching useGameLoop)
      const tickMs = secBaseMs + 1000;
      idleState = settleTimeElapsed(idleState, tickMs).state;
      tapState = settleTimeElapsed(tapState, tickMs).state;
    }

    // Passive income earned in Branch B must equal Branch A to the exact cent ($0.00 lost).
    const idleGain = toDecimal(idleState.profile.balance).minus(toDecimal(setup.profile.balance));
    const tapPassiveGain = toDecimal(tapState.profile.balance)
      .minus(toDecimal(setup.profile.balance))
      .minus(tapEarnings);

    expect(idleGain.gt(0)).toBe(true);
    expect(tapPassiveGain.toFixed(2)).toBe(idleGain.toFixed(2));
    expect(tapState.lastTickAtMs).toBe(idleState.lastTickAtMs);
    expect(tapState.market).toEqual(idleState.market);
    expect(tapState.economy).toEqual(idleState.economy);
    // Starter coffee level 1->2 timer is 300s (5m), so within 600s both must finish to Lv 2 identically.
    expect(idleState.businesses[0]!.level).toBe(2);
    expect(tapState.businesses[0]!.level).toBe(2);
    expect(idleState.businesses[0]!.pendingUpgrade).toBeNull();
    expect(tapState.businesses[0]!.pendingUpgrade).toBeNull();
  });
});
