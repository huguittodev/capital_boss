import { GAME_STUDIO_CONFIG } from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  CYCLE_MACRO_PROFILES,
  CYCLE_ORDER,
  ESTATE_CATALOG,
  EXECUTIVE_CRISIS_TEMPLATES,
  MARKET_EVENT_TEMPLATES,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_COMMODITY_CATALOG,
  VAULT_EXPANSION_PACKAGES,
  findVaultCommoditySpec,
  type CrisisOptionSpec,
} from '@/config/livingEconomy';

import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { nextFloat, nextInt, type SeededRngState } from './prng';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from './txHelpers';
import type {
  CrisisOptionId,
  EngineResult,
  EstateId,
  GameState,
  MarketEvent,
  NewsFeedItem,
  ResidenceState,
  TimestampMs,
  TransactionRecord,
  VaultAssetId,
  VaultChamberState,
  VaultExpansionPackageId,
} from './types';

function createEmptyVaultChamber(): VaultChamberState {
  return {
    ownedUnits: 0,
    capacityUnits: 0,
    expansionTier: 0,
    totalCostBasis: ZERO_MONEY,
  };
}

export function createInitialResidenceState(): ResidenceState {
  return {
    estateId: null,
    securityLevel: 0,
    chambers: {
      gold: createEmptyVaultChamber(),
      silver: createEmptyVaultChamber(),
      diamond: createEmptyVaultChamber(),
    },
  };
}

/**
 * Returns the canonical vault liquidation multiplier (0.95 at Lv.0-1 up to 0.98 at Lv.5).
 */
export function getVaultLiquidationFactor(securityLevel: number): string {
  const safeLevel = Math.max(1, Math.floor(securityLevel));
  const bonusSteps = safeLevel - 1;
  const factorDec = MoneyDecimal.min(
    toDecimal(RESIDENCE_SECURITY_CONFIG.MAX_LIQUIDATION_FACTOR),
    toDecimal(RESIDENCE_SECURITY_CONFIG.BASE_LIQUIDATION_FACTOR).plus(
      toDecimal(RESIDENCE_SECURITY_CONFIG.LIQUIDATION_STEP_PER_LEVEL).times(bonusSteps),
    ),
  );
  return factorDec.toString();
}

function computeCrisisOptionCost(balance: MoneyString, option: CrisisOptionSpec): MoneyString {
  if (option.costBalancePct <= 0) {
    return ZERO_MONEY;
  }
  const raw = toDecimal(balance).times(toDecimal(option.costBalancePct.toFixed(4)));
  const minDec = toDecimal(option.minCost);
  const maxDec = toDecimal(option.maxCost);
  const clamped = MoneyDecimal.max(minDec, MoneyDecimal.min(maxDec, raw));
  return toMoneyString(clamped.toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_UP));
}

export interface LivingEconomyStepInput {
  readonly balance: MoneyString;
  readonly businessesCount: number;
  readonly economy: GameState['economy'];
  readonly newsFeed: readonly NewsFeedItem[];
  readonly pendingCrisis: GameState['pendingCrisis'];
  readonly lastEventSpawnAtMs: TimestampMs;
  readonly lastCrisisAtMs: TimestampMs;
  readonly economyRng: SeededRngState;
}

export interface LivingEconomyStepResult {
  readonly economy: GameState['economy'];
  readonly newsFeed: readonly NewsFeedItem[];
  readonly pendingCrisis: GameState['pendingCrisis'];
  readonly lastEventSpawnAtMs: TimestampMs;
  readonly lastCrisisAtMs: TimestampMs;
  readonly economyRng: SeededRngState;
  readonly changed: boolean;
}

/**
 * Computes the earliest chronological timestamp <= endMs where a living economy transition
 * (event start/expiry, macro cycle rotation, event spawn, or crisis spawn) occurs.
 */
export function findNextLivingEconomyBoundaryMs(
  economy: GameState['economy'],
  lastEventSpawnAtMs: TimestampMs,
  lastCrisisAtMs: TimestampMs,
  businessesCount: number,
  hasPendingCrisis: boolean,
  curMs: TimestampMs,
  endMs: TimestampMs,
): TimestampMs | null {
  let earliest = Number.POSITIVE_INFINITY;

  for (const ev of economy.activeEvents) {
    if (ev.startsAtMs > curMs && ev.startsAtMs < earliest) {
      earliest = ev.startsAtMs;
    }
    if (ev.endsAtMs <= curMs) {
      earliest = curMs;
    } else if (ev.endsAtMs < earliest) {
      earliest = ev.endsAtMs;
    }
  }

  const nextCycleMs = economy.lastUpdatedAtMs + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS;
  const effectiveCycleMs = nextCycleMs <= curMs ? curMs : nextCycleMs;
  if (effectiveCycleMs < earliest) {
    earliest = effectiveCycleMs;
  }

  const survivingEventsAfterCur = economy.activeEvents.filter((ev) => ev.endsAtMs > curMs).length;
  if (
    survivingEventsAfterCur < ECONOMY_CONFIG.MAX_ACTIVE_EVENTS &&
    MARKET_EVENT_TEMPLATES.length > 0
  ) {
    const nextEventMs = Math.max(curMs, lastEventSpawnAtMs + ECONOMY_CONFIG.MARKET_EVENT_COOLDOWN_MS);
    if (nextEventMs < earliest) {
      earliest = nextEventMs;
    }
  }

  if (
    businessesCount > 0 &&
    !hasPendingCrisis &&
    EXECUTIVE_CRISIS_TEMPLATES.length > 0
  ) {
    const nextCrisisMs = Math.max(curMs, lastCrisisAtMs + ECONOMY_CONFIG.CRISIS_COOLDOWN_MS);
    if (nextCrisisMs < earliest) {
      earliest = nextCrisisMs;
    }
  }

  return earliest <= endMs ? earliest : null;
}

/**
 * Applies all living-economy transitions due at exact chronological timestamp boundaryMs
 * using canonical priority: (1) prune expired events, (2) macro cycle, (3) event spawn, (4) crisis spawn.
 */
export function stepLivingEconomyAtBoundary(
  input: LivingEconomyStepInput,
  boundaryMs: TimestampMs,
): LivingEconomyStepResult {
  let rng = input.economyRng;
  let economy = input.economy;
  let newsFeed = input.newsFeed;
  let pendingCrisis = input.pendingCrisis;
  let lastEventSpawnAtMs = input.lastEventSpawnAtMs;
  let lastCrisisAtMs = input.lastCrisisAtMs;
  let changed = false;

  // 1. Prune expired market events at boundaryMs
  const activeEvents = economy.activeEvents.filter((ev) => ev.endsAtMs > boundaryMs);
  if (activeEvents.length !== economy.activeEvents.length) {
    economy = { ...economy, activeEvents };
    changed = true;
  }

  // 2. Rotate macro economic cycle & gaming trend if due at boundaryMs
  const nextCycleDueMs = economy.lastUpdatedAtMs + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS;
  if (nextCycleDueMs <= boundaryMs) {
    const curIdx = CYCLE_ORDER.indexOf(economy.cyclePhase);
    const nextPhase = CYCLE_ORDER[(curIdx + 1) % CYCLE_ORDER.length] ?? 'recovery';
    const profile = CYCLE_MACRO_PROFILES[nextPhase];
    const [newsId, nextRng] = generateDeterministicId(rng, 'news-cycle', boundaryMs);
    rng = nextRng;

    const currentTrend = economy.trendingGameGenre ?? 'rpg';
    const candidateGenres = GAME_STUDIO_CONFIG.GENRES.filter((g) => g !== currentTrend);
    const [genreIdx, rngAfterGenre] = nextInt(rng, 0, Math.max(0, candidateGenres.length - 1));
    const nextTrendingGenre = candidateGenres[genreIdx] ?? 'survival';
    const [trendNewsId, rngAfterTrendNews] = generateDeterministicId(
      rngAfterGenre,
      `news-trend-${nextTrendingGenre}`,
      boundaryMs,
    );
    rng = rngAfterTrendNews;

    economy = {
      ...economy,
      cyclePhase: nextPhase,
      inflationRateAnnual: profile.inflationRateAnnual,
      interestRateAnnual: profile.interestRateAnnual,
      laborCostIndex: profile.laborCostIndex,
      trendingGameGenre: nextTrendingGenre,
      lastUpdatedAtMs: nextCycleDueMs,
    };

    const item: NewsFeedItem = {
      id: newsId,
      category: 'cycle',
      titleKey: profile.titleKey,
      summaryKey: profile.summaryKey,
      createdAtMs: nextCycleDueMs,
      impactTone: profile.impactTone,
    };
    const trendItem: NewsFeedItem = {
      id: trendNewsId,
      category: 'trend',
      titleKey: `economy.gameTrends.${nextTrendingGenre}.title`,
      summaryKey: `economy.gameTrends.${nextTrendingGenre}.summary`,
      createdAtMs: nextCycleDueMs,
      impactTone: 'positive',
    };
    newsFeed = [item, trendItem, ...newsFeed].slice(0, ECONOMY_CONFIG.MAX_NEWS_FEED_ITEMS);
    changed = true;
  }

  // 3. Spawn timed market event (up to MAX_ACTIVE_EVENTS concurrent)
  if (
    economy.activeEvents.length < ECONOMY_CONFIG.MAX_ACTIVE_EVENTS &&
    boundaryMs - lastEventSpawnAtMs >= ECONOMY_CONFIG.MARKET_EVENT_COOLDOWN_MS &&
    MARKET_EVENT_TEMPLATES.length > 0
  ) {
    const activeTemplateIds = new Set(economy.activeEvents.map((e) => e.titleKey));
    const candidates = MARKET_EVENT_TEMPLATES.filter((t) => !activeTemplateIds.has(t.titleKey));
    const pool = candidates.length > 0 ? candidates : MARKET_EVENT_TEMPLATES;
    const [idx, rngAfterIdx] = nextInt(rng, 0, pool.length - 1);
    const tpl = pool[idx] ?? MARKET_EVENT_TEMPLATES[0]!;
    const [evId, rngAfterEv] = generateDeterministicId(rngAfterIdx, `ev-${tpl.id}`, boundaryMs);
    const [newsId, rngAfterNews] = generateDeterministicId(rngAfterEv, `news-${tpl.id}`, boundaryMs);
    rng = rngAfterNews;

    const newEvent: MarketEvent = {
      id: evId,
      titleKey: tpl.titleKey,
      summaryKey: tpl.summaryKey,
      affectedSectors: tpl.affectedSectors,
      revenueMultiplier: tpl.revenueMultiplier,
      expenseMultiplier: tpl.expenseMultiplier,
      startsAtMs: boundaryMs,
      endsAtMs: boundaryMs + tpl.durationMs,
    };

    const newsItem: NewsFeedItem = {
      id: newsId,
      category: 'event',
      titleKey: tpl.titleKey,
      summaryKey: tpl.summaryKey,
      createdAtMs: boundaryMs,
      impactTone: tpl.impactTone,
    };

    economy = {
      ...economy,
      activeEvents: [...economy.activeEvents, newEvent],
    };
    newsFeed = [newsItem, ...newsFeed].slice(0, ECONOMY_CONFIG.MAX_NEWS_FEED_ITEMS);
    lastEventSpawnAtMs = boundaryMs;
    changed = true;
  }

  // 4. Spawn executive crisis decision if player owns businesses and none pending
  if (
    input.businessesCount > 0 &&
    pendingCrisis === null &&
    boundaryMs - lastCrisisAtMs >= ECONOMY_CONFIG.CRISIS_COOLDOWN_MS &&
    EXECUTIVE_CRISIS_TEMPLATES.length > 0
  ) {
    const [idx, rngAfterIdx] = nextInt(rng, 0, EXECUTIVE_CRISIS_TEMPLATES.length - 1);
    const tpl = EXECUTIVE_CRISIS_TEMPLATES[idx] ?? EXECUTIVE_CRISIS_TEMPLATES[0]!;
    const [crisisId, rngAfterId] = generateDeterministicId(
      rngAfterIdx,
      `crisis-${tpl.id}`,
      boundaryMs,
    );
    rng = rngAfterId;

    pendingCrisis = {
      id: crisisId,
      templateId: tpl.id,
      titleKey: tpl.titleKey,
      summaryKey: tpl.summaryKey,
      optionACost: computeCrisisOptionCost(input.balance, tpl.optionA),
      optionBCost: computeCrisisOptionCost(input.balance, tpl.optionB),
      createdAtMs: boundaryMs,
    };
    lastCrisisAtMs = boundaryMs;
    changed = true;
  }

  return {
    economy,
    newsFeed,
    pendingCrisis,
    lastEventSpawnAtMs,
    lastCrisisAtMs,
    economyRng: rng,
    changed,
  };
}

export function advanceLivingEconomy(state: GameState, nowMs: TimestampMs): GameState {
  if (nowMs <= state.lastTickAtMs && nowMs <= state.economy.lastUpdatedAtMs) {
    const hasExpired = state.economy.activeEvents.some((ev) => ev.endsAtMs <= nowMs);
    const cycleDue =
      nowMs - state.economy.lastUpdatedAtMs >= ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS;
    if (!hasExpired && !cycleDue) {
      return state;
    }
  }

  let cursor: LivingEconomyStepInput = {
    balance: state.profile.balance,
    businessesCount: state.businesses.length,
    economy: state.economy,
    newsFeed: state.newsFeed,
    pendingCrisis: state.pendingCrisis,
    lastEventSpawnAtMs: state.lastEventSpawnAtMs,
    lastCrisisAtMs: state.lastCrisisAtMs,
    economyRng: getDomainRng(state, 'economy'),
  };
  let curMs = Math.min(state.lastTickAtMs, nowMs);
  let anyChanged = false;

  while (true) {
    const nextBoundary = findNextLivingEconomyBoundaryMs(
      cursor.economy,
      cursor.lastEventSpawnAtMs,
      cursor.lastCrisisAtMs,
      cursor.businessesCount,
      cursor.pendingCrisis !== null,
      curMs,
      nowMs,
    );
    if (nextBoundary === null) {
      break;
    }

    const stepResult = stepLivingEconomyAtBoundary(cursor, nextBoundary);
    if (stepResult.changed) {
      anyChanged = true;
    }
    cursor = {
      ...cursor,
      economy: stepResult.economy,
      newsFeed: stepResult.newsFeed,
      pendingCrisis: stepResult.pendingCrisis,
      lastEventSpawnAtMs: stepResult.lastEventSpawnAtMs,
      lastCrisisAtMs: stepResult.lastCrisisAtMs,
      economyRng: stepResult.economyRng,
    };
    if (nextBoundary > curMs) {
      curMs = nextBoundary;
    } else if (!stepResult.changed) {
      break;
    }
  }

  if (!anyChanged) {
    return state;
  }

  return {
    ...state,
    economy: cursor.economy,
    newsFeed: cursor.newsFeed,
    pendingCrisis: cursor.pendingCrisis,
    lastEventSpawnAtMs: cursor.lastEventSpawnAtMs,
    lastCrisisAtMs: cursor.lastCrisisAtMs,
    ...withDomainRng(state, 'economy', cursor.economyRng),
  };
}

export function resolveExecutiveCrisis(
  state: GameState,
  option: CrisisOptionId,
  nowMs: TimestampMs,
): EngineResult<{
  readonly netDelta: MoneyString;
  readonly wasPositiveOutcome: boolean;
  readonly transaction: TransactionRecord;
}> {
  const crisis = state.pendingCrisis;
  if (!crisis) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const tpl = EXECUTIVE_CRISIS_TEMPLATES.find((t) => t.id === crisis.templateId);
  if (!tpl) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const optSpec = option === 'option_a' ? tpl.optionA : tpl.optionB;
  const cost = option === 'option_a' ? crisis.optionACost : crisis.optionBCost;

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  let rng = getDomainRng(state, 'gameplay');
  let nextBalance = subMoney(state.profile.balance, cost);
  let nextLifetime = state.profile.totalEarnedLifetime;
  let netDelta = subMoney(ZERO_MONEY, cost);

  if (
    optSpec.angelReturnMinMult !== undefined &&
    optSpec.angelReturnMaxMult !== undefined &&
    toDecimal(cost).greaterThan(0)
  ) {
    const [roll, rngAfterRoll] = nextFloat(rng);
    rng = rngAfterRoll;
    const mult =
      optSpec.angelReturnMinMult +
      roll * (optSpec.angelReturnMaxMult - optSpec.angelReturnMinMult);
    const payout = toMoneyString(toDecimal(cost).times(toDecimal(mult.toFixed(4))));
    nextBalance = addMoney(nextBalance, payout);
    nextLifetime = addMoney(nextLifetime, payout);
    netDelta = subMoney(payout, cost);
  }

  let nextBusinesses = state.businesses;
  if (optSpec.reputationDelta !== 0) {
    nextBusinesses = state.businesses.map((biz) => {
      const nextRep = Math.min(100, Math.max(0, biz.reputation + optSpec.reputationDelta));
      return {
        ...biz,
        reputation: nextRep,
        coffeeState: biz.coffeeState
          ? {
              ...biz.coffeeState,
              reputation: Math.min(
                100,
                Math.max(0, biz.coffeeState.reputation + optSpec.reputationDelta),
              ),
            }
          : undefined,
      };
    });
  }

  let nextActiveEvents = state.economy.activeEvents.filter((ev) => ev.endsAtMs > nowMs);
  if (optSpec.eventBuff) {
    const [evId, rngAfterEv] = generateDeterministicId(rng, `ev-crisis-${tpl.id}`, nowMs);
    rng = rngAfterEv;
    const crisisEvent: MarketEvent = {
      id: evId,
      titleKey: tpl.newsTitleKey,
      summaryKey: optSpec.effectKey,
      affectedSectors: optSpec.eventBuff.affectedSectors,
      revenueMultiplier: optSpec.eventBuff.revenueMultiplier,
      expenseMultiplier: optSpec.eventBuff.expenseMultiplier,
      startsAtMs: nowMs,
      endsAtMs: nowMs + optSpec.eventBuff.durationMs,
    };
    nextActiveEvents = [...nextActiveEvents, crisisEvent];
  }

  const [newsId, rngAfterNews] = generateDeterministicId(rng, `news-crisis-${tpl.id}`, nowMs);
  const newsItem: NewsFeedItem = {
    id: newsId,
    category: 'crisis',
    titleKey: tpl.newsTitleKey,
    summaryKey: optSpec.effectKey,
    createdAtMs: nowMs,
    impactTone: optSpec.reputationDelta >= 0 ? 'positive' : 'negative',
  };
  const nextNews = [newsItem, ...state.newsFeed].slice(0, ECONOMY_CONFIG.MAX_NEWS_FEED_ITEMS);

  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'crisis_decision',
    netDelta,
    nextBalance,
    nowMs,
    `${tpl.id}-${option}`,
  );

  return {
    ok: true,
    netDelta,
    wasPositiveOutcome: optSpec.reputationDelta > 0,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        nextTxSeq,
      },
      businesses: nextBusinesses,
      economy: {
        ...state.economy,
        activeEvents: nextActiveEvents,
      },
      newsFeed: nextNews,
      pendingCrisis: null,
      lastCrisisAtMs: nowMs,
      ...withDomainRng(state, 'gameplay', rngAfterNews),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyEstate(
  state: GameState,
  estateId: EstateId,
  nowMs: TimestampMs,
): EngineResult<{
  readonly cost: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const targetSpec = ESTATE_CATALOG.find((e) => e.id === estateId);
  if (!targetSpec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  if (state.residence.estateId === estateId) {
    return { ok: false, reason: 'already_owned', state };
  }

  const currentSpec = state.residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === state.residence.estateId)
    : undefined;

  if (currentSpec && targetSpec.tierOrder <= currentSpec.tierOrder) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const cost = currentSpec ? subMoney(targetSpec.price, currentSpec.price) : targetSpec.price;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'residence_purchase',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    estateId,
  );

  const prevChambers = state.residence.chambers;
  const nextChambers: Record<VaultAssetId, VaultChamberState> = {
    gold: {
      ...prevChambers.gold,
      capacityUnits: Math.max(prevChambers.gold.capacityUnits, targetSpec.baseChamberCapacity.gold),
    },
    silver: {
      ...prevChambers.silver,
      capacityUnits: Math.max(
        prevChambers.silver.capacityUnits,
        targetSpec.baseChamberCapacity.silver,
      ),
    },
    diamond: {
      ...prevChambers.diamond,
      capacityUnits: Math.max(
        prevChambers.diamond.capacityUnits,
        targetSpec.baseChamberCapacity.diamond,
      ),
    },
  };

  return {
    ok: true,
    cost,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      residence: {
        ...state.residence,
        estateId,
        securityLevel: Math.max(1, state.residence.securityLevel),
        chambers: nextChambers,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function getSecurityUpgradeCost(residence: ResidenceState): MoneyString | null {
  if (!residence.estateId) {
    return null;
  }
  if (residence.securityLevel >= RESIDENCE_SECURITY_CONFIG.MAX_SECURITY_LEVEL) {
    return null;
  }
  const step = Math.max(0, residence.securityLevel - 1);
  return toMoneyString(
    toDecimal(RESIDENCE_SECURITY_CONFIG.UPGRADE_BASE_COST).times(
      toDecimal(RESIDENCE_SECURITY_CONFIG.UPGRADE_COST_RATE).pow(step),
    ),
  );
}

export function upgradeResidenceSecurity(
  state: GameState,
  nowMs: TimestampMs,
): EngineResult<{
  readonly cost: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!state.residence.estateId) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  const cost = getSecurityUpgradeCost(state.residence);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'residence_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `security-lv-${state.residence.securityLevel + 1}`,
  );

  return {
    ok: true,
    cost,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      residence: {
        ...state.residence,
        securityLevel: state.residence.securityLevel + 1,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyVaultAsset(
  state: GameState,
  assetId: VaultAssetId,
  quantity: number,
  nowMs: TimestampMs,
): EngineResult<{
  readonly cost: MoneyString;
  readonly unitPrice: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const cleanQty = Math.floor(quantity);
  if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const estateSpec = state.residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === state.residence.estateId)
    : undefined;
  if (!estateSpec) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const assetSpec = VAULT_COMMODITY_CATALOG.find((a) => a.id === assetId);
  if (!assetSpec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const chamber = state.residence.chambers[assetId];
  if (chamber.ownedUnits + cleanQty > chamber.capacityUnits) {
    return { ok: false, reason: 'slots_full', state };
  }

  const unitPrice = state.market.commodities?.[assetId]?.currentPrice ?? assetSpec.fairPrice;
  const cost = toMoneyString(toDecimal(unitPrice).times(cleanQty));
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'vault_buy',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${assetId}x${cleanQty}`,
  );

  const nextChamber: VaultChamberState = {
    ...chamber,
    ownedUnits: chamber.ownedUnits + cleanQty,
    totalCostBasis: addMoney(chamber.totalCostBasis, cost),
  };

  return {
    ok: true,
    cost,
    unitPrice,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      residence: {
        ...state.residence,
        chambers: {
          ...state.residence.chambers,
          [assetId]: nextChamber,
        },
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellVaultAsset(
  state: GameState,
  assetId: VaultAssetId,
  quantity: number,
  nowMs: TimestampMs,
): EngineResult<{
  readonly payout: MoneyString;
  readonly unitPrice: MoneyString;
  readonly realizedProfit: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const cleanQty = Math.floor(quantity);
  if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const assetSpec = findVaultCommoditySpec(assetId);
  if (assetSpec.id !== assetId) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const chamber = state.residence.chambers[assetId];
  if (chamber.ownedUnits < cleanQty) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const unitPrice = state.market.commodities?.[assetId]?.currentPrice ?? assetSpec.fairPrice;
  const liquidationFactor = getVaultLiquidationFactor(state.residence.securityLevel);
  const payout = toMoneyString(
    toDecimal(unitPrice).times(cleanQty).times(toDecimal(liquidationFactor)),
  );
  const nextBalance = addMoney(state.profile.balance, payout);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'vault_sell',
    payout,
    nextBalance,
    nowMs,
    `${assetId}x${cleanQty}`,
  );

  const remainingUnits = chamber.ownedUnits - cleanQty;
  const nextCostBasis =
    remainingUnits <= 0
      ? ZERO_MONEY
      : toMoneyString(
          toDecimal(chamber.totalCostBasis).times(remainingUnits).dividedBy(chamber.ownedUnits),
        );
  const soldBasis = subMoney(chamber.totalCostBasis, nextCostBasis);
  const realizedProfit = subMoney(payout, soldBasis);

  return {
    ok: true,
    payout,
    unitPrice,
    realizedProfit,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      residence: {
        ...state.residence,
        chambers: {
          ...state.residence.chambers,
          [assetId]: {
            ...chamber,
            ownedUnits: remainingUnits,
            totalCostBasis: nextCostBasis,
          },
        },
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function expandVaultChamber(
  state: GameState,
  assetId: VaultAssetId,
  packageId: VaultExpansionPackageId,
  nowMs: TimestampMs,
): EngineResult<{
  readonly addedUnits: number;
  readonly cost: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const estateSpec = state.residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === state.residence.estateId)
    : undefined;
  if (!estateSpec) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const pkg = VAULT_EXPANSION_PACKAGES[assetId]?.find((p) => p.id === packageId);
  if (!pkg) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const chamber = state.residence.chambers[assetId];
  const maxAllowed = estateSpec.maxChamberCapacity[assetId];
  if (chamber.capacityUnits >= maxAllowed) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  if (!gteMoney(state.profile.balance, pkg.cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextCapacity = Math.min(maxAllowed, chamber.capacityUnits + pkg.addedUnits);
  const actualAdded = nextCapacity - chamber.capacityUnits;
  const nextBalance = subMoney(state.profile.balance, pkg.cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'vault_expand',
    subMoney(ZERO_MONEY, pkg.cost),
    nextBalance,
    nowMs,
    `${assetId}-${pkg.id}`,
  );

  return {
    ok: true,
    addedUnits: actualAdded,
    cost: pkg.cost,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      residence: {
        ...state.residence,
        chambers: {
          ...state.residence.chambers,
          [assetId]: {
            ...chamber,
            capacityUnits: nextCapacity,
            expansionTier: chamber.expansionTier + 1,
          },
        },
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
