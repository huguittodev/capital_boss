import {
  GAME_STUDIO_CONFIG,
  type GameScopeSpec,
  type GameStudioStaffRole,
} from '@/config/businesses';

import { getBusinessEcosystemModifiers } from '../corporateGroup';
import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { nextFloat } from '../prng';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  BusinessEntity,
  EngineResult,
  FranchiseRecord,
  GameCriticReview,
  GameFocusId,
  GameGenreId,
  GameHistorySummaryRecord,
  GameLifecyclePhase,
  GameScopeId,
  GameState,
  GameStudioState,
  PublishedGame,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

const MS_PER_HOUR = 3_600_000;
const DOLLAR_MS_PER_CENT = toDecimal(36_000);
const HALF_STEP_DECAY = toDecimal('0.7071067811865475');
const MATURITY_FACTORS = [toDecimal('0.72'), toDecimal('0.50'), toDecimal('0.32')] as const;
const RETIRE_THRESHOLD_DEC = toDecimal(GAME_STUDIO_CONFIG.CATALOG_RETIREMENT_THRESHOLD_HOURLY);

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

export function getGameScopeSpec(scope: GameScopeId): GameScopeSpec {
  return GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === scope) ?? GAME_STUDIO_CONFIG.SCOPES[0]!;
}

export function getMaxActiveGameTitles(studio: Pick<GameStudioState, 'engineLevel'>): number {
  return GAME_STUDIO_CONFIG.BASE_ACTIVE_GAMES_LIMIT + studio.engineLevel;
}

export function toGameHistorySummary(game: PublishedGame): GameHistorySummaryRecord {
  return {
    id: game.id,
    title: game.title,
    genre: game.genre,
    scope: game.scope,
    releasedAtMs: game.releasedAtMs,
    score: game.score,
    copiesSold: game.copiesSold,
    totalRevenueEarned: game.totalRevenueEarned,
    franchiseName: game.franchiseName,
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

  const factor = MATURITY_FACTORS[2]!.times(HALF_STEP_DECAY.pow(steps + 1));
  const nextBoundaryMs = startMs + maturityEnd + (steps + 1) * halfStepMs;
  return {
    rate: peakRoyaltyDec.times(factor),
    phase: 'catalog',
    nextBoundaryMs,
  };
}

/**
 * Pure piecewise-constant commercial lifecycle evaluator for a published game.
 * Combines base curve (peak -> maturity 3 steps -> exponential half-life catalog)
 * with non-retroactive patch, timed boost, and optional DLC expansion streams.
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

  const spec = getGameScopeSpec(game.scope);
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
      totalRate = totalRate.times(toDecimal(GAME_STUDIO_CONFIG.PATCH_ROYALTY_MULT));
    } else {
      nextBoundary = pickEarlierMs(nextBoundary, game.patchedAtMs);
    }
  }

  if (game.dlcReleasedAtMs !== null) {
    const dlcScale = GAME_STUDIO_CONFIG.DLC_DURATION_SCALE;
    const dlcPeak = peakDec.times(toDecimal(GAME_STUDIO_CONFIG.DLC_PEAK_ROYALTY_RATIO));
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
      totalRate = totalRate.times(toDecimal(GAME_STUDIO_CONFIG.BOOST_ROYALTY_MULT));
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
  for (const game of studio.publishedGames) {
    if (game.lifecyclePhase === 'legacy_archived') continue;
    const evalRes = evaluateGameRoyaltyAt(game, curMs);
    if (evalRes.nextTransitionAtMs !== null && evalRes.nextTransitionAtMs > curMs && evalRes.nextTransitionAtMs <= endMs) {
      earliest = pickEarlierMs(earliest, evalRes.nextTransitionAtMs);
    }
    for (const review of game.reviews) {
      if (review.revealsAtMs > curMs && review.revealsAtMs <= endMs) {
        earliest = pickEarlierMs(earliest, review.revealsAtMs);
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
  let totalCopiesDelta = 0;
  let totalFansDelta = 0;
  let anyChanged = false;
  const franchiseRevDeltas = new Map<string, MoneyString>();
  const franchiseCopiesDeltas = new Map<string, number>();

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
    const prevRevenueDec = toDecimal(game.totalRevenueEarned);
    const nextRevenueStr = addMoney(game.totalRevenueEarned, wholeCentsStr);
    const nextRevenueDec = toDecimal(nextRevenueStr);
    const unitPriceDec = toDecimal(getGameScopeSpec(game.scope).unitSalePrice);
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

    return {
      ...game,
      copiesSold: game.copiesSold + copiesDelta,
      totalRevenueEarned: nextRevenueStr,
      revenueCarry: nextCarry,
    };
  });

  if (!anyChanged) {
    return {
      studio,
      catalogRevenueDec: toDecimal(0),
      copiesSoldDelta: 0,
      fansGainedDelta: 0,
    };
  }

  let nextCompactHistory = studio.compactHistory;
  if (nextCompactHistory.length > 0) {
    const byId = new Map(nextPublished.map((g) => [g.id, g]));
    nextCompactHistory = nextCompactHistory.map((item) => {
      const updated = byId.get(item.id);
      return updated
        ? {
            ...item,
            copiesSold: updated.copiesSold,
            totalRevenueEarned: updated.totalRevenueEarned,
          }
        : item;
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
            totalRevenueEarned: revDelta ? addMoney(fr.totalRevenueEarned, revDelta) : fr.totalRevenueEarned,
          };
        });

  return {
    studio: {
      ...studio,
      publishedGames: nextPublished,
      compactHistory: nextCompactHistory,
      franchises: nextFranchises,
      fanbase: studio.fanbase + totalFansDelta,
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

export function hireGameStudioStaff(
  state: GameState,
  businessId: string,
  role: GameStudioStaffRole,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const staffSpec = GAME_STUDIO_CONFIG.STAFF[role];
  if (!gteMoney(state.profile.balance, staffSpec.hireCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    gameStudioState: {
      ...current.gameStudioState,
      developers:
        role === 'developer'
          ? current.gameStudioState.developers + 1
          : current.gameStudioState.developers,
      artists:
        role === 'artist'
          ? current.gameStudioState.artists + 1
          : current.gameStudioState.artists,
    },
  };

  const nextBalance = subMoney(state.profile.balance, staffSpec.hireCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, staffSpec.hireCost),
    nextBalance,
    nowMs,
    `${businessId}-${role}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function fireGameStudioStaff(
  state: GameState,
  businessId: string,
  role: GameStudioStaffRole,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const currentRoleCount =
    role === 'developer' ? current.gameStudioState.developers : current.gameStudioState.artists;
  if (currentRoleCount <= 0) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: Math.max(0, current.employees - 1),
    gameStudioState: {
      ...current.gameStudioState,
      developers:
        role === 'developer'
          ? current.gameStudioState.developers - 1
          : current.gameStudioState.developers,
      artists:
        role === 'artist'
          ? current.gameStudioState.artists - 1
          : current.gameStudioState.artists,
    },
  };

  return {
    ok: true,
    business: updated,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
    },
  };
}

export function startGameProject(
  state: GameState,
  businessId: string,
  title: string,
  genre: GameGenreId,
  scope: GameScopeId,
  focus: GameFocusId,
  nowMs: TimestampMs,
  options?: { readonly franchiseId?: string | null },
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  if (studio.activeProject !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const activeLiveCount = studio.publishedGames.filter(
    (g) => g.lifecyclePhase !== 'legacy_archived',
  ).length;
  if (activeLiveCount >= getMaxActiveGameTitles(studio)) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const scopeSpec = GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === scope);
  if (!scopeSpec) {
    return { ok: false, reason: 'invalid_action', state };
  }

  if (
    studio.developers < scopeSpec.minDevs ||
    studio.artists < scopeSpec.minArtists ||
    studio.engineLevel < scopeSpec.minEngineLevel
  ) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  let matchedFranchise: FranchiseRecord | undefined;
  if (options?.franchiseId) {
    matchedFranchise = studio.franchises.find((f) => f.id === options.franchiseId);
    if (!matchedFranchise) {
      return { ok: false, reason: 'item_not_found', state };
    }
  }

  if (!gteMoney(state.profile.balance, scopeSpec.budgetCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const totalHistoricGames = studio.compactHistory.length || studio.publishedGames.length;
  const installmentNumber = matchedFranchise ? matchedFranchise.installments + 1 : 1;
  const cleanTitle = matchedFranchise
    ? title.trim() || `${matchedFranchise.name} ${installmentNumber}`
    : title.trim() || `Project #${totalHistoricGames + 1}`;

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      activeProject: {
        title: cleanTitle,
        genre: matchedFranchise ? matchedFranchise.genre : genre,
        scope,
        focus,
        franchiseId: matchedFranchise?.id ?? null,
        installmentNumber,
        startedAtMs: nowMs,
        endsAtMs: nowMs + scopeSpec.durationSeconds * 1000,
      },
    },
  };

  const nextBalance = subMoney(state.profile.balance, scopeSpec.budgetCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, scopeSpec.budgetCost),
    nextBalance,
    nowMs,
    `${businessId}-${scope}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

function pickReviewQuoteKey(outletSpec: (typeof GAME_STUDIO_CONFIG.REVIEW_OUTLETS)[number], score: number): string {
  if (score >= 8.2) return outletSpec.highScoreQuoteKey;
  if (score >= 6.5) return outletSpec.midScoreQuoteKey;
  return outletSpec.minScoreQuoteKey;
}

export function releaseGameProject(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly game: PublishedGame;
  readonly payout: MoneyString;
  readonly fansGained: number;
  readonly franchiseCreated: boolean;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const active = studio.activeProject;
  if (!active) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (nowMs < active.endsAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }

  const scopeSpec = getGameScopeSpec(active.scope);
  let rng = getDomainRng(state, 'gameplay');
  const [roll, rngAfterRoll] = nextFloat(rng);
  rng = rngAfterRoll;
  const [gameId, rngAfterId] = generateDeterministicId(rng, 'game', nowMs);
  rng = rngAfterId;

  const existingFranchise = active.franchiseId
    ? studio.franchises.find((f) => f.id === active.franchiseId)
    : undefined;

  const ecoMods = getBusinessEcosystemModifiers(
    current.id,
    current.sectorId,
    state.ecosystemLinks,
  );
  const synergyBonus =
    GAME_STUDIO_CONFIG.GENRE_PREFERRED_FOCUS[active.genre] === active.focus ? 1.3 : 0;
  const engineBonus = (studio.engineLevel - 1) * 0.35;
  const teamBonus = Math.min(1.0, (studio.developers + studio.artists) * 0.08);
  const franchiseScoreBonus = existingFranchise
    ? Math.min(0.6, existingFranchise.reputationLevel * 0.12)
    : 0;
  const rawScore =
    6.2 +
    synergyBonus +
    engineBonus +
    teamBonus +
    franchiseScoreBonus +
    ecoMods.gameScoreBonus +
    (roll - 0.2) * 1.4;
  const score = Math.round(Math.min(9.8, Math.max(4.5, rawScore)) * 10) / 10;

  const isTrendingGenre = active.genre === (state.economy.trendingGameGenre ?? 'rpg');
  const trendRevDec = isTrendingGenre
    ? toDecimal(GAME_STUDIO_CONFIG.TRENDING_GENRE_BONUS_MULT)
    : toDecimal(1);
  const trendFanMult = isTrendingGenre ? GAME_STUDIO_CONFIG.TRENDING_GENRE_FAN_MULT : 1;

  const qualityFactor = Math.pow(score / 7.5, 1.35);
  const franchiseHypeMult = existingFranchise
    ? 1 + existingFranchise.reputationLevel * 0.12
    : 1;
  const fanMult = (1 + Math.min(1.5, studio.fanbase / 100_000)) * franchiseHypeMult;
  const qualityDec = toDecimal(qualityFactor.toFixed(4));
  const fanDec = toDecimal(fanMult.toFixed(4));

  const payout = toMoneyString(
    toDecimal(scopeSpec.baseLaunchPayout).times(qualityDec).times(fanDec).times(trendRevDec),
  );
  const peakHourlyRoyalty = toMoneyString(
    toDecimal(scopeSpec.baseHourlyRoyalty).times(qualityDec).times(trendRevDec),
  );
  const copiesSold = Math.max(
    1000,
    Math.round(
      scopeSpec.fanGain *
        qualityFactor *
        8 *
        fanMult *
        (isTrendingGenre ? 1.2 : 1) *
        ecoMods.gameCopiesMult,
    ),
  );
  const fansGained = Math.max(
    250,
    Math.round(scopeSpec.fanGain * qualityFactor * trendFanMult * ecoMods.gameFanMult),
  );

  const reviews: GameCriticReview[] = [];
  for (let idx = 0; idx < GAME_STUDIO_CONFIG.REVIEW_OUTLETS.length; idx += 1) {
    const outlet = GAME_STUDIO_CONFIG.REVIEW_OUTLETS[idx]!;
    const [rFloat, nextRng] = nextFloat(rng);
    rng = nextRng;
    const jitter = (rFloat - 0.5) * 0.8;
    const rScore = Math.round(Math.min(10, Math.max(3.5, score + jitter)) * 10) / 10;
    const offsetMs = GAME_STUDIO_CONFIG.REVIEW_REVEAL_OFFSETS_MS[idx] ?? (idx + 1) * 15_000;
    reviews.push({
      id: `${gameId}-rev-${idx + 1}`,
      outletKey: outlet.outletKey,
      score: rScore,
      quoteKey: pickReviewQuoteKey(outlet, rScore),
      revealsAtMs: nowMs + offsetMs,
    });
  }

  let nextFranchises = [...studio.franchises];
  let resolvedFranchiseId: string | null = existingFranchise?.id ?? null;
  let resolvedFranchiseName: string | null = existingFranchise?.name ?? null;
  const installmentNumber = existingFranchise ? existingFranchise.installments + 1 : 1;

  if (existingFranchise) {
    const repDelta = score >= GAME_STUDIO_CONFIG.FRANCHISE_MIN_SCORE ? 1 : score < 6.0 ? -1 : 0;
    nextFranchises = nextFranchises.map((f) =>
      f.id === existingFranchise.id
        ? {
            ...f,
            installments: f.installments + 1,
            reputationLevel: Math.min(
              GAME_STUDIO_CONFIG.MAX_FRANCHISE_LEVEL,
              Math.max(1, f.reputationLevel + repDelta),
            ),
            totalCopiesSold: f.totalCopiesSold + copiesSold,
            lastReleasedAtMs: nowMs,
          }
        : f,
    );
  } else if (score >= GAME_STUDIO_CONFIG.FRANCHISE_MIN_SCORE) {
    const [franchiseId, rngAfterFr] = generateDeterministicId(rng, 'franchise', nowMs);
    rng = rngAfterFr;
    resolvedFranchiseId = franchiseId;
    resolvedFranchiseName = active.title;
    nextFranchises = [
      {
        id: franchiseId,
        name: active.title,
        genre: active.genre,
        installments: 1,
        reputationLevel: 1,
        totalCopiesSold: copiesSold,
        totalRevenueEarned: ZERO_MONEY,
        lastReleasedAtMs: nowMs,
      },
      ...nextFranchises,
    ];
  }

  const publishedGame: PublishedGame = {
    id: gameId,
    title: active.title,
    genre: active.genre,
    scope: active.scope,
    focus: active.focus,
    score,
    copiesSold,
    hourlyRoyalty: peakHourlyRoyalty,
    peakHourlyRoyalty,
    lifecyclePhase: 'peak',
    reviews,
    patchedAtMs: null,
    boostStartedAtMs: null,
    boostEndsAtMs: null,
    dlcReleasedAtMs: null,
    franchiseId: resolvedFranchiseId,
    franchiseName: resolvedFranchiseName,
    installmentNumber,
    totalRevenueEarned: ZERO_MONEY,
    launchPayout: payout,
    revenueCarry: '0',
    salesCurveHistory: [peakHourlyRoyalty],
    releasedAtMs: nowMs,
    archivedAtMs: null,
    wasTrendingLaunch: isTrendingGenre,
  };

  // Never discard commercially active titles!
  const nextPublished = [publishedGame, ...studio.publishedGames];
  const nextCompactHistory = [toGameHistorySummary(publishedGame), ...studio.compactHistory];
  const nextValuation = addMoney(
    current.valuation,
    toMoneyString(toDecimal(payout).times('0.25')),
  );

  const updated: BusinessEntity = {
    ...current,
    reputation: Math.min(100, Math.round((current.reputation + score * 10) / 2)),
    valuation: nextValuation,
    gameStudioState: {
      ...studio,
      activeProject: null,
      publishedGames: nextPublished,
      compactHistory: nextCompactHistory,
      franchises: nextFranchises,
      fanbase: studio.fanbase + fansGained,
    },
  };

  const nextBalance = addMoney(state.profile.balance, payout);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, payout);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_release',
    payout,
    nextBalance,
    nowMs,
    publishedGame.id,
  );

  const franchiseCreated = !existingFranchise && resolvedFranchiseId !== null;

  return {
    ok: true,
    game: publishedGame,
    payout,
    fansGained,
    franchiseCreated,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      ...withDomainRng(state, 'gameplay', rng),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function getGamePostLaunchCosts(game: PublishedGame): {
  readonly patchCost: MoneyString;
  readonly boostCost: MoneyString;
  readonly dlcCost: MoneyString;
} {
  const scopeCost = toDecimal(getGameScopeSpec(game.scope).budgetCost);
  return {
    patchCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_CONFIG.PATCH_COST_RATIO))),
    boostCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_CONFIG.BOOST_COST_RATIO))),
    dlcCost: toMoneyString(scopeCost.times(toDecimal(GAME_STUDIO_CONFIG.DLC_COST_RATIO))),
  };
}

export function patchPublishedGame(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.patchedAtMs !== null) {
    return { ok: false, reason: 'already_owned', state };
  }

  const { patchCost } = getGamePostLaunchCosts(game);
  if (!gteMoney(state.profile.balance, patchCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextScore = Math.min(9.9, Math.round((game.score + GAME_STUDIO_CONFIG.PATCH_SCORE_BONUS) * 10) / 10);
  const patchedDraft: PublishedGame = {
    ...game,
    score: nextScore,
    patchedAtMs: nowMs,
  };
  const nextRateStr = toMoneyString(evaluateGameRoyaltyAt(patchedDraft, nowMs).hourlyRoyalty);
  const finalGame: PublishedGame = {
    ...patchedDraft,
    hourlyRoyalty: nextRateStr,
    salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
      -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
    ),
  };

  const nextBalance = subMoney(state.profile.balance, patchCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, patchCost),
    nextBalance,
    nowMs,
    `${gameId}-patch`,
  );

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.map((g) => (g.id === gameId ? finalGame : g)),
      compactHistory: studio.compactHistory.map((h) =>
        h.id === gameId ? { ...h, score: nextScore } : h,
      ),
    },
  };

  return {
    ok: true,
    game: finalGame,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function boostPublishedGame(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.boostEndsAtMs !== null && nowMs < game.boostEndsAtMs) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const { boostCost } = getGamePostLaunchCosts(game);
  if (!gteMoney(state.profile.balance, boostCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const boostedDraft: PublishedGame = {
    ...game,
    boostStartedAtMs: nowMs,
    boostEndsAtMs: nowMs + GAME_STUDIO_CONFIG.BOOST_DURATION_MS,
  };
  const nextRateStr = toMoneyString(evaluateGameRoyaltyAt(boostedDraft, nowMs).hourlyRoyalty);
  const finalGame: PublishedGame = {
    ...boostedDraft,
    hourlyRoyalty: nextRateStr,
    salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
      -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
    ),
  };

  const nextBalance = subMoney(state.profile.balance, boostCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, boostCost),
    nextBalance,
    nowMs,
    `${gameId}-boost`,
  );

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.map((g) => (g.id === gameId ? finalGame : g)),
    },
  };

  return {
    ok: true,
    game: finalGame,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function releaseGameDlc(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.dlcReleasedAtMs !== null) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (game.score < GAME_STUDIO_CONFIG.DLC_MIN_SCORE) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const { dlcCost } = getGamePostLaunchCosts(game);
  if (!gteMoney(state.profile.balance, dlcCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const dlcDraft: PublishedGame = {
    ...game,
    dlcReleasedAtMs: nowMs,
  };
  const nextRateStr = toMoneyString(evaluateGameRoyaltyAt(dlcDraft, nowMs).hourlyRoyalty);
  const finalGame: PublishedGame = {
    ...dlcDraft,
    hourlyRoyalty: nextRateStr,
    salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
      -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
    ),
  };

  const nextBalance = subMoney(state.profile.balance, dlcCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, dlcCost),
    nextBalance,
    nowMs,
    `${gameId}-dlc`,
  );

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.map((g) => (g.id === gameId ? finalGame : g)),
      fanbase: studio.fanbase + Math.round(getGameScopeSpec(game.scope).fanGain * 0.25),
    },
  };

  return {
    ok: true,
    game: finalGame,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function retirePublishedGame(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.lifecyclePhase !== 'catalog') {
    return { ok: false, reason: 'invalid_action', state };
  }

  const archived: PublishedGame = {
    ...game,
    hourlyRoyalty: ZERO_MONEY,
    lifecyclePhase: 'legacy_archived',
    archivedAtMs: nowMs,
  };

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.filter((g) => g.id !== gameId),
      archivedGames: [archived, ...studio.archivedGames].slice(
        0,
        GAME_STUDIO_CONFIG.MAX_ARCHIVED_GAMES_DETAILED,
      ),
    },
  };

  return {
    ok: true,
    game: archived,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
    },
  };
}

export function dismissGameStudioDigest(
  state: GameState,
  businessId: string,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...current.gameStudioState,
      lastOfflineDigest: null,
    },
  };
  return {
    ok: true,
    business: updated,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
    },
  };
}
