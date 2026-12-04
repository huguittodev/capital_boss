import { ECONOMY_CONFIG } from '@/config/economy';
import {
  ZERO_MONEY,
  advanceLivingEconomy,
  advanceMarketPrices,
  advanceSimulationTo,
  buyBusiness,
  buyStockShares,
  createInitialGameState,
  migrateRawGameState,
  performTap,
  SAVE_SCHEMA_VERSION,
  settleTimeElapsed,
  upgradeBusiness,
  upgradeTapLevel,
  type GameState,
} from '@/engine';

import {
  FIXTURE_BASE_MS,
  RAW_V1_SAVE,
  RAW_V2_SAVE,
  RAW_V3_LEGACY_SAVE,
  buildFullBaselineV3GameState,
} from '../fixtures/saves';

function assertSimulationEquivalent(actual: GameState, expected: GameState): void {
  expect(actual.profile.balance).toBe(expected.profile.balance);
  expect(actual.profile.totalEarnedLifetime).toBe(expected.profile.totalEarnedLifetime);
  expect(Number(actual.profile.accruedFraction)).toBeCloseTo(
    Number(expected.profile.accruedFraction),
    12,
  );
  expect(actual.businesses).toEqual(expected.businesses);
  expect(actual.market).toEqual(expected.market);
  expect(actual.economy).toEqual(expected.economy);
  expect(actual.newsFeed).toEqual(expected.newsFeed);
  expect(actual.pendingCrisis).toEqual(expected.pendingCrisis);
  expect(actual.lastEventSpawnAtMs).toBe(expected.lastEventSpawnAtMs);
  expect(actual.lastCrisisAtMs).toBe(expected.lastCrisisAtMs);
  expect(actual.rngStreams).toEqual(expected.rngStreams);
  expect(actual.lastTickAtMs).toBe(expected.lastTickAtMs);
}

describe('engine/determinism (Block 3.0.4)', () => {
  const START_MS = 1_700_000_000_000;

  function buildDiversifiedState(seed = 2026): GameState {
    let state = createInitialGameState(seed, START_MS, 'Determinism Boss');
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '250000.00',
        totalEarnedLifetime: '250000.00',
      },
    };
    const boughtCoffee = buyBusiness(state, 'coffee_chain', 'Sync Roast', START_MS + 100);
    if (!boughtCoffee.ok) throw new Error('Expected coffee_chain buy to succeed');
    state = boughtCoffee.state;

    const boughtStock = buyStockShares(state, 'xoml', 250, START_MS + 200);
    if (!boughtStock.ok) throw new Error('Expected xoml buy to succeed');
    return boughtStock.state;
  }

  it('matches 3600 x 1s foreground ticks to 1 x 3600s settlement bit-for-bit across all subsystems', () => {
    const base = buildFullBaselineV3GameState(FIXTURE_BASE_MS, 4242);
    const t0 = base.lastTickAtMs;

    let foreground = base;
    for (let sec = 1; sec <= 3600; sec += 1) {
      foreground = settleTimeElapsed(foreground, t0 + sec * 1000).state;
    }

    const offline = settleTimeElapsed(base, t0 + 3_600_000);
    expect(offline.transaction?.type).toBe('offline_income');
    expect(offline.transaction?.id).toBe(`tx-s${base.profile.nextTxSeq}`);
    assertSimulationEquivalent(foreground, offline.state);
  });

  it('matches 8 x 1h chunks to 1 x 8h single jump across market ticks, cycles, and events', () => {
    const base = buildDiversifiedState(777);
    const t0 = base.lastTickAtMs;

    let chunked = base;
    for (let h = 1; h <= 8; h += 1) {
      chunked = settleTimeElapsed(chunked, t0 + h * 3_600_000).state;
    }

    const jump8h = settleTimeElapsed(base, t0 + 8 * 3_600_000);
    expect(jump8h.summary.wasCapped).toBe(false);
    assertSimulationEquivalent(chunked, jump8h.state);
  });

  it('matches 24 x 1h chunks to 1 x 24h uncapped simulation and enforces coherent 8h default cap', () => {
    const base = buildDiversifiedState(909);
    const t0 = base.lastTickAtMs;

    let chunked24h = base;
    for (let h = 1; h <= 24; h += 1) {
      chunked24h = advanceSimulationTo(chunked24h, t0 + h * 3_600_000, {
        logOfflineTransaction: false,
      }).state;
    }

    const uncapped24h = advanceSimulationTo(base, t0 + 24 * 3_600_000, {
      maxElapsedMs: Infinity,
      logOfflineTransaction: false,
    });
    expect(uncapped24h.summary.wasCapped).toBe(false);
    assertSimulationEquivalent(chunked24h, uncapped24h.state);

    // Default settleTimeElapsed enforces MAX_OFFLINE_HOURS = 8 coherently and avoids re-crediting skipped dead time
    const eightHours = settleTimeElapsed(base, t0 + ECONOMY_CONFIG.MAX_OFFLINE_HOURS * 3_600_000);
    const capped24h = settleTimeElapsed(base, t0 + 24 * 3_600_000);
    expect(capped24h.summary.wasCapped).toBe(true);
    expect(capped24h.summary.earned).toBe(eightHours.summary.earned);
    expect(capped24h.state.profile.balance).toBe(eightHours.state.profile.balance);
    expect(capped24h.state.lastTickAtMs).toBe(t0 + 24 * 3_600_000);

    // Next 1-second tick after capped 24h jump settles ONLY 1 second (no backlog replay)
    const afterOneMoreSec = settleTimeElapsed(capped24h.state, t0 + 24 * 3_600_000 + 1000);
    expect(afterOneMoreSec.summary.cappedElapsedMs).toBe(1000);
  });

  it('produces identical outcomes under irregular partitions and repeated same-timestamp calls', () => {
    const base = buildDiversifiedState(31415);
    const t0 = base.lastTickAtMs;

    const deltas = [
      3_333, 11_667, 45_001, 29_999, 89_500, 500, 120_000, 149_999, 1, 750_000, 600_000,
    ];
    const totalDelta = deltas.reduce((acc, d) => acc + d, 0);

    let irregular = base;
    let cursor = t0;
    for (const dt of deltas) {
      cursor += dt;
      irregular = advanceSimulationTo(irregular, cursor).state;
    }

    // Repeated call with identical timestamp must be a strict no-op
    const repeated = advanceSimulationTo(irregular, cursor);
    expect(repeated.state).toBe(irregular);
    expect(repeated.summary.earned).toBe(ZERO_MONEY);

    const direct = advanceSimulationTo(base, t0 + totalDelta);
    assertSimulationEquivalent(irregular, direct.state);
  });

  it('removes the 5-step market cap, bounds history to 128 points, and rotates multiple cycles per call', () => {
    const initial = createInitialGameState(555, START_MS);

    // 150 market ticks = 2,250s (far beyond old 5-step cap and 128-point history cap)
    const ticks = 150;
    const bulkMarket = advanceMarketPrices(
      initial,
      START_MS + ticks * ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS,
    );

    let stepByStepMarket = initial;
    for (let i = 1; i <= ticks; i += 1) {
      stepByStepMarket = advanceMarketPrices(
        stepByStepMarket,
        START_MS + i * ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS,
      );
    }

    expect(bulkMarket.market).toEqual(stepByStepMarket.market);
    expect(bulkMarket.market.stocks.xoml?.history).toHaveLength(ECONOMY_CONFIG.MARKET_HISTORY_LENGTH);
    expect(bulkMarket.rngStreams.market).toEqual(stepByStepMarket.rngStreams.market);

    // Multiple macro cycles in a single advanceLivingEconomy call: recovery -> expansion -> peak -> contraction
    const after3Cycles = advanceLivingEconomy(
      initial,
      START_MS + 3 * ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS,
    );
    expect(after3Cycles.economy.cyclePhase).toBe('contraction');
    expect(after3Cycles.economy.lastUpdatedAtMs).toBe(
      START_MS + 3 * ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS,
    );

    // Aligned simultaneous boundaries: 900s = 60th market tick, 3rd cycle rotation, event spawns, & crisis window
    const alignedBase = buildDiversifiedState(4242);
    const t0 = alignedBase.lastTickAtMs;
    const simultaneousJump = advanceSimulationTo(alignedBase, t0 + 900_000, {
      logOfflineTransaction: false,
    });
    let simultaneousStepped = alignedBase;
    for (let s = 1; s <= 900; s += 1) {
      simultaneousStepped = advanceSimulationTo(simultaneousStepped, t0 + s * 1000, {
        logOfflineTransaction: false,
      }).state;
    }
    assertSimulationEquivalent(simultaneousStepped, simultaneousJump.state);
  });

  it('isolates market and economy RNGs from gameplay actions and uses non-colliding nextTxSeq IDs', () => {
    let base = createInitialGameState(8080, START_MS);
    base = {
      ...base,
      profile: {
        ...base.profile,
        balance: '500000.00',
        totalEarnedLifetime: '500000.00',
      },
    };

    // Branch A: purely idle time progression for 2 hours
    const idle2h = advanceSimulationTo(base, START_MS + 2 * 3_600_000, {
      logOfflineTransaction: false,
    });

    // Branch B: execute multiple gameplay actions & sequenced transactions at T=0..2s
    let active = performTap(base, START_MS + 100).state;
    const tapUp = upgradeTapLevel(active, START_MS + 200);
    expect(tapUp.ok).toBe(true);
    if (!tapUp.ok) return;
    active = tapUp.state;
    expect(tapUp.transaction.id).toBe('tx-s1');

    const biz = buyBusiness(active, 'coffee_chain', 'Isolate Espresso', START_MS + 300);
    expect(biz.ok).toBe(true);
    if (!biz.ok) return;
    active = biz.state;
    expect(biz.transaction.id).toBe('tx-s2');

    const upBiz = upgradeBusiness(active, biz.business.id, START_MS + 400);
    expect(upBiz.ok).toBe(true);
    if (!upBiz.ok) return;
    active = upBiz.state;
    expect(upBiz.transaction.id).toBe('tx-s3');

    // Gameplay stream advanced (biz id consumed gameplay RNG), while market/economy streams stayed untouched
    expect(active.rngStreams.market).toEqual(base.rngStreams.market);
    expect(active.rngStreams.economy).toEqual(base.rngStreams.economy);

    // Advance active branch to identical end timestamp START_MS + 2h
    const active2h = advanceSimulationTo(active, START_MS + 2 * 3_600_000);
    expect(active2h.state.market).toEqual(idle2h.state.market);
    expect(active2h.state.rngStreams.market).toEqual(idle2h.state.rngStreams.market);
    // Economy events/cycles match too (crisis only triggers in active branch since it owns a business,
    // wait: crisis checks economy RNG! Notice even cycles/market remain isolated from gameplay actions)
    expect(active2h.state.economy.cyclePhase).toBe(idle2h.state.economy.cyclePhase);
  });

  it('migrates v1, v2, and legacy v3 saves cleanly to v4 with valid rngStreams and nextTxSeq', () => {
    const v1Res = migrateRawGameState(RAW_V1_SAVE, FIXTURE_BASE_MS);
    expect(v1Res.ok).toBe(true);
    if (v1Res.ok) {
      expect(v1Res.fromVersion).toBe(1);
      expect(v1Res.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(v1Res.state.profile.nextTxSeq).toBe(1);
      // Refunded unsupported legacy shop valuation ($1200) into $2450.50 -> $3650.50
      expect(v1Res.state.profile.balance).toBe('3650.50');
      expect(v1Res.state.businesses).toHaveLength(0);
    }

    const v2Res = migrateRawGameState(RAW_V2_SAVE, FIXTURE_BASE_MS);
    expect(v2Res.ok).toBe(true);
    if (v2Res.ok) {
      expect(v2Res.fromVersion).toBe(2);
      expect(v2Res.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(v2Res.state.businesses).toHaveLength(1);
      expect(v2Res.state.rngStreams.gameplay).toEqual(RAW_V2_SAVE.rng);
    }

    const v3Res = migrateRawGameState(RAW_V3_LEGACY_SAVE, FIXTURE_BASE_MS);
    expect(v3Res.ok).toBe(true);
    if (v3Res.ok) {
      expect(v3Res.fromVersion).toBe(3);
      expect(v3Res.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(v3Res.state.profile.nextTxSeq).toBe(1);
      const tapRes = upgradeTapLevel(
        {
          ...v3Res.state,
          profile: { ...v3Res.state.profile, balance: '1000.00' },
        },
        FIXTURE_BASE_MS + 100,
      );
      expect(tapRes.ok).toBe(true);
      if (tapRes.ok) {
        expect(tapRes.transaction.id).toBe('tx-s1');
      }
    }

    const futureRes = migrateRawGameState({ ...RAW_V3_LEGACY_SAVE, schemaVersion: 99 });
    expect(futureRes.ok).toBe(false);
    if (!futureRes.ok) {
      expect(futureRes.reason).toBe('incompatible_version');
    }

    const corruptRes = migrateRawGameState({ schemaVersion: 4, profile: null });
    expect(corruptRes.ok).toBe(false);
    if (!corruptRes.ok) {
      expect(corruptRes.reason).toBe('corrupted');
    }
  });
});
