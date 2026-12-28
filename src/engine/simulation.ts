import { ECONOMY_CONFIG } from '@/config/economy';
import { findStockSpec } from '@/config/markets';

import {
  getBusinessEcosystemModifiers,
} from './corporateGroup';
import {
  createInitialClockMeta,
  guardClockAdvance,
  shiftLiveTimelineAnchors,
} from './clockGuard';
import {
  findNextLivingEconomyBoundaryMs,
  stepLivingEconomyAtBoundary,
} from './livingEconomy';
import { resolveSectorAdapter } from './sectors';
import {
  createMarketWorkingBuffers,
  finalizeMarketWorkingBuffers,
  stepMarketWorkingBuffers,
  type MarketWorkingBuffers,
} from './marketRegimes';
import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gtMoney,
  toDecimal,
  toMoneyString,
} from './money';
import {
  getNextAuctionHouseBoundaryMs,
  stepAuctionHouseAtBoundary,
} from './sectors/auctionHouse';
import {
  advanceGameStudioSegment,
  getNextGameStudioBoundaryMs,
  stepGameStudioAtBoundary,
} from './sectors/gameStudioLifecycle';
import {
  getNextAirlineBoundaryMs,
  stepAirlineAtBoundary,
} from './sectors/globalAirline';
import {
  getNextFashionBoundaryMs,
} from './sectors/fashionHouse';
import {
  getNextNeobankBoundaryMs,
  stepNeobankAtBoundary,
} from './sectors/neobank';
import {
  getNextSaasBoundaryMs,
  stepSaasAtBoundary,
} from './sectors/saas';
import {
  computeBusinessesTotalHourlyExact,
  computeRealEstateHourlyRentExact,
  syncEmpireProgression,
} from './selectors';
import {
  createSequencedTransaction,
  getRngStreams,
} from './txHelpers';
import type {
  BusinessEntity,
  EcosystemLinkInstance,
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
  /** Skip 15s market random-walk ticks (used by multi-year deterministic Monte Carlo runs). */
  readonly skipMarketTicks?: boolean;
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

function findNextBusinessBoundaryMs(
  businesses: readonly BusinessEntity[],
  curMs: TimestampMs,
  endMs: TimestampMs,
  ecosystemLinks: readonly EcosystemLinkInstance[],
): TimestampMs | null {
  let earliest: TimestampMs | null = null;
  for (let i = 0; i < businesses.length; i += 1) {
    const biz = businesses[i]!;
    if (biz.sectorId === 'game_studio' && biz.gameStudioState) {
      earliest = pickEarlierBoundary(
        earliest,
        getNextGameStudioBoundaryMs(biz.gameStudioState, curMs, endMs),
      );
    } else if (biz.sectorId === 'saas_startup' && biz.saasState) {
      earliest = pickEarlierBoundary(
        earliest,
        getNextSaasBoundaryMs(biz.saasState, curMs, endMs),
      );
    } else if (biz.sectorId === 'auction_house' && biz.auctionState) {
      earliest = pickEarlierBoundary(
        earliest,
        getNextAuctionHouseBoundaryMs(biz, curMs, endMs, ecosystemLinks),
      );
    } else if (biz.sectorId === 'global_airline' && biz.airlineState) {
      earliest = pickEarlierBoundary(
        earliest,
        getNextAirlineBoundaryMs(biz.airlineState, curMs, endMs),
      );
    } else if (biz.sectorId === 'neobank' && biz.neobankState) {
      earliest = pickEarlierBoundary(
        earliest,
        getNextNeobankBoundaryMs(biz.neobankState, curMs, endMs),
      );
    } else if (biz.sectorId === 'fashion_house' && biz.fashionState) {
      earliest = pickEarlierBoundary(
        earliest,
        getNextFashionBoundaryMs(biz.fashionState, curMs, endMs),
      );
    }
    if (biz.pendingUpgrade) {
      const upgEnd = biz.pendingUpgrade.completesAtMs;
      if (upgEnd <= endMs) {
        earliest = pickEarlierBoundary(earliest, Math.max(curMs, upgEnd));
      }
    }
  }
  return earliest;
}

/**
 * Unified chronological engine driver advancing passive income, market ticks,
 * macro economic cycles, market events, executive crises, Game Studio lifecycles,
 * and Cloud SaaS Live-Ops/automation boundary-by-boundary.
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
  let gameplayRng = streams.gameplay;
  let marketBuffers: MarketWorkingBuffers | null = null;
  let mutableBusinesses: BusinessEntity[] | null = null;
  let businesses: readonly BusinessEntity[] = effectiveState.businesses;
  const setBusinessAt = (index: number, nextBiz: BusinessEntity): void => {
    if (!mutableBusinesses) {
      mutableBusinesses = [...effectiveState.businesses];
      businesses = mutableBusinesses;
    }
    mutableBusinesses[index] = nextBiz;
  };
  let economy = effectiveState.economy;
  let newsFeed = effectiveState.newsFeed;
  let pendingCrisis = effectiveState.pendingCrisis;
  let lastEventSpawnAtMs = effectiveState.lastEventSpawnAtMs;
  let lastCrisisAtMs = effectiveState.lastCrisisAtMs;

  let balance = effectiveState.profile.balance;
  let totalEarnedLifetime = effectiveState.profile.totalEarnedLifetime;
  let nextTxSeq = effectiveState.profile.nextTxSeq;
  let totalEarnedPeriod = toDecimal(0);
  let carryDec = toDecimal(effectiveState.profile.accruedFraction || '0');
  let dividendCarryDec = toDecimal(
    effectiveState.financialStats?.dividendAccruedFraction || '0',
  );
  let totalDividendsPeriod = toDecimal(0);
  let hadDividendActivity = false;

  const studioDigests = new Map<
    string,
    {
      reviews: number;
      copies: number;
      fans: number;
      revDec: InstanceType<typeof MoneyDecimal>;
      retired: string[];
    }
  >();

  const ensureDigestEntry = (bizId: string) => {
    let entry = studioDigests.get(bizId);
    if (!entry) {
      entry = { reviews: 0, copies: 0, fans: 0, revDec: toDecimal(0), retired: [] };
      studioDigests.set(bizId, entry);
    }
    return entry;
  };

  const hasPassiveStreams =
    businesses.length > 0 ||
    effectiveState.stockHoldings.length > 0 ||
    effectiveState.ownedProperties.length > 0;

  const realEstateHourlyExact =
    effectiveState.ownedProperties.length > 0
      ? computeRealEstateHourlyRentExact(effectiveState)
      : toDecimal(0);

  const stockDividendFactors = effectiveState.stockHoldings
    .map((holding) => {
      if (!(holding.shares > 0 && Number.isFinite(holding.shares))) {
        return null;
      }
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
  let businessesCacheDirty = businesses.length > 0;
  let cachedUnsteppedStockHourlyExact: InstanceType<typeof MoneyDecimal> | null = null;
  let studioPendingStartMs: number[] | null = null;

  const flushStudioSegment = (bizIndex: number, segEnd: TimestampMs): void => {
    if (!studioPendingStartMs) return;
    const pStart = studioPendingStartMs[bizIndex] ?? -1;
    if (pStart < 0 || segEnd <= pStart) {
      studioPendingStartMs[bizIndex] = -1;
      return;
    }
    studioPendingStartMs[bizIndex] = -1;
    const biz = businesses[bizIndex]!;
    if (biz.sectorId === 'game_studio' && biz.gameStudioState && biz.gameStudioState.publishedGames.length > 0) {
      const ecoMods = getBusinessEcosystemModifiers(
        biz.id,
        biz.sectorId,
        effectiveState.ecosystemLinks,
      );
      const segDelta = advanceGameStudioSegment(
        biz.gameStudioState,
        pStart,
        segEnd,
        ecoMods.gameFanMult,
      );
      if (segDelta.studio !== biz.gameStudioState) {
        setBusinessAt(bizIndex, {
          ...biz,
          gameStudioState: segDelta.studio,
        });
        const dEntry = ensureDigestEntry(biz.id);
        dEntry.copies += segDelta.copiesSoldDelta;
        dEntry.fans += segDelta.fansGainedDelta;
        dEntry.revDec = dEntry.revDec.plus(segDelta.catalogRevenueDec);
      }
    }
  };

  const applySegmentEarnings = (segStart: TimestampMs, segEnd: TimestampMs): void => {
    if (!hasPassiveStreams || segEnd <= segStart) {
      return;
    }

    const elapsedSegMs = segEnd - segStart;

    for (let i = 0; i < businesses.length; i += 1) {
      const biz = businesses[i]!;
      if (biz.sectorId === 'game_studio' && biz.gameStudioState && biz.gameStudioState.publishedGames.length > 0) {
        if (!studioPendingStartMs) {
          studioPendingStartMs = new Array<number>(businesses.length).fill(-1);
        }
        if (studioPendingStartMs[i]! < 0) {
          studioPendingStartMs[i] = segStart;
        }
      }
    }

    let stockHourlyExact = toDecimal(0);
    if (stockDividendFactors.length > 0) {
      if (marketBuffers) {
        for (let i = 0; i < stockDividendFactors.length; i += 1) {
          const item = stockDividendFactors[i]!;
          const stockEntry = marketBuffers.stocks[item.stockId];
          if (stockEntry) {
            stockHourlyExact = stockHourlyExact.plus(stockEntry.priceDec.times(item.rateFactor));
          }
        }
      } else {
        if (cachedUnsteppedStockHourlyExact === null) {
          let sum = toDecimal(0);
          for (let i = 0; i < stockDividendFactors.length; i += 1) {
            const item = stockDividendFactors[i]!;
            const stockState = effectiveState.market.stocks[item.stockId];
            if (stockState) {
              sum = sum.plus(toDecimal(stockState.currentPrice).times(item.rateFactor));
            }
          }
          cachedUnsteppedStockHourlyExact = sum;
        }
        stockHourlyExact = cachedUnsteppedStockHourlyExact;
      }
    }

    if (businessesCacheDirty) {
      const activeIncomeBoost =
        effectiveState.adBoosts && segStart < effectiveState.adBoosts.incomeBoostEndsAtMs
          ? effectiveState.adBoosts.incomeBoostBonusRatio
          : 0;
      cachedBusinessesHourlyNet = computeBusinessesTotalHourlyExact(
        businesses,
        economy,
        segStart,
        effectiveState.holdings,
        effectiveState.ecosystemLinks,
        activeIncomeBoost,
      );
      businessesCacheDirty = false;
    }

    const segmentHourlyNet = realEstateHourlyExact
      .plus(stockHourlyExact)
      .plus(cachedBusinessesHourlyNet);

    if (stockDividendFactors.length > 0 && stockHourlyExact.greaterThan(0)) {
      hadDividendActivity = true;
      const divDelta = stockHourlyExact.times(elapsedSegMs).dividedBy(MS_PER_HOUR);
      const divWithCarry = divDelta.plus(dividendCarryDec);
      const divSnapped = divWithCarry.toDecimalPlaces(18, MoneyDecimal.ROUND_HALF_EVEN);
      const divWholeCents = divSnapped.toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
      dividendCarryDec = divWithCarry.minus(divWholeCents);
      if (!divWholeCents.isZero()) {
        totalDividendsPeriod = totalDividendsPeriod.plus(divWholeCents);
      }
    }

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
    const currentMarketUpdatedAtMs = marketBuffers
      ? marketBuffers.lastUpdatedAtMs
      : effectiveState.market.lastUpdatedAtMs;
    const rawNextMarketMs = currentMarketUpdatedAtMs + ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;
    const marketCandidate = options?.skipMarketTicks
      ? null
      : rawNextMarketMs <= endMs
        ? Math.max(curMs, rawNextMarketMs)
        : null;

    const livingCandidate = findNextLivingEconomyBoundaryMs(
      economy,
      lastEventSpawnAtMs,
      lastCrisisAtMs,
      businesses.length,
      pendingCrisis !== null,
      curMs,
      endMs,
    );

    const businessCandidate = findNextBusinessBoundaryMs(
      businesses,
      curMs,
      endMs,
      effectiveState.ecosystemLinks,
    );

    const adBoostEnd = effectiveState.adBoosts?.incomeBoostEndsAtMs ?? 0;
    const adBoostCandidate =
      adBoostEnd > curMs && adBoostEnd <= endMs ? adBoostEnd : null;

    const nextBoundary = pickEarlierBoundary(
      pickEarlierBoundary(marketCandidate, livingCandidate),
      pickEarlierBoundary(businessCandidate, adBoostCandidate),
    );
    if (nextBoundary === null) {
      break;
    }

    const steppedForward = nextBoundary > curMs;
    if (steppedForward) {
      applySegmentEarnings(curMs, nextBoundary);
      curMs = nextBoundary;
    }

    let advancedAnything = false;

    if (marketCandidate === nextBoundary) {
      if (!marketBuffers) {
        marketBuffers = createMarketWorkingBuffers(effectiveState.market);
      }
      marketRng = stepMarketWorkingBuffers(marketBuffers, marketRng, economy.cyclePhase, {
        activeEvents: economy.activeEvents,
        emitEvents: true,
      });
      advancedAnything = true;
    }

    if (livingCandidate === nextBoundary) {
      const crossedScheduledStart = economy.activeEvents.some(
        (ev) => ev.startsAtMs === nextBoundary,
      );
      const stepRes = stepLivingEconomyAtBoundary(
        {
          balance,
          businessesCount: businesses.length,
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
        businessesCacheDirty = businesses.length > 0;
      }
      economy = stepRes.economy;
      newsFeed = stepRes.newsFeed;
      pendingCrisis = stepRes.pendingCrisis;
      lastEventSpawnAtMs = stepRes.lastEventSpawnAtMs;
      lastCrisisAtMs = stepRes.lastCrisisAtMs;
      economyRng = stepRes.economyRng;
    }

    if (adBoostCandidate === nextBoundary) {
      businessesCacheDirty = businesses.length > 0;
      advancedAnything = true;
    }

    if (businessCandidate === nextBoundary) {
      for (let i = 0; i < businesses.length; i += 1) {
        let biz = businesses[i]!;
        if (biz.pendingUpgrade && biz.pendingUpgrade.completesAtMs <= nextBoundary) {
          const pendingUpgrade = biz.pendingUpgrade;
          if (biz.sectorId === 'game_studio') {
            flushStudioSegment(i, nextBoundary);
            biz = businesses[i]!;
          }
          biz = resolveSectorAdapter(biz).applyUpgrade(
            { ...biz, pendingUpgrade: null },
            pendingUpgrade.costPaid,
          );
          setBusinessAt(i, biz);
          advancedAnything = true;
          businessesCacheDirty = true;
        }
        if (biz.sectorId === 'game_studio' && biz.gameStudioState) {
          flushStudioSegment(i, nextBoundary);
          biz = businesses[i]!;
          const stStep = stepGameStudioAtBoundary(biz.gameStudioState!, nextBoundary);
          if (stStep.changed) {
            advancedAnything = true;
            businessesCacheDirty = true;
            setBusinessAt(i, { ...biz, gameStudioState: stStep.studio });
            if (stStep.reviewsRevealedCount > 0 || stStep.retiredGameTitles.length > 0) {
              const dEntry = ensureDigestEntry(biz.id);
              dEntry.reviews += stStep.reviewsRevealedCount;
              for (const title of stStep.retiredGameTitles) {
                dEntry.retired.push(title);
              }
            }
          }
        } else if (biz.sectorId === 'saas_startup' && biz.saasState) {
          const saasStep = stepSaasAtBoundary(
            {
              business: biz,
              balance,
              nextTxSeq,
              gameplayRng,
            },
            nextBoundary,
          );
          if (saasStep.changed) {
            advancedAnything = true;
            businessesCacheDirty = true;
            setBusinessAt(i, saasStep.business);
            balance = saasStep.balance;
            nextTxSeq = saasStep.nextTxSeq;
            gameplayRng = saasStep.gameplayRng;
          }
        } else if (biz.sectorId === 'auction_house' && biz.auctionState) {
          const auctionStep = stepAuctionHouseAtBoundary(
            {
              business: biz,
              balance,
              totalEarnedLifetime,
              nextTxSeq,
              ecosystemLinks: effectiveState.ecosystemLinks,
            },
            nextBoundary,
          );
          if (auctionStep.changed) {
            advancedAnything = true;
            businessesCacheDirty = true;
            setBusinessAt(i, auctionStep.business);
            balance = auctionStep.balance;
            totalEarnedLifetime = auctionStep.totalEarnedLifetime;
            nextTxSeq = auctionStep.nextTxSeq;
          }
        } else if (biz.sectorId === 'global_airline' && biz.airlineState) {
          const airlineStep = stepAirlineAtBoundary(
            {
              business: biz,
              balance,
              nextTxSeq,
            },
            nextBoundary,
          );
          if (airlineStep.changed) {
            advancedAnything = true;
            businessesCacheDirty = true;
            setBusinessAt(i, airlineStep.business);
            balance = airlineStep.balance;
            nextTxSeq = airlineStep.nextTxSeq;
          }
        } else if (biz.sectorId === 'neobank' && biz.neobankState) {
          const bankStep = stepNeobankAtBoundary(
            {
              business: biz,
              cyclePhase: economy.cyclePhase,
            },
            nextBoundary,
          );
          if (bankStep.changed) {
            advancedAnything = true;
            businessesCacheDirty = true;
            setBusinessAt(i, bankStep.business);
          }
        } else if (
          biz.sectorId === 'fashion_house' &&
          biz.fashionState &&
          biz.fashionState.activeDropId !== null &&
          biz.fashionState.activeDropEndsAtMs <= nextBoundary
        ) {
          advancedAnything = true;
          businessesCacheDirty = true;
          setBusinessAt(i, {
            ...biz,
            fashionState: {
              ...biz.fashionState,
              activeDropId: null,
              activeDropEndsAtMs: 0,
            },
          });
        }
      }
    }

    if (!advancedAnything && !steppedForward && nextBoundary <= curMs) {
      break;
    }
  }

  if (curMs < endMs) {
    applySegmentEarnings(curMs, endMs);
  }
  if (studioPendingStartMs) {
    for (let i = 0; i < businesses.length; i += 1) {
      flushStudioSegment(i, endMs);
    }
  }

  const studioDigestsList: {
    readonly businessId: string;
    readonly settledAtMs: TimestampMs;
    readonly reviewsRevealedCount: number;
    readonly copiesSoldDelta: number;
    readonly fansGainedDelta: number;
    readonly catalogRevenueEarned: string;
    readonly retiredGameTitles: readonly string[];
  }[] = [];

  if (studioDigests.size > 0) {
    for (const biz of businesses) {
      if (biz.sectorId !== 'game_studio' || !biz.gameStudioState) continue;
      const digest = studioDigests.get(biz.id);
      if (
        !digest ||
        (digest.reviews === 0 &&
          digest.copies === 0 &&
          digest.fans === 0 &&
          digest.revDec.isZero() &&
          digest.retired.length === 0)
      ) {
        continue;
      }
      studioDigestsList.push({
        businessId: biz.id,
        settledAtMs: nowMs,
        reviewsRevealedCount: digest.reviews,
        copiesSoldDelta: digest.copies,
        fansGainedDelta: digest.fans,
        catalogRevenueEarned: toMoneyString(digest.revDec),
        retiredGameTitles: digest.retired,
      });
    }
  }

  const isOfflineSummaryWindow = cappedElapsedMs >= ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000;
  const finalizedMarket = marketBuffers
    ? finalizeMarketWorkingBuffers(marketBuffers)
    : effectiveState.market;
  const skippedMs = wasCapped ? nowMs - endMs : 0;

  const earned = toMoneyString(totalEarnedPeriod);
  const shouldLogOfflineTx =
    (options?.logOfflineTransaction ?? true) &&
    isOfflineSummaryWindow &&
    gtMoney(earned, ZERO_MONEY);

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
  const nextFinancialStats = hadDividendActivity
    ? {
        totalDividendsEarned: addMoney(
          effectiveState.financialStats?.totalDividendsEarned ?? ZERO_MONEY,
          toMoneyString(totalDividendsPeriod),
        ),
        totalFeesPaid: effectiveState.financialStats?.totalFeesPaid ?? ZERO_MONEY,
        totalRealizedProfit: effectiveState.financialStats?.totalRealizedProfit ?? ZERO_MONEY,
        dividendAccruedFraction: dividendCarryDec.toString(),
      }
    : effectiveState.financialStats;
  let nextState: GameState = {
    ...effectiveState,
    profile: {
      ...effectiveState.profile,
      balance,
      totalEarnedLifetime,
      accruedFraction: carryDec.toString(),
      nextTxSeq,
    },
    ...(nextFinancialStats ? { financialStats: nextFinancialStats } : {}),
    businesses,
    market: finalizedMarket,
    economy,
    newsFeed,
    pendingCrisis,
    lastEventSpawnAtMs,
    lastCrisisAtMs,
    rng: gameplayRng,
    rngStreams: {
      ...streams,
      market: marketRng,
      economy: economyRng,
      gameplay: gameplayRng,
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

  nextState = syncEmpireProgression(nextState, nowMs);

  return {
    state: nextState,
    transaction,
    summary: {
      elapsedMs: rawElapsedMs,
      cappedElapsedMs,
      wasCapped,
      earned,
      settledAtMs: nowMs,
      ...(isOfflineSummaryWindow && studioDigestsList.length > 0
        ? { studioDigests: studioDigestsList }
        : {}),
    },
  };
}

export function applyStudioOfflineDigests(
  state: GameState,
  summary: OfflineSettlementSummary,
): GameState {
  const digests = summary.studioDigests;
  if (!digests || digests.length === 0) {
    return state;
  }
  const byId = new Map(digests.map((d) => [d.businessId, d]));
  let anyChanged = false;
  const nextBusinesses = state.businesses.map((biz) => {
    const digest = byId.get(biz.id);
    if (!digest || !biz.gameStudioState) return biz;
    anyChanged = true;
    const { businessId: _bizId, ...entry } = digest;
    return {
      ...biz,
      gameStudioState: {
        ...biz.gameStudioState,
        lastOfflineDigest: entry,
      },
    };
  });
  return anyChanged ? { ...state, businesses: nextBusinesses } : state;
}
