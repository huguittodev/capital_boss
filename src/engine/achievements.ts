import { ACHIEVEMENTS_CATALOG, findAchievementSpec } from '@/config/achievements';

import { resolveUnlockedRankSpec } from './progression';
import {
  getNetWorth,
  getResidenceVaultSummary,
  getStockPortfolioSummary,
} from './selectors';
import type {
  AchievementsCounters,
  AchievementsState,
  GameState,
  TimestampMs,
  UnlockedAchievementRecord,
} from './types';

export const DEFAULT_ACHIEVEMENTS_COUNTERS: AchievementsCounters = {
  crisesResolved: 0,
  auctionsWonAndSold: 0,
  projectsCompletedOrLaunched: 0,
  esportsTournamentsWon: 0,
};

export function createInitialAchievementsState(): AchievementsState {
  return {
    unlocked: [],
    counters: { ...DEFAULT_ACHIEVEMENTS_COUNTERS },
  };
}

export function isAchievementUnlocked(state: GameState, achievementId: string): boolean {
  const unlocked = state.achievements?.unlocked ?? [];
  return unlocked.some((entry) => entry.id === achievementId);
}

export interface AchievementProgressSnapshot {
  readonly current: number;
  readonly target: number;
  readonly unlocked: boolean;
}

function measureAchievementMetric(
  state: GameState,
  achievementId: string,
  cached?: {
    rankOrder: number;
    controlledStocks: number;
    hasAnyInvestment: boolean;
    vaultUsedSlots: number;
    hasEstate: boolean;
  },
): number {
  const netWorth = cached ? undefined : getNetWorth(state);
  const rankOrder =
    cached?.rankOrder ?? resolveUnlockedRankSpec(state.empireProgression, netWorth!).order;
  const stockSummary = cached ? undefined : getStockPortfolioSummary(state);
  const controlledStocks = cached?.controlledStocks ?? stockSummary!.controlledCompaniesCount;
  const hasAnyInvestment =
    cached?.hasAnyInvestment ??
    (state.stockHoldings.some((s) => s.shares > 0) ||
      state.cryptoHoldings.some((c) => Number(c.quantity) > 0) ||
      state.ownedProperties.length > 0);
  const vaultUsedSlots =
    cached?.vaultUsedSlots ??
    getResidenceVaultSummary(state.residence, state.market).usedSlots;
  const hasEstate = cached?.hasEstate ?? Boolean(state.residence.estateId);
  const counters = state.achievements?.counters ?? DEFAULT_ACHIEVEMENTS_COUNTERS;

  switch (achievementId) {
    case 'first_business':
      return Math.min(1, state.businesses.length);
    case 'rank_investor':
      return rankOrder >= 2 ? 1 : 0;
    case 'rank_tycoon':
      return rankOrder >= 3 ? 1 : 0;
    case 'rank_capital_boss':
      return rankOrder >= 4 ? 1 : 0;
    case 'diversified_portfolio':
      return new Set(state.businesses.map((b) => b.sectorId)).size;
    case 'holding_architect':
      return Math.min(1, state.holdings.length);
    case 'ecosystem_builder':
      return state.ecosystemLinks.length;
    case 'auction_master':
      return Math.max(
        counters.auctionsWonAndSold,
        state.businesses.reduce(
          (acc, b) => acc + (b.auctionState?.lotsSold ?? 0),
          0,
        ),
      );
    case 'esports_champion':
      return Math.max(
        counters.esportsTournamentsWon,
        state.businesses.reduce(
          (acc, b) => acc + (b.esportsState?.trophies ?? 0),
          0,
        ),
      );
    case 'first_investor':
      return hasAnyInvestment ? 1 : 0;
    case 'stock_monopolist':
      return Math.min(1, controlledStocks);
    case 'real_estate_mogul':
      return state.ownedProperties.length;
    case 'first_estate':
      return hasEstate ? 1 : 0;
    case 'vault_titan':
      return vaultUsedSlots;
    case 'collector_elite':
      return state.ownedCollectionIds.length;
    case 'crisis_proof':
      return counters.crisesResolved;
    case 'daily_streak_7':
      return state.dailyContracts?.bestStreakDays ?? 0;
    default:
      return 0;
  }
}

export function getAchievementProgress(
  state: GameState,
  achievementId: string,
): AchievementProgressSnapshot {
  const spec = findAchievementSpec(achievementId);
  if (!spec) {
    return { current: 0, target: 1, unlocked: false };
  }
  const unlocked = isAchievementUnlocked(state, achievementId);
  const raw = measureAchievementMetric(state, achievementId);
  const clamped = unlocked ? spec.target : Math.min(spec.target, Math.max(0, raw));
  return {
    current: clamped,
    target: spec.target,
    unlocked,
  };
}

export function incrementAchievementCounter(
  state: GameState,
  counter: keyof AchievementsCounters,
  delta = 1,
): GameState {
  if (!Number.isFinite(delta) || delta <= 0) {
    return state;
  }
  const base = state.achievements ?? createInitialAchievementsState();
  const safeDelta = Math.floor(delta);
  return {
    ...state,
    achievements: {
      ...base,
      counters: {
        ...base.counters,
        [counter]: base.counters[counter] + safeDelta,
      },
    },
  };
}

export function evaluateAchievements(
  state: GameState,
  nowMs: TimestampMs,
): {
  readonly state: GameState;
  readonly newlyUnlockedIds: readonly string[];
} {
  const base = state.achievements ?? createInitialAchievementsState();
  const alreadyIds = new Set(base.unlocked.map((entry) => entry.id));

  const netWorth = getNetWorth(state);
  const rankOrder = resolveUnlockedRankSpec(state.empireProgression, netWorth).order;
  const stockSummary = getStockPortfolioSummary(state);
  const hasAnyInvestment =
    state.stockHoldings.some((s) => s.shares > 0) ||
    state.cryptoHoldings.some((c) => Number(c.quantity) > 0) ||
    state.ownedProperties.length > 0;
  const vaultUsedSlots = getResidenceVaultSummary(state.residence, state.market).usedSlots;
  const hasEstate = Boolean(state.residence.estateId);

  const cached = {
    rankOrder,
    controlledStocks: stockSummary.controlledCompaniesCount,
    hasAnyInvestment,
    vaultUsedSlots,
    hasEstate,
  };

  const newlyUnlocked: UnlockedAchievementRecord[] = [];
  const newlyUnlockedIds: string[] = [];

  for (const spec of ACHIEVEMENTS_CATALOG) {
    if (alreadyIds.has(spec.id)) {
      continue;
    }
    const metricValue = measureAchievementMetric(state, spec.id, cached);
    if (metricValue >= spec.target) {
      newlyUnlocked.push({
        id: spec.id,
        unlockedAtMs: nowMs,
        syncedToPlayGames: false,
      });
      newlyUnlockedIds.push(spec.id);
    }
  }

  if (newlyUnlocked.length === 0) {
    return {
      state: state.achievements ? state : { ...state, achievements: base },
      newlyUnlockedIds,
    };
  }

  return {
    state: {
      ...state,
      achievements: {
        ...base,
        unlocked: [...base.unlocked, ...newlyUnlocked],
      },
    },
    newlyUnlockedIds,
  };
}

export function markAchievementsSyncedToPlayGames(
  state: GameState,
  achievementIds: readonly string[],
): GameState {
  if (!state.achievements || achievementIds.length === 0) {
    return state;
  }
  const targetIds = new Set(achievementIds);
  let changed = false;
  const nextUnlocked = state.achievements.unlocked.map((entry) => {
    if (targetIds.has(entry.id) && !entry.syncedToPlayGames) {
      changed = true;
      return { ...entry, syncedToPlayGames: true };
    }
    return entry;
  });

  if (!changed) {
    return state;
  }

  return {
    ...state,
    achievements: {
      ...state.achievements,
      unlocked: nextUnlocked,
    },
  };
}

export function getPendingPlayGamesAchievementIds(state: GameState): readonly string[] {
  if (!state.achievements) {
    return [];
  }
  return state.achievements.unlocked
    .filter((entry) => !entry.syncedToPlayGames)
    .map((entry) => entry.id);
}
