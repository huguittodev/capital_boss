import { ECONOMY_CONFIG } from '@/config/economy';
import {
  CYCLE_MACRO_PROFILES,
  CYCLE_ORDER,
  ESTATE_CATALOG,
  EXECUTIVE_CRISIS_TEMPLATES,
  MARKET_EVENT_TEMPLATES,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_ASSET_CATALOG,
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
import { nextFloat, nextInt } from './prng';
import { createTransaction, generateDeterministicId } from './txHelpers';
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
} from './types';

export function createInitialResidenceState(): ResidenceState {
  return {
    estateId: null,
    securityLevel: 0,
    vaultAssets: {
      gold_bar: 0,
      platinum_ingot: 0,
      diamond_case: 0,
    },
  };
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

export function advanceLivingEconomy(state: GameState, nowMs: TimestampMs): GameState {
  let rng = state.rng;
  let economy = state.economy;
  let newsFeed = state.newsFeed;
  let pendingCrisis = state.pendingCrisis;
  let lastEventSpawnAtMs = state.lastEventSpawnAtMs;
  let lastCrisisAtMs = state.lastCrisisAtMs;
  let changed = false;

  // 1. Prune expired market events
  const activeEvents = economy.activeEvents.filter((ev) => ev.endsAtMs > nowMs);
  if (activeEvents.length !== economy.activeEvents.length) {
    economy = { ...economy, activeEvents };
    changed = true;
  }

  // 2. Rotate macro economic cycle
  if (nowMs - economy.lastUpdatedAtMs >= ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS) {
    const curIdx = CYCLE_ORDER.indexOf(economy.cyclePhase);
    const nextPhase = CYCLE_ORDER[(curIdx + 1) % CYCLE_ORDER.length] ?? 'recovery';
    const profile = CYCLE_MACRO_PROFILES[nextPhase];
    const [newsId, nextRng] = generateDeterministicId(rng, 'news-cycle', nowMs);
    rng = nextRng;

    economy = {
      ...economy,
      cyclePhase: nextPhase,
      inflationRateAnnual: profile.inflationRateAnnual,
      interestRateAnnual: profile.interestRateAnnual,
      laborCostIndex: profile.laborCostIndex,
      lastUpdatedAtMs: nowMs,
    };

    const item: NewsFeedItem = {
      id: newsId,
      category: 'cycle',
      titleKey: profile.titleKey,
      summaryKey: profile.summaryKey,
      createdAtMs: nowMs,
      impactTone: profile.impactTone,
    };
    newsFeed = [item, ...newsFeed].slice(0, ECONOMY_CONFIG.MAX_NEWS_FEED_ITEMS);
    changed = true;
  }

  // 3. Spawn timed market event (up to MAX_ACTIVE_EVENTS concurrent)
  if (
    economy.activeEvents.length < ECONOMY_CONFIG.MAX_ACTIVE_EVENTS &&
    nowMs - lastEventSpawnAtMs >= ECONOMY_CONFIG.MARKET_EVENT_COOLDOWN_MS &&
    MARKET_EVENT_TEMPLATES.length > 0
  ) {
    const activeTemplateIds = new Set(
      economy.activeEvents.map((e) => e.titleKey),
    );
    const candidates = MARKET_EVENT_TEMPLATES.filter((t) => !activeTemplateIds.has(t.titleKey));
    const pool = candidates.length > 0 ? candidates : MARKET_EVENT_TEMPLATES;
    const [idx, rngAfterIdx] = nextInt(rng, 0, pool.length - 1);
    const tpl = pool[idx] ?? MARKET_EVENT_TEMPLATES[0]!;
    const [evId, rngAfterEv] = generateDeterministicId(rngAfterIdx, `ev-${tpl.id}`, nowMs);
    const [newsId, rngAfterNews] = generateDeterministicId(rngAfterEv, `news-${tpl.id}`, nowMs);
    rng = rngAfterNews;

    const newEvent: MarketEvent = {
      id: evId,
      titleKey: tpl.titleKey,
      summaryKey: tpl.summaryKey,
      affectedSectors: tpl.affectedSectors,
      revenueMultiplier: tpl.revenueMultiplier,
      expenseMultiplier: tpl.expenseMultiplier,
      startsAtMs: nowMs,
      endsAtMs: nowMs + tpl.durationMs,
    };

    const newsItem: NewsFeedItem = {
      id: newsId,
      category: 'event',
      titleKey: tpl.titleKey,
      summaryKey: tpl.summaryKey,
      createdAtMs: nowMs,
      impactTone: tpl.impactTone,
    };

    economy = {
      ...economy,
      activeEvents: [...economy.activeEvents, newEvent],
    };
    newsFeed = [newsItem, ...newsFeed].slice(0, ECONOMY_CONFIG.MAX_NEWS_FEED_ITEMS);
    lastEventSpawnAtMs = nowMs;
    changed = true;
  }

  // 4. Spawn executive crisis decision if player owns businesses and none pending
  if (
    state.businesses.length > 0 &&
    pendingCrisis === null &&
    nowMs - lastCrisisAtMs >= ECONOMY_CONFIG.CRISIS_COOLDOWN_MS &&
    EXECUTIVE_CRISIS_TEMPLATES.length > 0
  ) {
    const [idx, rngAfterIdx] = nextInt(rng, 0, EXECUTIVE_CRISIS_TEMPLATES.length - 1);
    const tpl = EXECUTIVE_CRISIS_TEMPLATES[idx] ?? EXECUTIVE_CRISIS_TEMPLATES[0]!;
    const [crisisId, rngAfterId] = generateDeterministicId(rngAfterIdx, `crisis-${tpl.id}`, nowMs);
    rng = rngAfterId;

    pendingCrisis = {
      id: crisisId,
      templateId: tpl.id,
      titleKey: tpl.titleKey,
      summaryKey: tpl.summaryKey,
      optionACost: computeCrisisOptionCost(state.profile.balance, tpl.optionA),
      optionBCost: computeCrisisOptionCost(state.profile.balance, tpl.optionB),
      createdAtMs: nowMs,
    };
    lastCrisisAtMs = nowMs;
    changed = true;
  }

  if (!changed) {
    return state;
  }

  return {
    ...state,
    economy,
    newsFeed,
    pendingCrisis,
    lastEventSpawnAtMs,
    lastCrisisAtMs,
    rng,
  };
}

export function resolveExecutiveCrisis(
  state: GameState,
  option: CrisisOptionId,
  nowMs: TimestampMs,
): EngineResult<{
  readonly netDelta: MoneyString;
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

  let rng = state.rng;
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

  const [transaction, nextRng] = createTransaction(
    rngAfterNews,
    'crisis_decision',
    netDelta,
    nextBalance,
    nowMs,
    `${tpl.id}-${option}`,
  );

  return {
    ok: true,
    netDelta,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
      },
      businesses: nextBusinesses,
      economy: {
        ...state.economy,
        activeEvents: nextActiveEvents,
      },
      newsFeed: nextNews,
      pendingCrisis: null,
      lastCrisisAtMs: nowMs,
      rng: nextRng,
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
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'residence_purchase',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    estateId,
  );

  return {
    ok: true,
    cost,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      residence: {
        ...state.residence,
        estateId,
        securityLevel: Math.max(1, state.residence.securityLevel),
      },
      rng: nextRng,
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
  const [transaction, nextRng] = createTransaction(
    state.rng,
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
      profile: { ...state.profile, balance: nextBalance },
      residence: {
        ...state.residence,
        securityLevel: state.residence.securityLevel + 1,
      },
      rng: nextRng,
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

  const assetSpec = VAULT_ASSET_CATALOG.find((a) => a.id === assetId);
  if (!assetSpec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const usedSlots =
    state.residence.vaultAssets.gold_bar +
    state.residence.vaultAssets.platinum_ingot +
    state.residence.vaultAssets.diamond_case;
  if (usedSlots + cleanQty > estateSpec.vaultCapacity) {
    return { ok: false, reason: 'slots_full', state };
  }

  const cost = toMoneyString(toDecimal(assetSpec.pricePerUnit).times(cleanQty));
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'vault_buy',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${assetId}x${cleanQty}`,
  );

  return {
    ok: true,
    cost,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      residence: {
        ...state.residence,
        vaultAssets: {
          ...state.residence.vaultAssets,
          [assetId]: state.residence.vaultAssets[assetId] + cleanQty,
        },
      },
      rng: nextRng,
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
  readonly transaction: TransactionRecord;
}> {
  const cleanQty = Math.floor(quantity);
  if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const assetSpec = VAULT_ASSET_CATALOG.find((a) => a.id === assetId);
  if (!assetSpec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const ownedQty = state.residence.vaultAssets[assetId];
  if (ownedQty < cleanQty) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const payout = toMoneyString(
    toDecimal(assetSpec.pricePerUnit)
      .times(cleanQty)
      .times(toDecimal(ECONOMY_CONFIG.VAULT_RESALE_FACTOR)),
  );
  const nextBalance = addMoney(state.profile.balance, payout);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'vault_sell',
    payout,
    nextBalance,
    nowMs,
    `${assetId}x${cleanQty}`,
  );

  return {
    ok: true,
    payout,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      residence: {
        ...state.residence,
        vaultAssets: {
          ...state.residence.vaultAssets,
          [assetId]: ownedQty - cleanQty,
        },
      },
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
