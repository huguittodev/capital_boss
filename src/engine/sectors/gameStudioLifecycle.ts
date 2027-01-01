import {
  GAME_STUDIO_CONFIG,
  GAME_STUDIO_G4_CONFIG,
  type GameScopeSpec,
} from '@/config/businesses';

import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import type {
  GameHistorySummaryRecord,
  GameLifecyclePhase,
  GameScopeId,
  GameStudioModelVersion,
  GameStudioState,
  PublishedGame,
  TimestampMs,
} from '../types';
import type { SectorEngineAdapter } from './types';

const MS_PER_HOUR = 3_600_000;
const DOLLAR_MS_PER_CENT = toDecimal(36_000);
const HALF_STEP_DECAY = toDecimal('0.7071067811865475');
const MATURITY_FACTORS = [toDecimal('0.72'), toDecimal('0.50'), toDecimal('0.32')] as const;
const RETIRE_THRESHOLD_DEC = toDecimal(GAME_STUDIO_CONFIG.CATALOG_RETIREMENT_THRESHOLD_HOURLY);
const LEGACY_PATCH_MULT_DEC = toDecimal(GAME_STUDIO_CONFIG.PATCH_ROYALTY_MULT);
const LEGACY_BOOST_MULT_DEC = toDecimal(GAME_STUDIO_CONFIG.BOOST_ROYALTY_MULT);
const G4_BOOST_FIRST_MULT_DEC = toDecimal(GAME_STUDIO_G4_CONFIG.MARKETING_FIRST_MULT);
const G4_BOOST_SECOND_MULT_DEC = toDecimal(GAME_STUDIO_G4_CONFIG.MARKETING_SECOND_MULT);
const G4_DLC_PEAK_RATIO_DEC = toDecimal(GAME_STUDIO_G4_CONFIG.DLC_PEAK_ROYALTY_RATIO);
const LEGACY_DLC_PEAK_RATIO_DEC = toDecimal(GAME_STUDIO_CONFIG.DLC_PEAK_ROYALTY_RATIO);
const HALF_STEP_FACTORS = Array.from({ length: 180 }, (_, idx) =>
  MATURITY_FACTORS[2]!.times(HALF_STEP_DECAY.pow(idx + 1)),
);

export interface GameStudioMetrics {
  readonly hourlyRoyalties: MoneyString;
  readonly hourlySalaries: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextEngineCost: MoneyString | null;
  readonly maxActiveTitles: number;
  readonly activeTitlesCount: number;
}

export interface EvaluatedGameRoyalty {
  readonly hourlyRoyalty: InstanceType<typeof MoneyDecimal>;
  readonly phase: GameLifecyclePhase;
  readonly nextTransitionAtMs: TimestampMs | null;
  readonly isRetired: boolean;
}

export function getLegacyGameScopeSpec(scope: GameScopeId): GameScopeSpec {
  return GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === scope) ?? GAME_STUDIO_CONFIG.SCOPES[0]!;
}

export function getG4GameScopeSpec(scope: GameScopeId): GameScopeSpec {
  return (
    GAME_STUDIO_G4_CONFIG.SCOPES.find((s) => s.id === scope) ?? GAME_STUDIO_G4_CONFIG.SCOPES[0]!
  );
}

export function getGameScopeSpec(
  scope: GameScopeId,
  modelVersion: GameStudioModelVersion = 'g4',
): GameScopeSpec {
  return modelVersion === 'legacy' ? getLegacyGameScopeSpec(scope) : getG4GameScopeSpec(scope);
}

export function isG4PublishedGame(game: Pick<PublishedGame, 'modelVersion'>): boolean {
  return game.modelVersion === 'g4';
}

export function getMaxActiveGameTitles(studio: Pick<GameStudioState, 'engineLevel'>): number {
  return GAME_STUDIO_CONFIG.BASE_ACTIVE_GAMES_LIMIT + studio.engineLevel;
}

/**
 * Authoritative realized lifetime gross revenue for a single published game:
 * launchPayout + dlcLaunchPayout + totalRevenueEarned (realized ongoing royalties).
 * Never counts projected future revenue and never double-counts launch payout.
 */
export function getGameLifetimeRevenue(
  game: Pick<PublishedGame, 'totalRevenueEarned' | 'launchPayout' | 'dlcLaunchPayout'>,
): MoneyString {
  let total = addMoney(ZERO_MONEY, game.totalRevenueEarned || ZERO_MONEY);
  if (game.launchPayout) {
    total = addMoney(total, game.launchPayout);
  }
  if (game.dlcLaunchPayout) {
    total = addMoney(total, game.dlcLaunchPayout);
  }
  return total;
}

export function toGameHistorySummary(game: PublishedGame): GameHistorySummaryRecord {
  const lifetime = getGameLifetimeRevenue(game);
  return {
    id: game.id,
    title: game.title,
    genre: game.genre,
    ...(game.themeId && game.themeId !== 'classic' ? { themeId: game.themeId } : {}),
    scope: game.scope,
    releasedAtMs: game.releasedAtMs,
    score: game.originalScore ?? game.score,
    copiesSold: game.copiesSold,
    totalRevenueEarned: lifetime,
    franchiseName: game.franchiseName,
    ...(game.launchPayout ? { launchPayout: game.launchPayout } : {}),
    ...(game.dlcLaunchPayout ? { dlcLaunchPayout: game.dlcLaunchPayout } : {}),
    ...(game.commercialTier ? { commercialTier: game.commercialTier } : {}),
    ...(game.modelVersion ? { modelVersion: game.modelVersion } : {}),
  };
}

interface StreamEvalResult {
  readonly rate: InstanceType<typeof MoneyDecimal>;
  readonly phase: GameLifecyclePhase;
  readonly nextBoundaryMs: TimestampMs | null;
}

function pickEarlierMs(a: TimestampMs | null, b: TimestampMs | null): TimestampMs | null {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

function evalCurveStreamAt(
  peakRoyaltyDec: InstanceType<typeof MoneyDecimal>,
  startMs: TimestampMs,
  peakMs: number,
  maturityMs: number,
  halfLifeMs: number,
  atMs: TimestampMs,
): StreamEvalResult {
  if (atMs < startMs) {
    return {
      rate: toDecimal(0),
      phase: 'peak',
      nextBoundaryMs: startMs,
    };
  }

  const elapsed = atMs - startMs;
  if (elapsed < peakMs) {
    return {
      rate: peakRoyaltyDec,
      phase: 'peak',
      nextBoundaryMs: startMs + peakMs,
    };
  }

  const maturityEnd = peakMs + maturityMs;
  if (elapsed < maturityEnd) {
    const matElapsed = elapsed - peakMs;
    const stepMs = Math.max(1000, Math.floor(maturityMs / 3));
    const stepIdx = Math.min(2, Math.floor(matElapsed / stepMs));
    const nextOffset =
      stepIdx < 2 ? peakMs + (stepIdx + 1) * stepMs : peakMs + maturityMs;
    return {
      rate: peakRoyaltyDec.times(MATURITY_FACTORS[stepIdx]!),
      phase: 'maturity',
      nextBoundaryMs: startMs + nextOffset,
    };
  }

  const catalogElapsed = elapsed - maturityEnd;
  const halfStepMs = Math.max(1000, Math.floor(halfLifeMs / 2));
  const steps = Math.floor(catalogElapsed / halfStepMs);
  if (steps >= 180) {
    return {
      rate: toDecimal(0),
      phase: 'catalog',
      nextBoundaryMs: null,
    };
  }

  const factor = HALF_STEP_FACTORS[steps]!;
  const nextBoundaryMs = startMs + maturityEnd + (steps + 1) * halfStepMs;
  return {
    rate: peakRoyaltyDec.times(factor),
    phase: 'catalog',
    nextBoundaryMs,
  };
}

/**
 * Pure integer-millisecond transition scanner (zero Decimal allocations) for GS-B05.
 */
function getNextCurveBoundaryMs(
  startMs: TimestampMs,
  peakMs: number,
  maturityMs: number,
  halfLifeMs: number,
  atMs: TimestampMs,
): TimestampMs | null {
  if (atMs < startMs) return startMs;
  const elapsed = atMs - startMs;
  if (elapsed < peakMs) return startMs + peakMs;
  const maturityEnd = peakMs + maturityMs;
  if (elapsed < maturityEnd) {
    const matElapsed = elapsed - peakMs;
    const stepMs = Math.max(1000, Math.floor(maturityMs / 3));
    const stepIdx = Math.min(2, Math.floor(matElapsed / stepMs));
    return startMs + (stepIdx < 2 ? peakMs + (stepIdx + 1) * stepMs : maturityEnd);
  }
  const halfStepMs = Math.max(1000, Math.floor(halfLifeMs / 2));
  const steps = Math.floor((elapsed - maturityEnd) / halfStepMs);
  if (steps >= 180) return null;
  return startMs + maturityEnd + (steps + 1) * halfStepMs;
}

function resolvePatchMultiplier(game: PublishedGame): InstanceType<typeof MoneyDecimal> {
  if (game.patchRoyaltyMultApplied) {
    try {
      const dec = toDecimal(game.patchRoyaltyMultApplied);
      if (dec.isFinite() && dec.gt(0)) return dec;
    } catch {
      // Fallback below
    }
  }
  return LEGACY_PATCH_MULT_DEC;
}

function resolveBoostMultiplier(game: PublishedGame): InstanceType<typeof MoneyDecimal> {
  if (isG4PublishedGame(game)) {
    const used = Math.max(1, game.marketingCampaignsUsed ?? 1);
    return used >= 2 ? G4_BOOST_SECOND_MULT_DEC : G4_BOOST_FIRST_MULT_DEC;
  }
  return LEGACY_BOOST_MULT_DEC;
}

function resolveDlcDemandMultiplier(game: PublishedGame): InstanceType<typeof MoneyDecimal> {
  if (game.dlcDemandMultApplied) {
    try {
      const dec = toDecimal(game.dlcDemandMultApplied);
      if (dec.isFinite() && dec.gt(0)) return dec;
    } catch {
      // Fallback below
    }
  }
  return toDecimal(1);
}

/**
 * Pure piecewise-constant commercial lifecycle evaluator for a published game.
 * Preserves grandfathered legacy curves verbatim when game.modelVersion !== 'g4'.
 */
export function evaluateGameRoyaltyAt(
  game: PublishedGame,
  atMs: TimestampMs,
): EvaluatedGameRoyalty {
  if (game.lifecyclePhase === 'legacy_archived') {
    return {
      hourlyRoyalty: toDecimal(0),
      phase: 'legacy_archived',
      nextTransitionAtMs: null,
      isRetired: true,
    };
  }

  const isG4 = isG4PublishedGame(game);
  const spec = getGameScopeSpec(game.scope, isG4 ? 'g4' : 'legacy');
  const peakMs = spec.peakSeconds * 1000;
  const maturityMs = spec.maturitySeconds * 1000;
  const halfLifeMs = spec.catalogHalfLifeSeconds * 1000;
  const peakDec = toDecimal(game.peakHourlyRoyalty || game.hourlyRoyalty);

  const baseStream = evalCurveStreamAt(
    peakDec,
    game.releasedAtMs,
    peakMs,
    maturityMs,
    halfLifeMs,
    atMs,
  );

  let nextBoundary = baseStream.nextBoundaryMs;
  let totalRate = baseStream.rate;

  if (game.patchedAtMs !== null) {
    if (atMs >= game.patchedAtMs) {
      totalRate = totalRate.times(resolvePatchMultiplier(game));
    } else {
      nextBoundary = pickEarlierMs(nextBoundary, game.patchedAtMs);
    }
  }

  if (game.dlcReleasedAtMs !== null) {
    const dlcScale = isG4
      ? GAME_STUDIO_G4_CONFIG.DLC_DURATION_SCALE
      : GAME_STUDIO_CONFIG.DLC_DURATION_SCALE;
    const dlcPeakRatioDec = isG4 ? G4_DLC_PEAK_RATIO_DEC : LEGACY_DLC_PEAK_RATIO_DEC;
    const dlcPeak = peakDec.times(dlcPeakRatioDec).times(resolveDlcDemandMultiplier(game));
    const dlcStream = evalCurveStreamAt(
      dlcPeak,
      game.dlcReleasedAtMs,
      Math.max(1000, Math.round(peakMs * dlcScale)),
      Math.max(1000, Math.round(maturityMs * dlcScale)),
      Math.max(1000, Math.round(halfLifeMs * dlcScale)),
      atMs,
    );
    totalRate = totalRate.plus(dlcStream.rate);
    nextBoundary = pickEarlierMs(nextBoundary, dlcStream.nextBoundaryMs);
  }

  const isBoostActive =
    game.boostStartedAtMs !== null &&
    game.boostEndsAtMs !== null &&
    atMs >= game.boostStartedAtMs &&
    atMs < game.boostEndsAtMs;

  if (game.boostStartedAtMs !== null && game.boostEndsAtMs !== null) {
    if (atMs < game.boostStartedAtMs) {
      nextBoundary = pickEarlierMs(nextBoundary, game.boostStartedAtMs);
    } else if (atMs < game.boostEndsAtMs) {
      totalRate = totalRate.times(resolveBoostMultiplier(game));
      nextBoundary = pickEarlierMs(nextBoundary, game.boostEndsAtMs);
    }
  }

  if (baseStream.phase === 'catalog' && totalRate.lessThan(RETIRE_THRESHOLD_DEC) && !isBoostActive) {
    return {
      hourlyRoyalty: toDecimal(0),
      phase: 'legacy_archived',
      nextTransitionAtMs: null,
      isRetired: true,
    };
  }

  return {
    hourlyRoyalty: totalRate,
    phase: baseStream.phase,
    nextTransitionAtMs: nextBoundary,
    isRetired: false,
  };
}

export function getNextGameStudioBoundaryMs(
  studio: GameStudioState,
  curMs: TimestampMs,
  endMs: TimestampMs,
): TimestampMs | null {
  let earliest: TimestampMs | null = null;
  for (let i = 0; i < studio.publishedGames.length; i += 1) {
    const game = studio.publishedGames[i]!;
    if (game.lifecyclePhase === 'legacy_archived') continue;
    const isG4 = isG4PublishedGame(game);
    const spec = getGameScopeSpec(game.scope, isG4 ? 'g4' : 'legacy');
    const peakMs = spec.peakSeconds * 1000;
    const maturityMs = spec.maturitySeconds * 1000;
    const halfLifeMs = spec.catalogHalfLifeSeconds * 1000;

    const baseNext = getNextCurveBoundaryMs(game.releasedAtMs, peakMs, maturityMs, halfLifeMs, curMs);
    if (baseNext !== null && baseNext > curMs && baseNext <= endMs) {
      earliest = pickEarlierMs(earliest, baseNext);
    }
    if (game.patchedAtMs !== null && game.patchedAtMs > curMs && game.patchedAtMs <= endMs) {
      earliest = pickEarlierMs(earliest, game.patchedAtMs);
    }
    if (game.dlcReleasedAtMs !== null) {
      const ds = isG4 ? GAME_STUDIO_G4_CONFIG.DLC_DURATION_SCALE : GAME_STUDIO_CONFIG.DLC_DURATION_SCALE;
      const dlcNext = getNextCurveBoundaryMs(
        game.dlcReleasedAtMs,
        Math.max(1000, Math.round(peakMs * ds)),
        Math.max(1000, Math.round(maturityMs * ds)),
        Math.max(1000, Math.round(halfLifeMs * ds)),
        curMs,
      );
      if (dlcNext !== null && dlcNext > curMs && dlcNext <= endMs) {
        earliest = pickEarlierMs(earliest, dlcNext);
      }
    }
    if (game.boostStartedAtMs !== null && game.boostEndsAtMs !== null) {
      if (game.boostStartedAtMs > curMs && game.boostStartedAtMs <= endMs) {
        earliest = pickEarlierMs(earliest, game.boostStartedAtMs);
      } else if (game.boostEndsAtMs > curMs && game.boostEndsAtMs <= endMs) {
        earliest = pickEarlierMs(earliest, game.boostEndsAtMs);
      }
    }
    for (let r = 0; r < game.reviews.length; r += 1) {
      const revMs = game.reviews[r]!.revealsAtMs;
      if (revMs > curMs && revMs <= endMs) {
        earliest = pickEarlierMs(earliest, revMs);
      }
    }
  }
  return earliest;
}

export interface GameStudioSegmentDelta {
  readonly studio: GameStudioState;
  readonly catalogRevenueDec: InstanceType<typeof MoneyDecimal>;
  readonly copiesSoldDelta: number;
  readonly fansGainedDelta: number;
}

export function advanceGameStudioSegment(
  studio: GameStudioState,
  segStart: TimestampMs,
  segEnd: TimestampMs,
  ecosystemFanMult: number = 1,
): GameStudioSegmentDelta {
  if (segEnd <= segStart || studio.publishedGames.length === 0) {
    return {
      studio,
      catalogRevenueDec: toDecimal(0),
      copiesSoldDelta: 0,
      fansGainedDelta: 0,
    };
  }

  const elapsedMs = segEnd - segStart;
  let totalSegRevDec = toDecimal(0);
  let totalSegWholeCentsStr = ZERO_MONEY;
  let totalCopiesDelta = 0;
  let totalFansDelta = 0;
  let anyChanged = false;
  const franchiseRevDeltas = new Map<string, MoneyString>();
  const franchiseCopiesDeltas = new Map<string, number>();
  const prevTopGrossDec = studio.lifetimeStats
    ? toDecimal(studio.lifetimeStats.topGrossRevenue)
    : null;
  let bestTopGrossDec = prevTopGrossDec;
  let bestTopGrossTitle = studio.lifetimeStats?.topGrossTitle ?? null;

  const nextPublished = studio.publishedGames.map((game) => {
    if (game.lifecyclePhase === 'legacy_archived') {
      return game;
    }
    const evaluated = evaluateGameRoyaltyAt(game, segStart);
    const rate = evaluated.hourlyRoyalty.toDecimalPlaces(12, MoneyDecimal.ROUND_HALF_EVEN);
    if (rate.isZero()) {
      return game;
    }
    anyChanged = true;
    const segDollarMs = rate.times(elapsedMs);
    totalSegRevDec = totalSegRevDec.plus(segDollarMs.dividedBy(MS_PER_HOUR));

    const prevCarryDollarMs = toDecimal(game.revenueCarry || '0');
    const combinedDollarMs = segDollarMs.plus(prevCarryDollarMs);
    const wholeCentsCount = combinedDollarMs.dividedBy(DOLLAR_MS_PER_CENT).floor();
    const nextCarry = combinedDollarMs
      .minus(wholeCentsCount.times(DOLLAR_MS_PER_CENT))
      .toString();
    const wholeCentsDec = wholeCentsCount.dividedBy(100);

    if (wholeCentsDec.isZero()) {
      return {
        ...game,
        revenueCarry: nextCarry,
      };
    }

    const wholeCentsStr = toMoneyString(wholeCentsDec);
    totalSegWholeCentsStr = addMoney(totalSegWholeCentsStr, wholeCentsStr);
    const prevRevenueDec = toDecimal(game.totalRevenueEarned);
    const nextRevenueStr = addMoney(game.totalRevenueEarned, wholeCentsStr);
    const nextRevenueDec = toDecimal(nextRevenueStr);
    const unitPriceDec = toDecimal(
      getGameScopeSpec(game.scope, isG4PublishedGame(game) ? 'g4' : 'legacy').unitSalePrice,
    );
    const prevCopiesFromRev = prevRevenueDec.dividedBy(unitPriceDec).floor().toNumber();
    const nextCopiesFromRev = nextRevenueDec.dividedBy(unitPriceDec).floor().toNumber();
    const copiesDelta = Math.max(0, nextCopiesFromRev - prevCopiesFromRev);
    totalCopiesDelta += copiesDelta;

    const fanRate = game.score >= 8.0 ? 0.15 : game.score >= 6.5 ? 0.1 : 0.05;
    const rawFansDelta = Math.max(
      0,
      Math.floor(nextCopiesFromRev * fanRate) - Math.floor(prevCopiesFromRev * fanRate),
    );
    const fansDelta =
      ecosystemFanMult > 1 ? Math.round(rawFansDelta * ecosystemFanMult) : rawFansDelta;
    totalFansDelta += fansDelta;

    if (game.franchiseId) {
      franchiseRevDeltas.set(
        game.franchiseId,
        addMoney(franchiseRevDeltas.get(game.franchiseId) ?? ZERO_MONEY, wholeCentsStr),
      );
      franchiseCopiesDeltas.set(
        game.franchiseId,
        (franchiseCopiesDeltas.get(game.franchiseId) ?? 0) + copiesDelta,
      );
    }

    const nextGame: PublishedGame = {
      ...game,
      copiesSold: game.copiesSold + copiesDelta,
      totalRevenueEarned: nextRevenueStr,
      revenueCarry: nextCarry,
    };
    if (bestTopGrossDec !== null) {
      const gLifetimeDec = toDecimal(getGameLifetimeRevenue(nextGame));
      if (gLifetimeDec.gt(bestTopGrossDec)) {
        bestTopGrossDec = gLifetimeDec;
        bestTopGrossTitle = nextGame.title;
      }
    }
    return nextGame;
  });

  if (!anyChanged) {
    return {
      studio,
      catalogRevenueDec: toDecimal(0),
      copiesSoldDelta: 0,
      fansGainedDelta: 0,
    };
  }

  const hasWholeCents = toDecimal(totalSegWholeCentsStr).gt(0);
  if (!hasWholeCents && studio.compactHistory.length === 0 && franchiseRevDeltas.size === 0) {
    return {
      studio: { ...studio, publishedGames: nextPublished },
      catalogRevenueDec: totalSegRevDec,
      copiesSoldDelta: 0,
      fansGainedDelta: 0,
    };
  }

  let nextCompactHistory = studio.compactHistory;
  if (nextCompactHistory.length > 0 && hasWholeCents) {
    const byId = new Map(nextPublished.map((g) => [g.id, g]));
    nextCompactHistory = nextCompactHistory.map((item) => {
      const updated = byId.get(item.id);
      if (!updated) return item;
      const nextLifetime = getGameLifetimeRevenue(updated);
      if (nextLifetime === item.totalRevenueEarned && updated.copiesSold === item.copiesSold) {
        return item;
      }
      return {
        ...item,
        copiesSold: updated.copiesSold,
        totalRevenueEarned: nextLifetime,
      };
    });
  }

  const nextFranchises =
    franchiseRevDeltas.size === 0
      ? studio.franchises
      : studio.franchises.map((fr) => {
          const revDelta = franchiseRevDeltas.get(fr.id);
          const copiesDelta = franchiseCopiesDeltas.get(fr.id) ?? 0;
          if (!revDelta && copiesDelta === 0) return fr;
          return {
            ...fr,
            totalCopiesSold: fr.totalCopiesSold + copiesDelta,
            totalRevenueEarned: revDelta
              ? addMoney(fr.totalRevenueEarned, revDelta)
              : fr.totalRevenueEarned,
          };
        });

  let nextLifetimeStats = studio.lifetimeStats;
  if (nextLifetimeStats && hasWholeCents && bestTopGrossDec !== null) {
    const updatedGross = addMoney(nextLifetimeStats.lifetimeRevenueGross, totalSegWholeCentsStr);
    nextLifetimeStats = {
      ...nextLifetimeStats,
      lifetimeRevenueGross: updatedGross,
      topGrossTitle: bestTopGrossTitle,
      topGrossRevenue: toMoneyString(bestTopGrossDec),
    };
  }

  return {
    studio: {
      ...studio,
      publishedGames: nextPublished,
      compactHistory: nextCompactHistory,
      franchises: nextFranchises,
      fanbase: studio.fanbase + totalFansDelta,
      ...(nextLifetimeStats ? { lifetimeStats: nextLifetimeStats } : {}),
    },
    catalogRevenueDec: totalSegRevDec,
    copiesSoldDelta: totalCopiesDelta,
    fansGainedDelta: totalFansDelta,
  };
}

export interface GameStudioBoundaryStepResult {
  readonly studio: GameStudioState;
  readonly changed: boolean;
  readonly reviewsRevealedCount: number;
  readonly retiredGameTitles: readonly string[];
}

export function stepGameStudioAtBoundary(
  studio: GameStudioState,
  atMs: TimestampMs,
): GameStudioBoundaryStepResult {
  let changed = false;
  let reviewsRevealedCount = 0;
  const stillActive: PublishedGame[] = [];
  const newlyArchived: PublishedGame[] = [];
  const retiredGameTitles: string[] = [];

  for (const game of studio.publishedGames) {
    for (const review of game.reviews) {
      if (review.revealsAtMs === atMs) {
        reviewsRevealedCount += 1;
        changed = true;
      }
    }

    const evaluated = evaluateGameRoyaltyAt(game, atMs);
    const nextRateStr = toMoneyString(evaluated.hourlyRoyalty);

    if (evaluated.isRetired) {
      changed = true;
      retiredGameTitles.push(game.title);
      const retiredGame: PublishedGame = {
        ...game,
        hourlyRoyalty: ZERO_MONEY,
        lifecyclePhase: 'legacy_archived',
        archivedAtMs: atMs,
        salesCurveHistory: [...game.salesCurveHistory, ZERO_MONEY].slice(
          -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
        ),
      };
      newlyArchived.push(retiredGame);
      continue;
    }

    if (nextRateStr !== game.hourlyRoyalty || evaluated.phase !== game.lifecyclePhase) {
      changed = true;
      stillActive.push({
        ...game,
        hourlyRoyalty: nextRateStr,
        lifecyclePhase: evaluated.phase,
        salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
          -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
        ),
      });
    } else {
      stillActive.push(game);
    }
  }

  if (!changed) {
    return {
      studio,
      changed: false,
      reviewsRevealedCount: 0,
      retiredGameTitles: [],
    };
  }

  const nextArchived =
    newlyArchived.length > 0
      ? [...newlyArchived, ...studio.archivedGames].slice(
          0,
          GAME_STUDIO_CONFIG.MAX_ARCHIVED_GAMES_DETAILED,
        )
      : studio.archivedGames;

  return {
    studio: {
      ...studio,
      publishedGames: stillActive,
      archivedGames: nextArchived,
    },
    changed: true,
    reviewsRevealedCount,
    retiredGameTitles,
  };
}

export function getGameStudioMetrics(
  studio: GameStudioState,
  atMs?: TimestampMs,
): GameStudioMetrics {
  let royaltyDec = toDecimal(0);
  for (const game of studio.publishedGames) {
    if (game.lifecyclePhase === 'legacy_archived') continue;
    if (typeof atMs === 'number' && Number.isFinite(atMs)) {
      royaltyDec = royaltyDec.plus(evaluateGameRoyaltyAt(game, atMs).hourlyRoyalty);
    } else {
      royaltyDec = royaltyDec.plus(toDecimal(game.hourlyRoyalty));
    }
  }

  const salaryDec = toDecimal(GAME_STUDIO_CONFIG.STAFF.developer.hourlySalary)
    .times(studio.developers)
    .plus(toDecimal(GAME_STUDIO_CONFIG.STAFF.artist.hourlySalary).times(studio.artists));

  const nextEngineCost =
    studio.engineLevel >= GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL
      ? null
      : toMoneyString(
          toDecimal(GAME_STUDIO_CONFIG.ENGINE_UPGRADE_BASE_COST).times(
            toDecimal(GAME_STUDIO_CONFIG.ENGINE_UPGRADE_RATE).pow(studio.engineLevel - 1),
          ),
        );

  return {
    hourlyRoyalties: toMoneyString(royaltyDec),
    hourlySalaries: toMoneyString(salaryDec),
    hourlyNetProfit: toMoneyString(royaltyDec.minus(salaryDec)),
    nextEngineCost,
    maxActiveTitles: getMaxActiveGameTitles(studio),
    activeTitlesCount: studio.publishedGames.filter((g) => g.lifecyclePhase !== 'legacy_archived')
      .length,
  };
}

export function getGamePostLaunchCosts(game: PublishedGame): {
  readonly patchCost: MoneyString;
  readonly boostCost: MoneyString;
  readonly dlcCost: MoneyString;
} {
  const isG4 = isG4PublishedGame(game);
  const scopeCost = toDecimal(getGameScopeSpec(game.scope, isG4 ? 'g4' : 'legacy').budgetCost);
  if (isG4) {
    return {
      patchCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_G4_CONFIG.PATCH_COST_RATIO))),
      boostCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_G4_CONFIG.MARKETING_COST_RATIO))),
      dlcCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_G4_CONFIG.DLC_COST_RATIO))),
    };
  }
  return {
    patchCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_CONFIG.PATCH_COST_RATIO))),
    boostCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_CONFIG.BOOST_COST_RATIO))),
    dlcCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_CONFIG.DLC_COST_RATIO))),
  };
}

export const gameStudioSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = GAME_STUDIO_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'game_studio',
        level: 1,
        employees: 2,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: addMoney(
          GAME_STUDIO_CONFIG.STAFF.developer.hourlySalary,
          GAME_STUDIO_CONFIG.STAFF.artist.hourlySalary,
        ),
        reputation: 40,
        marketShare: 0.01,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        gameStudioState: {
          developers: 1,
          artists: 1,
          engineLevel: 1,
          activeProject: null,
          publishedGames: [],
          archivedGames: [],
          compactHistory: [],
          franchises: [],
          lastOfflineDigest: null,
          fanbase: 500,
          genreMastery: {},
          recentReleases: [],
          totalProjectsStarted: 0,
          lifetimeStats: {
            totalGamesPublished: 0,
            lifetimeRevenueGross: ZERO_MONEY,
            bestScore: 0,
            bestGameTitle: null,
            topGrossTitle: null,
            topGrossRevenue: ZERO_MONEY,
          },
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.gameStudioState
      ? getGameStudioMetrics(business.gameStudioState).nextEngineCost
      : null,
  simulateNextUpgrade: (business) => {
    if (!business.gameStudioState) return business;
    const nextEngine = business.gameStudioState.engineLevel + 1;
    return {
      ...business,
      level: nextEngine,
      gameStudioState: {
        ...business.gameStudioState,
        engineLevel: nextEngine,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.gameStudioState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = gameStudioSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business, atMs) => {
    if (!business.gameStudioState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getGameStudioMetrics(business.gameStudioState, atMs);
    return {
      rawRevenue: toDecimal(metrics.hourlyRoyalties),
      rawExpense: toDecimal(metrics.hourlySalaries),
    };
  },
};
