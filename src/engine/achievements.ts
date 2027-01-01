import {
  ACHIEVEMENT_CATEGORY_ORDER,
  ACHIEVEMENT_NON_META_COUNT,
  ACHIEVEMENT_RARITY_ORDER,
  ACHIEVEMENTS_CATALOG,
  EXCLUSIVE_LUXURY_COLLECTION_IDS,
  EXCLUSIVE_LUXURY_ESTATE_IDS,
  EXCLUSIVE_LUXURY_VEHICLE_IDS,
  GAME_STUDIO_EXCELLENT_SCORE,
  OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
  findAchievementSpec,
  type AchievementSpec,
} from '@/config/achievements';
import { BUSINESS_CATEGORIES } from '@/config/businesses';
import { COLLECTION_CATEGORIES, COLLECTION_ITEMS } from '@/config/items';

import {
  ZERO_MONEY,
  addMoney,
  gtMoney,
  gteMoney,
  maxMoney,
  toDecimal,
  type MoneyString,
} from './money';
import { resolveUnlockedRankSpec } from './progression';
import { getNeobankMetrics } from './sectors/neobank';
import {
  getBusinessUpgradeCost,
  getForbsLeaderboard,
  getNetWorth,
  getResidenceVaultSummary,
  getStockPortfolioSummary,
} from './selectors';
import type {
  AchievementCategoryId,
  AchievementDomain,
  AchievementRarityId,
  AchievementsCounters,
  AchievementsState,
  GameState,
  TimestampMs,
  UnlockedAchievementRecord,
} from './types';

export const DEFAULT_ACHIEVEMENTS_COUNTERS: AchievementsCounters = {
  crisesResolved: 0,
  positiveCrisesResolved: 0,
  auctionsWonAndSold: 0,
  profitableRestoredAuctions: 0,
  projectsCompletedOrLaunched: 0,
  esportsTournamentsWon: 0,
  excellentGamesReleased: 0,
  propertyProjectsCompleted: 0,
  fashionCollectionsLaunched: 0,
  fullContractDaysCompleted: 0,
  profitableInvestmentSales: 0,
  realizedInvestmentProfit: ZERO_MONEY,
  peakRealizedInvestmentProfit: ZERO_MONEY,
  peakNetWorth: ZERO_MONEY,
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
  readonly currentMoney?: MoneyString;
  readonly targetMoney?: MoneyString;
  readonly ratio: number;
  readonly unlocked: boolean;
  readonly unlockedAtMs?: TimestampMs;
}

export interface EvaluateAchievementsOptions {
  readonly domains?: readonly AchievementDomain[];
  readonly skipNetWorth?: boolean;
}

interface AchievementEvalContext {
  readonly state: GameState;
  readonly counters: AchievementsCounters;
  unlockedNonMetaCount: number;
  netWorth?: MoneyString;
  peakNetWorth?: MoneyString;
  rankOrder?: number;
  controlledStocks?: number;
  hasAnyInvestment?: boolean;
  distinctActiveSectorsCount?: number;
  hasPerfectedBusiness?: boolean;
  vaultUsedSlots?: number;
  hasEstate?: boolean;
  excellentGamesCount?: number;
  esportsTrophiesCount?: number;
  auctionLotsSoldCount?: number;
  profitableRestoredAuctionsCount?: number;
  propertyProjectsCount?: number;
  fashionCollectionsCount?: number;
  forbsPlayerRank?: number;
}

const NET_WORTH_TARGETS: Readonly<Record<string, MoneyString>> = {
  net_worth_1k: '1000.00',
  net_worth_10k: '10000.00',
  net_worth_100k: '100000.00',
  net_worth_1m: '1000000.00',
  net_worth_100m: '100000000.00',
  net_worth_1b: '1000000000.00',
  net_worth_10b: '10000000000.00',
  net_worth_100b: '100000000000.00',
  net_worth_1t: '1000000000000.00',
};

const INVEST_PROFIT_TARGETS: Readonly<Record<string, MoneyString>> = {
  market_wolf_1m: '1000000.00',
  wall_street_master_100m: '100000000.00',
};

function ensureNetWorth(ctx: AchievementEvalContext): MoneyString {
  if (ctx.netWorth === undefined) {
    ctx.netWorth = getNetWorth(ctx.state);
    ctx.peakNetWorth = maxMoney(ctx.counters.peakNetWorth, maxMoney(ZERO_MONEY, ctx.netWorth));
  }
  return ctx.netWorth;
}

function ensurePeakNetWorth(ctx: AchievementEvalContext): MoneyString {
  if (ctx.peakNetWorth === undefined) {
    ensureNetWorth(ctx);
  }
  return ctx.peakNetWorth!;
}

function ensureRankOrder(ctx: AchievementEvalContext): number {
  if (ctx.rankOrder === undefined) {
    const nw = ensureNetWorth(ctx);
    ctx.rankOrder = resolveUnlockedRankSpec(ctx.state.empireProgression, nw).order;
  }
  return ctx.rankOrder;
}

function ensureVaultUsedSlots(ctx: AchievementEvalContext): number {
  if (ctx.vaultUsedSlots === undefined) {
    ctx.vaultUsedSlots = getResidenceVaultSummary(
      ctx.state.residence,
      ctx.state.market,
    ).usedSlots;
  }
  return ctx.vaultUsedSlots;
}

function ensureStockControlCount(ctx: AchievementEvalContext): number {
  if (ctx.controlledStocks === undefined) {
    ctx.controlledStocks = getStockPortfolioSummary(ctx.state).controlledCompaniesCount;
  }
  return ctx.controlledStocks;
}

function countExcellentGamesInState(state: GameState): number {
  const seenIds = new Set<string>();
  let total = 0;
  for (const biz of state.businesses) {
    const studio = biz.gameStudioState;
    if (!studio) continue;
    for (const g of studio.publishedGames) {
      if (g.score >= GAME_STUDIO_EXCELLENT_SCORE && !seenIds.has(g.id)) {
        seenIds.add(g.id);
        total += 1;
      }
    }
    for (const g of studio.archivedGames) {
      if (g.score >= GAME_STUDIO_EXCELLENT_SCORE && !seenIds.has(g.id)) {
        seenIds.add(g.id);
        total += 1;
      }
    }
    for (const g of studio.compactHistory) {
      if (g.score >= GAME_STUDIO_EXCELLENT_SCORE && !seenIds.has(g.id)) {
        seenIds.add(g.id);
        total += 1;
      }
    }
  }
  return total;
}

function computeEliteBankerScore(state: GameState): number {
  let best = 0;
  for (const biz of state.businesses) {
    if (biz.sectorId !== 'neobank' || !biz.neobankState) continue;
    const bank = biz.neobankState;
    const metrics = getNeobankMetrics(bank, state.economy.cyclePhase);
    const productsScore = Math.min(4, bank.unlockedProducts.length);
    const charterScore = bank.charterLevel >= 5 ? 1 : 0;
    const reserveScore = metrics.reserveRatioPct >= 18 ? 1 : 0;
    best = Math.max(best, productsScore + charterScore + reserveScore);
  }
  return best;
}

function countOwnedDistinctCollectionCategoriesCompleted(
  ownedCollectionIds: readonly string[],
): number {
  if (ownedCollectionIds.length === 0) {
    return 0;
  }
  const ownedSet = new Set(ownedCollectionIds);
  let completed = 0;
  for (const cat of COLLECTION_CATEGORIES) {
    const catItems = COLLECTION_ITEMS.filter((item) => item.category === cat.id);
    if (catItems.length > 0 && catItems.every((item) => ownedSet.has(item.id))) {
      completed += 1;
    }
  }
  return completed;
}

function measureMoneyAchievement(
  currentMoney: MoneyString,
  targetMoney: MoneyString,
): { readonly current: number; readonly ratio: number; readonly met: boolean } {
  const safeCurrent = maxMoney(ZERO_MONEY, currentMoney);
  const targetDec = toDecimal(targetMoney);
  const currentDec = toDecimal(safeCurrent);
  const met = gteMoney(safeCurrent, targetMoney);
  const ratio = targetDec.greaterThan(0)
    ? Math.min(1, Math.max(0, currentDec.dividedBy(targetDec).toNumber()))
    : 1;
  const clampedInt = currentDec.floor().greaterThan(Number.MAX_SAFE_INTEGER)
    ? Number.MAX_SAFE_INTEGER
    : currentDec.floor().toNumber();
  return {
    current: clampedInt,
    ratio: Number.isFinite(ratio) ? ratio : 0,
    met,
  };
}

function measureAchievementSpec(
  ctx: AchievementEvalContext,
  spec: AchievementSpec,
): {
  readonly current: number;
  readonly currentMoney?: MoneyString;
  readonly ratio: number;
  readonly met: boolean;
} {
  const { state, counters } = ctx;
  const netWorthTarget = NET_WORTH_TARGETS[spec.id];
  if (netWorthTarget) {
    const peak = ensurePeakNetWorth(ctx);
    const measured = measureMoneyAchievement(peak, netWorthTarget);
    return {
      current: Math.min(spec.target, measured.current),
      currentMoney: peak,
      ratio: measured.ratio,
      met: measured.met,
    };
  }

  const profitTarget = INVEST_PROFIT_TARGETS[spec.id];
  if (profitTarget) {
    const peakProfit = counters.peakRealizedInvestmentProfit;
    const measured = measureMoneyAchievement(peakProfit, profitTarget);
    return {
      current: Math.min(spec.target, measured.current),
      currentMoney: peakProfit,
      ratio: measured.ratio,
      met: measured.met,
    };
  }

  let raw = 0;
  switch (spec.id) {
    // Empire Ranks
    case 'rank_investor':
      raw = ensureRankOrder(ctx) >= 2 ? 1 : 0;
      break;
    case 'rank_tycoon':
      raw = ensureRankOrder(ctx) >= 3 ? 1 : 0;
      break;
    case 'rank_capital_boss':
      raw = ensureRankOrder(ctx) >= 4 ? 1 : 0;
      break;

    // Businesses
    case 'first_business':
      raw = Math.min(1, state.businesses.length);
      break;
    case 'business_portfolio_5':
    case 'corporate_emperor_15':
      raw = state.businesses.length;
      break;
    case 'diversified_portfolio':
      raw = new Set(state.businesses.map((b) => b.sectorId)).size;
      break;
    case 'diversified_empire_all': {
      const ownedSet = new Set(state.businesses.map((b) => b.sectorId));
      raw = BUSINESS_CATEGORIES.filter((cat) => ownedSet.has(cat.sectorId)).length;
      break;
    }
    case 'business_perfection':
      raw = state.businesses.some((b) => !b.pendingUpgrade && getBusinessUpgradeCost(b) === null)
        ? 1
        : 0;
      break;
    case 'holding_architect': {
      const hasNonDestructive = state.holdings.length > 0;
      const hasMergedHoldingBusiness = state.businesses.some(
        (b) =>
          Boolean(b.mergerId) ||
          b.sectorId === 'entertainment_holding' ||
          b.sectorId === 'tech_holding' ||
          b.sectorId === 'mobility_holding',
      );
      const hasMergedHoldingHistory = (state.ownedSectorHistory ?? []).some(
        (s) =>
          s === 'entertainment_holding' ||
          s === 'tech_holding' ||
          s === 'mobility_holding',
      );
      raw = hasNonDestructive || hasMergedHoldingBusiness || hasMergedHoldingHistory ? 1 : 0;
      break;
    }
    case 'ecosystem_builder':
    case 'everything_connected': {
      const validBusinessIds = new Set(state.businesses.map((b) => b.id));
      raw = state.ecosystemLinks.filter(
        (l) => validBusinessIds.has(l.sourceBusinessId) && validBusinessIds.has(l.targetBusinessId),
      ).length;
      break;
    }

    // Markets & Investing
    case 'first_investor':
      raw =
        state.stockHoldings.some((s) => s.shares > 0) ||
        state.cryptoHoldings.some((c) => toDecimal(c.quantity).greaterThan(0)) ||
        state.ownedProperties.length > 0
          ? 1
          : 0;
      break;
    case 'shareholder_5':
      raw = state.stockHoldings.filter((s) => s.shares > 0).length;
      break;
    case 'stock_monopolist':
      raw = Math.min(1, ensureStockControlCount(ctx));
      break;
    case 'intelligent_investor':
      raw = counters.profitableInvestmentSales;
      break;
    case 'digital_revolution':
      raw = state.cryptoHoldings.some((c) => toDecimal(c.quantity).greaterThan(0)) ? 1 : 0;
      break;
    case 'real_estate_mogul':
    case 'real_estate_king_10':
      raw = state.ownedProperties.length;
      break;
    case 'diversified_investor': {
      const hasStock = state.stockHoldings.some((s) => s.shares > 0) ? 1 : 0;
      const hasCrypto = state.cryptoHoldings.some((c) => toDecimal(c.quantity).greaterThan(0))
        ? 1
        : 0;
      const hasProp = state.ownedProperties.length > 0 ? 1 : 0;
      raw = hasStock + hasCrypto + hasProp;
      break;
    }

    // Sector Mastery
    case 'coffee_empire':
      raw = state.businesses.reduce(
        (best, b) =>
          b.sectorId === 'coffee_chain'
            ? Math.max(best, b.coffeeState?.franchiseLevel ?? 0)
            : best,
        0,
      );
      break;
    case 'gaming_legend':
      raw = Math.max(counters.excellentGamesReleased, countExcellentGamesInState(state));
      break;
    case 'software_giant':
      raw = state.businesses.reduce(
        (best, b) =>
          b.sectorId === 'saas_startup'
            ? Math.max(best, b.saasState?.unlockedModules.length ?? 0)
            : best,
        0,
      );
      break;
    case 'future_mobility':
      raw = state.businesses.reduce(
        (best, b) =>
          b.sectorId === 'ev_automaker'
            ? Math.max(best, b.evState?.unlockedModels.length ?? 0)
            : best,
        0,
      );
      break;
    case 'esports_champion':
    case 'esports_king_10':
      raw = Math.max(
        counters.esportsTournamentsWon,
        state.businesses.reduce((acc, b) => acc + (b.esportsState?.trophies ?? 0), 0),
      );
      break;
    case 'auction_master':
      raw = Math.max(
        counters.auctionsWonAndSold,
        state.businesses.reduce((acc, b) => acc + (b.auctionState?.lotsSold ?? 0), 0),
      );
      break;
    case 'collectors_eye_10':
      raw = Math.max(
        counters.profitableRestoredAuctions,
        state.businesses.reduce(
          (acc, b) => acc + (b.auctionState?.profitableRestoredLotsSold ?? 0),
          0,
        ),
      );
      break;
    case 'master_of_skies':
      raw = state.businesses.reduce(
        (best, b) =>
          b.sectorId === 'global_airline'
            ? Math.max(best, b.airlineState?.unlockedRegions.length ?? 0)
            : best,
        0,
      );
      break;
    case 'elite_banker':
      raw = computeEliteBankerScore(state);
      break;
    case 'city_builder_10':
      raw = Math.max(
        counters.propertyProjectsCompleted,
        state.businesses.reduce(
          (acc, b) => acc + (b.propertyDeveloperState?.completedProjects ?? 0),
          0,
        ),
      );
      break;
    case 'fashion_icon_10':
      raw = Math.max(
        counters.fashionCollectionsLaunched,
        state.businesses.reduce(
          (acc, b) => acc + (b.fashionState?.collectionsLaunched ?? 0),
          0,
        ),
      );
      break;
    case 'ai_pioneer':
      raw = state.businesses.reduce(
        (best, b) =>
          b.sectorId === 'ai_lab'
            ? Math.max(best, b.aiLabState?.unlockedModels.length ?? 0)
            : best,
        0,
      );
      break;
    case 'crisis_proof':
      raw = counters.crisesResolved;
      break;

    // Luxury & Collections
    case 'first_car':
      raw = state.ownedItems.some((item) => item.category === 'car') ? 1 : 0;
      break;
    case 'dream_garage_10':
      raw = new Set(state.ownedItems.map((item) => item.itemId)).size;
      break;
    case 'master_of_seas':
      raw = state.ownedItems.some((item) => item.category === 'yacht') ? 1 : 0;
      break;
    case 'executive_class':
      raw = state.ownedItems.some((item) => item.category === 'aircraft') ? 1 : 0;
      break;
    case 'first_estate':
      raw = state.residence.estateId ? 1 : 0;
      break;
    case 'wealth_sanctuary': {
      const chambers = state.residence.chambers;
      raw =
        (chambers.gold.ownedUnits > 0 ? 1 : 0) +
        (chambers.silver.ownedUnits > 0 ? 1 : 0) +
        (chambers.diamond.ownedUnits > 0 ? 1 : 0);
      break;
    }
    case 'vault_titan':
      raw = ensureVaultUsedSlots(ctx);
      break;
    case 'collector_elite':
      raw = state.ownedCollectionIds.length;
      break;
    case 'legendary_collector':
      raw = Math.min(1, countOwnedDistinctCollectionCategoriesCompleted(state.ownedCollectionIds));
      break;

    // Earnings & Clicker
    case 'taps_100':
    case 'taps_1000':
    case 'taps_10000':
      raw = state.profile.totalTaps;
      break;
    case 'tap_level_5':
    case 'tap_level_10':
    case 'tap_level_max':
      raw = state.profile.tapLevel;
      break;

    // Daily Contracts & Consistency
    case 'contracts_claimed_1':
    case 'contracts_claimed_10':
    case 'contracts_claimed_50':
    case 'contracts_claimed_100':
      raw = state.dailyContracts?.totalContractsClaimed ?? 0;
      break;
    case 'contracts_full_day_1':
      raw = Math.max(
        counters.fullContractDaysCompleted,
        (state.dailyContracts?.bestStreakDays ?? 0) >= 1 ? 1 : 0,
      );
      break;
    case 'daily_streak_7':
      raw = state.dailyContracts?.bestStreakDays ?? 0;
      break;

    // Secret Achievements
    case 'against_all_odds':
      raw = counters.positiveCrisesResolved;
      break;
    case 'exclusive_acquisition': {
      const hasVehicle = state.ownedItems.some((item) =>
        EXCLUSIVE_LUXURY_VEHICLE_IDS.includes(item.itemId),
      );
      const hasCollection = state.ownedCollectionIds.some((id) =>
        EXCLUSIVE_LUXURY_COLLECTION_IDS.includes(id),
      );
      const hasEstate = Boolean(
        state.residence.estateId && EXCLUSIVE_LUXURY_ESTATE_IDS.includes(state.residence.estateId),
      );
      raw = hasVehicle || hasCollection || hasEstate ? 1 : 0;
      break;
    }
    case 'ultimate_rival': {
      if (ctx.forbsPlayerRank === undefined) {
        const nw = ensureNetWorth(ctx);
        ctx.forbsPlayerRank = getForbsLeaderboard(state, nw).playerRank;
      }
      raw = ctx.forbsPlayerRank === 1 ? 1 : 0;
      break;
    }
    case OBSIDIAN_LEGEND_ACHIEVEMENT_ID:
      raw = ctx.unlockedNonMetaCount;
      break;
    default:
      raw = 0;
      break;
  }

  const safeTarget = Math.max(1, spec.target);
  const clamped = Math.min(safeTarget, Math.max(0, raw));
  return {
    current: clamped,
    ratio: Math.min(1, Math.max(0, clamped / safeTarget)),
    met: raw >= safeTarget,
  };
}

export function getAchievementProgress(
  state: GameState,
  achievementId: string,
): AchievementProgressSnapshot {
  const spec = findAchievementSpec(achievementId);
  if (!spec) {
    return { current: 0, target: 1, ratio: 0, unlocked: false };
  }
  const unlockedRecords = state.achievements?.unlocked ?? [];
  const record = unlockedRecords.find((u) => u.id === achievementId);
  const unlocked = Boolean(record);

  if (unlocked) {
    return {
      current: spec.target,
      target: spec.target,
      ...(spec.targetMoney ? { currentMoney: spec.targetMoney, targetMoney: spec.targetMoney } : {}),
      ratio: 1,
      unlocked: true,
      unlockedAtMs: record?.unlockedAtMs,
    };
  }

  const counters = state.achievements?.counters ?? DEFAULT_ACHIEVEMENTS_COUNTERS;
  const unlockedNonMetaCount = unlockedRecords.filter(
    (entry) => entry.id !== OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
  ).length;
  const ctx: AchievementEvalContext = {
    state,
    counters,
    unlockedNonMetaCount,
  };
  const measured = measureAchievementSpec(ctx, spec);
  return {
    current: measured.current,
    target: spec.target,
    ...(spec.targetMoney
      ? {
          currentMoney: measured.currentMoney ?? ZERO_MONEY,
          targetMoney: spec.targetMoney,
        }
      : {}),
    ratio: measured.ratio,
    unlocked: false,
  };
}

export function incrementAchievementCounter(
  state: GameState,
  counter: keyof Pick<
    AchievementsCounters,
    | 'crisesResolved'
    | 'positiveCrisesResolved'
    | 'auctionsWonAndSold'
    | 'profitableRestoredAuctions'
    | 'projectsCompletedOrLaunched'
    | 'esportsTournamentsWon'
    | 'excellentGamesReleased'
    | 'propertyProjectsCompleted'
    | 'fashionCollectionsLaunched'
    | 'fullContractDaysCompleted'
    | 'profitableInvestmentSales'
  >,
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

export function recordRealizedInvestmentProfit(
  state: GameState,
  realizedProfit: MoneyString,
): GameState {
  const base = state.achievements ?? createInitialAchievementsState();
  const prevNet = base.counters.realizedInvestmentProfit ?? ZERO_MONEY;
  const nextNet = maxMoney(ZERO_MONEY, addMoney(prevNet, realizedProfit));
  const nextPeak = maxMoney(base.counters.peakRealizedInvestmentProfit ?? ZERO_MONEY, nextNet);
  const nextProfitableCount = gtMoney(realizedProfit, ZERO_MONEY)
    ? base.counters.profitableInvestmentSales + 1
    : base.counters.profitableInvestmentSales;

  return {
    ...state,
    achievements: {
      ...base,
      counters: {
        ...base.counters,
        realizedInvestmentProfit: nextNet,
        peakRealizedInvestmentProfit: nextPeak,
        profitableInvestmentSales: nextProfitableCount,
      },
    },
  };
}

export function recordPeakNetWorth(state: GameState, netWorth: MoneyString): GameState {
  const safeNw = maxMoney(ZERO_MONEY, netWorth);
  const base = state.achievements ?? createInitialAchievementsState();
  const prevPeak = base.counters.peakNetWorth ?? ZERO_MONEY;
  if (!gtMoney(safeNw, prevPeak)) {
    return state;
  }
  return {
    ...state,
    achievements: {
      ...base,
      counters: {
        ...base.counters,
        peakNetWorth: safeNw,
      },
    },
  };
}

/**
 * Checks whether the player's current balance + portfolio could plausibly push
 * net worth over the smallest still-locked net worth milestone, avoiding full
 * `getNetWorth` sweeps on every 10-CPS tap tick.
 */
export function getNextLockedEmpireThreshold(state: GameState): MoneyString | null {
  const alreadyIds = new Set((state.achievements?.unlocked ?? []).map((u) => u.id));
  let smallest: MoneyString | null = null;
  for (const [achId, amount] of Object.entries(NET_WORTH_TARGETS)) {
    if (alreadyIds.has(achId)) continue;
    if (smallest === null || gtMoney(smallest, amount)) {
      smallest = amount;
    }
  }
  return smallest;
}

export function evaluateAchievements(
  state: GameState,
  nowMs: TimestampMs,
  options?: EvaluateAchievementsOptions,
): {
  readonly state: GameState;
  readonly newlyUnlockedIds: readonly string[];
} {
  const base = state.achievements ?? createInitialAchievementsState();
  const alreadyIds = new Set(base.unlocked.map((entry) => entry.id));
  const domainFilter = options?.domains ? new Set<AchievementDomain>(options.domains) : null;

  const unlockedNonMetaBefore = base.unlocked.filter(
    (entry) => entry.id !== OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
  ).length;

  const ctx: AchievementEvalContext = {
    state,
    counters: base.counters,
    unlockedNonMetaCount: unlockedNonMetaBefore,
  };

  if (options?.skipNetWorth) {
    ctx.netWorth = base.counters.peakNetWorth;
    ctx.peakNetWorth = base.counters.peakNetWorth;
  }

  const newlyUnlocked: UnlockedAchievementRecord[] = [];
  const newlyUnlockedIds: string[] = [];

  // Pass 1: evaluate all non-meta achievements (domain-filtered when requested)
  for (const spec of ACHIEVEMENTS_CATALOG) {
    if (spec.progressMode === 'meta_catalog') {
      continue;
    }
    if (alreadyIds.has(spec.id)) {
      continue;
    }
    if (domainFilter && !domainFilter.has(spec.category)) {
      continue;
    }
    const measured = measureAchievementSpec(ctx, spec);
    if (measured.met) {
      newlyUnlocked.push({
        id: spec.id,
        unlockedAtMs: nowMs,
        syncedToPlayGames: false,
      });
      newlyUnlockedIds.push(spec.id);
      alreadyIds.add(spec.id);
    }
  }

  // Pass 2: evaluate meta catalog achievement (`obsidian_legend`) strictly AFTER non-meta pass
  const unlockedNonMetaAfter = base.unlocked.filter(
    (entry) => entry.id !== OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
  ).length + newlyUnlockedIds.length;
  ctx.unlockedNonMetaCount = unlockedNonMetaAfter;

  const metaSpec = findAchievementSpec(OBSIDIAN_LEGEND_ACHIEVEMENT_ID);
  if (
    metaSpec &&
    !alreadyIds.has(OBSIDIAN_LEGEND_ACHIEVEMENT_ID) &&
    unlockedNonMetaAfter >= ACHIEVEMENT_NON_META_COUNT
  ) {
    newlyUnlocked.push({
      id: OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
      unlockedAtMs: nowMs,
      syncedToPlayGames: false,
    });
    newlyUnlockedIds.push(OBSIDIAN_LEGEND_ACHIEVEMENT_ID);
  }

  const computedPeakNw = ctx.peakNetWorth;
  const peakUpdated =
    computedPeakNw !== undefined && gtMoney(computedPeakNw, base.counters.peakNetWorth);

  if (newlyUnlocked.length === 0 && !peakUpdated) {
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
        counters: peakUpdated
          ? { ...base.counters, peakNetWorth: computedPeakNw! }
          : base.counters,
        unlocked:
          newlyUnlocked.length > 0 ? [...base.unlocked, ...newlyUnlocked] : base.unlocked,
      },
    },
    newlyUnlockedIds,
  };
}

export interface AchievementsCatalogSummary {
  readonly unlockedCount: number;
  readonly totalCount: number;
  readonly percent: number;
  readonly byRarity: Readonly<
    Record<AchievementRarityId, { readonly unlocked: number; readonly total: number }>
  >;
  readonly byCategory: Readonly<
    Record<AchievementCategoryId, { readonly unlocked: number; readonly total: number }>
  >;
}

export function getAchievementsCatalogSummary(state: GameState): AchievementsCatalogSummary {
  const unlockedIds = new Set((state.achievements?.unlocked ?? []).map((u) => u.id));
  const byRarity = {} as Record<AchievementRarityId, { unlocked: number; total: number }>;
  for (const r of ACHIEVEMENT_RARITY_ORDER) {
    byRarity[r] = { unlocked: 0, total: 0 };
  }
  const byCategory = {} as Record<AchievementCategoryId, { unlocked: number; total: number }>;
  for (const c of ACHIEVEMENT_CATEGORY_ORDER) {
    byCategory[c] = { unlocked: 0, total: 0 };
  }

  let unlockedCount = 0;
  for (const spec of ACHIEVEMENTS_CATALOG) {
    const isUnlocked = unlockedIds.has(spec.id);
    if (isUnlocked) unlockedCount += 1;
    byRarity[spec.rarity].total += 1;
    if (isUnlocked) byRarity[spec.rarity].unlocked += 1;
    byCategory[spec.category].total += 1;
    if (isUnlocked) byCategory[spec.category].unlocked += 1;
  }

  const totalCount = ACHIEVEMENTS_CATALOG.length;
  const percent = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  return {
    unlockedCount,
    totalCount,
    percent,
    byRarity,
    byCategory,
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
