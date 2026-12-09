import { BUSINESS_CATEGORIES } from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import { CYCLE_ORDER } from '@/config/livingEconomy';
import { findEmpireRankSpec } from '@/config/ranks';
import {
  activateBusinessIncomeAdBoost,
  activateTapAdBoost,
  addMoney,
  advanceSimulationTo,
  buyBusiness,
  claimOfflineAdDouble,
  createInitialGameState,
  createTapRateLimiterState,
  getBusinessUpgradeCost,
  getBusinessesHourlyNetProfit,
  getNetWorth,
  getTapUpgradeCost,
  gteMoney,
  performTap,
  speedUpBusinessUpgrade,
  startBusinessUpgrade,
  subMoney,
  toDecimal,
  toMoneyString,
  upgradeBusiness,
  upgradeTapLevel,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS } from '../fixtures/saves';

const HOUR_MS = 3_600_000;
const OFFLINE_CAP_MS = ECONOMY_CONFIG.MAX_OFFLINE_HOURS * HOUR_MS;

interface SimulationResult {
  readonly day: number;
  readonly balance: string;
  readonly netWorth: string;
  readonly businessesCount: number;
  readonly hourlyNet: string;
}

/**
 * Advances a 8h offline block cleanly for long multi-year Monte Carlo sweeps:
 * - For day <= 3 (or full engine validation), runs exact boundary-by-boundary `advanceSimulationTo`.
 * - For day > 3 (30d / 365d horizon sweeps), rotates macro cycle & integrates piecewise hourly net profit
 *   across ad-boost expiration and `pendingUpgrade` construction boundaries deterministically in O(1).
 */
function advanceHorizonBlock(
  state: GameState,
  nowMs: number,
  targetMs: number,
  useFullBoundaryEngine: boolean,
  skipMarketTicks: boolean,
): GameState {
  if (useFullBoundaryEngine) {
    const sim = advanceSimulationTo(state, targetMs, {
      skipMarketTicks,
      logOfflineTransaction: false,
    });
    return sim.state.pendingCrisis ? { ...sim.state, pendingCrisis: null } : sim.state;
  }

  let s = state;
  // Split at income boost expiry if it lands inside [nowMs, targetMs], and resolve finished construction timers.
  const boostEnd = s.adBoosts?.incomeBoostEndsAtMs ?? 0;
  const splitMs = boostEnd > nowMs && boostEnd < targetMs ? boostEnd : null;
  const segments: readonly [number, number][] = splitMs
    ? [
        [nowMs, splitMs],
        [splitMs, targetMs],
      ]
    : [[nowMs, targetMs]];

  for (const [segStart, segEnd] of segments) {
    const hours = (segEnd - segStart) / HOUR_MS;
    const hourlyNet = getBusinessesHourlyNetProfit(s, segStart);
    const earnedDec = toDecimal(hourlyNet).times(hours);
    if (earnedDec.gt(0)) {
      const earnedStr = toMoneyString(earnedDec);
      s = {
        ...s,
        profile: {
          ...s.profile,
          balance: addMoney(s.profile.balance, earnedStr),
          totalEarnedLifetime: addMoney(s.profile.totalEarnedLifetime, earnedStr),
        },
      };
    }

    // Complete any pending construction timer whose completion fell inside this segment.
    for (const biz of s.businesses) {
      if (biz.pendingUpgrade && biz.pendingUpgrade.completesAtMs <= segEnd) {
        const upgCost = biz.pendingUpgrade.costPaid;
        const refundedState: GameState = {
          ...s,
          profile: {
            ...s.profile,
            balance: addMoney(s.profile.balance, upgCost),
          },
          businesses: s.businesses.map((b) =>
            b.id === biz.id ? { ...b, pendingUpgrade: null } : b,
          ),
        };
        const completed = upgradeBusiness(refundedState, biz.id, biz.pendingUpgrade.completesAtMs);
        if (completed.ok) {
          s = completed.state;
        }
      }
    }
  }

  // Advance deterministic macro cycle smoothly every 24h block equivalent.
  const curIdx = CYCLE_ORDER.indexOf(s.economy.cyclePhase);
  const nextPhase = CYCLE_ORDER[(curIdx + 1) % CYCLE_ORDER.length] ?? 'recovery';
  return {
    ...s,
    economy: {
      ...s.economy,
      cyclePhase: nextPhase,
      lastUpdatedAtMs: targetMs,
    },
    lastTickAtMs: targetMs,
  };
}

/**
 * Deterministic multi-day player progression bot stepping in realistic <= 8h intervals.
 * Compares baseline play vs voluntary AdMob usage (click 6x, +40% business income, -50% speedup, 2x offline).
 */
function runPlayerSimulation(
  seed: number,
  totalDays: number,
  useVoluntaryAds: boolean,
  fullTickDays: number = 2,
  skipMarketTicks: boolean = true,
): SimulationResult[] {
  let state: GameState = createInitialGameState(seed, FIXTURE_BASE_MS, `Sim-${seed}`);
  let nowMs = FIXTURE_BASE_MS;
  let tapLimiter = createTapRateLimiterState();
  let rewardSeq = 0;
  const snapshots: SimulationResult[] = [];

  for (let day = 1; day <= totalDays; day += 1) {
    // 3 daily check-ins (morning, afternoon, evening) separated by <= 8h offline intervals.
    for (let session = 0; session < 3; session += 1) {
      const targetMs = nowMs + OFFLINE_CAP_MS;
      const beforeBal = state.profile.balance;
      state = advanceHorizonBlock(
        state,
        nowMs,
        targetMs,
        day <= fullTickDays,
        skipMarketTicks,
      );
      nowMs = targetMs;

      // Voluntary AdMob reward #1: Double offline earnings once per day on first check-in.
      if (useVoluntaryAds && session === 0) {
        const offlineDelta = subMoney(state.profile.balance, beforeBal);
        if (toDecimal(offlineDelta).gt(0)) {
          rewardSeq += 1;
          const res = claimOfflineAdDouble(state, offlineDelta, `mc-off-${rewardSeq}`, nowMs);
          if (res.ok) state = res.state;
        }
      }

      // Voluntary AdMob reward #2: 6x tap boost during active session (day 1-14 seed phase).
      if (useVoluntaryAds && session === 0 && day <= 14) {
        rewardSeq += 1;
        const tapBoost = activateTapAdBoost(state, `mc-tap-${rewardSeq}`, nowMs);
        if (tapBoost.ok) state = tapBoost.state;
      }

      // Active taps during session respecting the 10 CPS monotonic token bucket.
      const tapsThisSession = day <= 5 ? 60 : 10;
      for (let t = 0; t < tapsThisSession; t += 1) {
        const tapMs = nowMs + t * 200;
        const tapRes = performTap(state, tapMs, {
          rateLimiter: tapLimiter,
          monotonicNowMs: tapMs - FIXTURE_BASE_MS,
        });
        tapLimiter = tapRes.rateLimiter!;
        state = tapRes.state;
      }
      nowMs += tapsThisSession * 200;

      // Upgrade clicker if cheap (< 35% of balance) on early days.
      const tapCost = getTapUpgradeCost(state.profile.tapLevel);
      if (tapCost && toDecimal(state.profile.balance).times(0.35).gte(toDecimal(tapCost))) {
        const upTap = upgradeTapLevel(state, nowMs);
        if (upTap.ok) state = upTap.state;
      }

      // Voluntary AdMob reward #3: +40% business income boost if owning companies.
      if (useVoluntaryAds && state.businesses.length > 0 && session === 1) {
        rewardSeq += 1;
        const incBoost = activateBusinessIncomeAdBoost(state, `mc-inc-${rewardSeq}`, nowMs);
        if (incBoost.ok) state = incBoost.state;
      }

      // Buy new company when affordable & within rank slot capacity using live catalog prices.
      const maxSlots = state.empireProgression
        ? findEmpireRankSpec(state.empireProgression.unlockedRankId).maxBusinessSlots
        : 5;
      if (state.businesses.length < maxSlots) {
        for (const cand of BUSINESS_CATEGORIES) {
          if (
            state.businesses.length < maxSlots &&
            state.businesses.filter((b) => b.sectorId === cand.sectorId).length < 2 &&
            gteMoney(state.profile.balance, cand.fromCost)
          ) {
            const opened = buyBusiness(
              state,
              cand.sectorId,
              `${cand.sectorId}-${state.businesses.length + 1}`,
              nowMs,
            );
            if (opened.ok) {
              state = opened.state;
              break;
            }
          }
        }
      }

      // Queue timed upgrades on owned businesses and optionally watch speedup ad.
      for (let i = 0; i < state.businesses.length; i += 1) {
        const biz = state.businesses[i]!;
        if (biz.pendingUpgrade) {
          if (useVoluntaryAds && session === 2) {
            rewardSeq += 1;
            const sped = speedUpBusinessUpgrade(state, biz.id, `mc-spd-${rewardSeq}`, nowMs);
            if (sped.ok) state = sped.state;
          }
          continue;
        }
        const cost = getBusinessUpgradeCost(biz);
        if (cost !== null && gteMoney(state.profile.balance, cost)) {
          const started = startBusinessUpgrade(state, biz.id, nowMs);
          if (started.ok) {
            state = started.state;
          }
        }
      }
    }

    if (day === 1 || day === 7 || day === 30 || day === 365 || day === totalDays) {
      const nw = getNetWorth(state);
      const hourly = getBusinessesHourlyNetProfit(state, nowMs);
      snapshots.push({
        day,
        balance: state.profile.balance,
        netWorth: nw,
        businessesCount: state.businesses.length,
        hourlyNet: hourly,
      });
    }
  }

  return snapshots;
}

describe('engine/monteCarlo (Deterministic 1d / 7d / 30d / 365d Equilibrium Simulations)', () => {
  it('reaches healthy 1d, 7d, 30d, and 365d equilibrium without NaN, negative cash, or stagnation', () => {
    const seeds = [101, 202, 303];
    const baselineRuns = seeds.map((s) => runPlayerSimulation(s, 365, false));
    const adRuns = seeds.map((s) => runPlayerSimulation(s, 365, true));

    for (let idx = 0; idx < seeds.length; idx += 1) {
      const base = baselineRuns[idx]!;
      const boosted = adRuns[idx]!;

      expect(base.map((x) => x.day)).toEqual([1, 7, 30, 365]);
      expect(boosted.map((x) => x.day)).toEqual([1, 7, 30, 365]);

      for (let h = 0; h < base.length; h += 1) {
        const bSnap = base[h]!;
        const aSnap = boosted[h]!;

        expect(toDecimal(bSnap.balance).isFinite()).toBe(true);
        expect(toDecimal(bSnap.balance).gte(0)).toBe(true);
        expect(toDecimal(bSnap.netWorth).gt(0)).toBe(true);

        expect(toDecimal(aSnap.balance).isFinite()).toBe(true);
        expect(toDecimal(aSnap.balance).gte(0)).toBe(true);
        expect(toDecimal(aSnap.netWorth).gt(0)).toBe(true);
      }

      // Voluntary ad engagement accelerates net worth smoothly over 30d and 365d without blowing up precision.
      const base30 = toDecimal(base[2]!.netWorth);
      const ads30 = toDecimal(boosted[2]!.netWorth);
      const base365 = toDecimal(base[3]!.netWorth);
      const ads365 = toDecimal(boosted[3]!.netWorth);

      expect(base365.gt(base30)).toBe(true);
      expect(ads365.gt(ads30)).toBe(true);
      expect(ads30.gte(base30)).toBe(true);
      expect(ads365.gt(base365)).toBe(true);
    }
  });

  it('keeps 24h full market-tick simulation finite and deterministic alongside business growth', () => {
    const dayFull = runPlayerSimulation(777, 1, true, 1, false);
    expect(dayFull).toHaveLength(1);
    expect(toDecimal(dayFull[0]!.netWorth).gt(0)).toBe(true);
    expect(toDecimal(dayFull[0]!.balance).isFinite()).toBe(true);
  });
});
