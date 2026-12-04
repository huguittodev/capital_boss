import { ECONOMY_CONFIG } from '@/config/economy';
import { findStockSpec } from '@/config/markets';

import {
  createInitialClockMeta,
  guardClockAdvance,
  shiftLiveTimelineAnchors,
} from './clockGuard';
import {
  findNextLivingEconomyBoundaryMs,
  stepLivingEconomyAtBoundary,
} from './livingEconomy';
import {
  createMarketWorkingBuffers,
  finalizeMarketWorkingBuffers,
  stepMarketWorkingBuffers,
} from './markets';
import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gtMoney,
  toDecimal,
  toMoneyString,
} from './money';
import {
  computeBusinessHourlyExact,
  computeRealEstateHourlyRentExact,
} from './selectors';
import {
  createSequencedTransaction,
  getRngStreams,
} from './txHelpers';
import type {
  GameState,
  OfflineSettlementSummary,
  TimestampMs,
  TransactionRecord,
} from './types';

const MS_PER_HOUR = 3_600_000;

export interface AdvanceSimulationOptions {
  /** Override maximum simulated elapsed window (defaults to MAX_OFFLINE_HOURS). Pass Infinity for uncapped continuous progression. */
  readonly maxElapsedMs?: number;
  /** Whether to emit an offline_income transaction when settled >= MIN_OFFLINE_MODAL_SECONDS. Defaults to true. */
  readonly logOfflineTransaction?: boolean;
}

export interface AdvanceSimulationResult {
  readonly state: GameState;
  readonly summary: OfflineSettlementSummary;
  readonly transaction?: TransactionRecord;
}

function pickEarlierBoundary(a: TimestampMs | null, b: TimestampMs | null): TimestampMs | null {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

/**
 * Unified chronological engine driver advancing passive income, market ticks,
 * macro economic cycles, market events, and executive crises boundary-by-boundary.
 * Ensures online foreground ticks and offline jumps produce identical outcomes.
 */
export function advanceSimulationTo(
  state: GameState,
  nowMs: TimestampMs,
  options?: AdvanceSimulationOptions,
): AdvanceSimulationResult {
  const guardResult = guardClockAdvance(state, nowMs);
  if (guardResult.kind !== 'proceed') {
    return {
      state: guardResult.state,
      summary: {
        elapsedMs: 0,
        cappedElapsedMs: 0,
        wasCapped: false,
        earned: ZERO_MONEY,
        settledAtMs: nowMs,
      },
    };
  }

  const effectiveState = guardResult.state;
  const startMs = effectiveState.lastTickAtMs;
  if (!Number.isFinite(nowMs) || nowMs <= startMs) {
    return {
      state: effectiveState,
      summary: {
        elapsedMs: 0,
        cappedElapsedMs: 0,
        wasCapped: false,
        earned: ZERO_MONEY,
        settledAtMs: nowMs,
      },
    };
  }

  const rawElapsedMs = nowMs - startMs;
  const defaultCapMs = ECONOMY_CONFIG.MAX_OFFLINE_HOURS * MS_PER_HOUR;
  const effectiveCapMs = options?.maxElapsedMs ?? defaultCapMs;
  const cappedElapsedMs = Number.isFinite(effectiveCapMs)
    ? Math.min(rawElapsedMs, Math.max(0, effectiveCapMs))
    : rawElapsedMs;
  const wasCapped = cappedElapsedMs < rawElapsedMs;
  const endMs = startMs + cappedElapsedMs;

  if (cappedElapsedMs <= 0) {
    const prevClock = effectiveState.clockMeta ?? createInitialClockMeta(nowMs);
    return {
      state: {
        ...effectiveState,
        clockMeta: {
          ...prevClock,
          maxObservedWallClockMs: Math.max(prevClock.maxObservedWallClockMs, nowMs),
        },
        lastTickAtMs: nowMs,
      },
      summary: {
        elapsedMs: rawElapsedMs,
        cappedElapsedMs: 0,
        wasCapped,
        earned: ZERO_MONEY,
        settledAtMs: nowMs,
      },
    };
  }

  const streams = getRngStreams(effectiveState);
  let marketRng = streams.market;
  let economyRng = streams.economy;
  const marketBuffers = createMarketWorkingBuffers(effectiveState.market);

  let economy = effectiveState.economy;
  let newsFeed = effectiveState.newsFeed;
  let pendingCrisis = effectiveState.pendingCrisis;
  let lastEventSpawnAtMs = effectiveState.lastEventSpawnAtMs;
  let lastCrisisAtMs = effectiveState.lastCrisisAtMs;

  let balance = effectiveState.profile.balance;
  let totalEarnedLifetime = effectiveState.profile.totalEarnedLifetime;
  let totalEarnedPeriod = toDecimal(0);
  let carryDec = toDecimal(effectiveState.profile.accruedFraction || '0');

  const hasPassiveStreams =
    effectiveState.businesses.length > 0 ||
    effectiveState.stockHoldings.length > 0 ||
    effectiveState.ownedProperties.length > 0;

  const realEstateHourlyExact =
    effectiveState.ownedProperties.length > 0
      ? computeRealEstateHourlyRentExact(effectiveState)
      : toDecimal(0);

  const stockDividendFactors = effectiveState.stockHoldings
    .map((holding) => {
      const spec = findStockSpec(holding.stockId);
      return spec
        ? {
            stockId: holding.stockId,
            rateFactor: toDecimal(holding.shares).times(toDecimal(spec.dividendHourlyRate)),
          }
        : null;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  let cachedBusinessesHourlyNet = toDecimal(0);
  let businessesCacheDirty = effectiveState.businesses.length > 0;

  const applySegmentEarnings = (segStart: TimestampMs, segEnd: TimestampMs): void => {
    if (!hasPassiveStreams || segEnd <= segStart) {
      return;
    }

    const elapsedSegMs = segEnd - segStart;
    let stockHourlyExact = toDecimal(0);
    for (let i = 0; i < stockDividendFactors.length; i += 1) {
      const item = stockDividendFactors[i]!;
      const stockEntry = marketBuffers.stocks[item.stockId];
      if (stockEntry) {
        stockHourlyExact = stockHourlyExact.plus(stockEntry.priceDec.times(item.rateFactor));
      }
    }

    if (businessesCacheDirty) {
      let bizSum = toDecimal(0);
      for (const business of effectiveState.businesses) {
        const hourly = computeBusinessHourlyExact(
          business,
          economy,
          segStart,
          effectiveState.businesses,
        );
        bizSum = bizSum.plus(hourly.net);
      }
      cachedBusinessesHourlyNet = bizSum;
      businessesCacheDirty = false;
    }

    const segmentHourlyNet = realEstateHourlyExact
      .plus(stockHourlyExact)
      .plus(cachedBusinessesHourlyNet);

    const segDelta = segmentHourlyNet.times(elapsedSegMs).dividedBy(MS_PER_HOUR);
    const totalWithCarry = segDelta.plus(carryDec);
    const snappedForCents = totalWithCarry.toDecimalPlaces(18, MoneyDecimal.ROUND_HALF_EVEN);
    const wholeCentsDecimal = snappedForCents.toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
    carryDec = totalWithCarry.minus(wholeCentsDecimal);

    if (!wholeCentsDecimal.isZero()) {
      const wholeCentsMoney = toMoneyString(wholeCentsDecimal);
      const nextBalanceRaw = addMoney(balance, wholeCentsMoney);
      balance = gtMoney(nextBalanceRaw, ZERO_MONEY) ? nextBalanceRaw : ZERO_MONEY;
      totalEarnedPeriod = totalEarnedPeriod.plus(wholeCentsDecimal);
      if (wholeCentsDecimal.greaterThan(0)) {
        totalEarnedLifetime = addMoney(totalEarnedLifetime, wholeCentsMoney);
      }
    }
  };

  let curMs = startMs;

  while (true) {
    const rawNextMarketMs = marketBuffers.lastUpdatedAtMs + ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;
    const marketCandidate =
      rawNextMarketMs <= endMs ? Math.max(curMs, rawNextMarketMs) : null;

    const livingCandidate = findNextLivingEconomyBoundaryMs(
      economy,
      lastEventSpawnAtMs,
      lastCrisisAtMs,
      effectiveState.businesses.length,
      pendingCrisis !== null,
      curMs,
      endMs,
    );

    const nextBoundary = pickEarlierBoundary(marketCandidate, livingCandidate);
    if (nextBoundary === null) {
      break;
    }

    if (nextBoundary > curMs) {
      applySegmentEarnings(curMs, nextBoundary);
      curMs = nextBoundary;
    }

    let advancedAnything = false;

    if (marketCandidate === nextBoundary) {
      marketRng = stepMarketWorkingBuffers(marketBuffers, marketRng, economy.cyclePhase);
      advancedAnything = true;
    }

    if (livingCandidate === nextBoundary) {
      const crossedScheduledStart = economy.activeEvents.some(
        (ev) => ev.startsAtMs === nextBoundary,
      );
      const stepRes = stepLivingEconomyAtBoundary(
        {
          balance,
          businessesCount: effectiveState.businesses.length,
          economy,
          newsFeed,
          pendingCrisis,
          lastEventSpawnAtMs,
          lastCrisisAtMs,
          economyRng,
        },
        nextBoundary,
      );
      if (stepRes.changed) {
        advancedAnything = true;
      }
      if (crossedScheduledStart || stepRes.economy !== economy) {
        businessesCacheDirty = effectiveState.businesses.length > 0;
      }
      economy = stepRes.economy;
      newsFeed = stepRes.newsFeed;
      pendingCrisis = stepRes.pendingCrisis;
      lastEventSpawnAtMs = stepRes.lastEventSpawnAtMs;
      lastCrisisAtMs = stepRes.lastCrisisAtMs;
      economyRng = stepRes.economyRng;
    }

    if (!advancedAnything && nextBoundary <= curMs) {
      break;
    }
  }

  if (curMs < endMs) {
    applySegmentEarnings(curMs, endMs);
  }

  const finalizedMarket = finalizeMarketWorkingBuffers(marketBuffers);
  const skippedMs = wasCapped ? nowMs - endMs : 0;

  const earned = toMoneyString(totalEarnedPeriod);
  const shouldLogOfflineTx =
    (options?.logOfflineTransaction ?? true) &&
    cappedElapsedMs >= ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000 &&
    gtMoney(earned, ZERO_MONEY);

  let nextTxSeq = effectiveState.profile.nextTxSeq;
  let transaction: TransactionRecord | undefined;

  if (shouldLogOfflineTx) {
    const [tx, updatedSeq] = createSequencedTransaction(
      nextTxSeq,
      'offline_income',
      earned,
      balance,
      nowMs,
      `offline-${Math.round(cappedElapsedMs / 1000)}s`,
    );
    transaction = tx;
    nextTxSeq = updatedSeq;
  }

  const prevClockMeta = effectiveState.clockMeta ?? createInitialClockMeta(nowMs);
  let nextState: GameState = {
    ...effectiveState,
    profile: {
      ...effectiveState.profile,
      balance,
      totalEarnedLifetime,
      accruedFraction: carryDec.toString(),
      nextTxSeq,
    },
    market: finalizedMarket,
    economy,
    newsFeed,
    pendingCrisis,
    lastEventSpawnAtMs,
    lastCrisisAtMs,
    rngStreams: {
      ...streams,
      market: marketRng,
      economy: economyRng,
    },
    clockMeta: {
      ...prevClockMeta,
      maxObservedWallClockMs: Math.max(prevClockMeta.maxObservedWallClockMs, nowMs),
    },
    lastTickAtMs: endMs,
  };

  if (skippedMs > 0) {
    nextState = shiftLiveTimelineAnchors(nextState, skippedMs, {
      shiftActiveTimers: false,
    });
  }

  return {
    state: nextState,
    transaction,
    summary: {
      elapsedMs: rawElapsedMs,
      cappedElapsedMs,
      wasCapped,
      earned,
      settledAtMs: nowMs,
    },
  };
}
