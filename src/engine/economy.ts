import { type ActiveBusinessSectorId } from '@/config/businesses';
import { findBankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
  findVehicleSpec,
} from '@/config/items';

import { createInitialResidenceState } from './livingEconomy';
import { createInitialMarketState } from './markets';
import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gtMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { createRngState } from './prng';
import { resolveSectorAdapter, SECTOR_ENGINE_REGISTRY } from './sectors';
import {
  computeBusinessHourlyExact,
  computeRealEstateHourlyRentExact,
  computeStockHourlyDividendsExact,
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getNetWorth,
  getTapReward,
  getTapUpgradeCost,
} from './selectors';
import { createTransaction, generateDeterministicId } from './txHelpers';
import {
  SAVE_SCHEMA_VERSION,
  type BankCardId,
  type BusinessEntity,
  type EngineResult,
  type FacilityId,
  type GameState,
  type OfflineSettlementSummary,
  type OwnedItemRecord,
  type TimestampMs,
  type TransactionRecord,
} from './types';

const MS_PER_HOUR = 3_600_000;

export function createInitialGameState(
  seed: number,
  nowMs: TimestampMs,
  bossName: string = 'Boss',
): GameState {
  const cleanName = bossName.trim() || 'Boss';
  const tapLevel = 1;
  const initialRng = createRngState(seed);
  const [initialMarket, nextRng] = createInitialMarketState(initialRng, nowMs);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    profile: {
      id: 'player-1',
      bossName: cleanName,
      balance: ECONOMY_CONFIG.STARTING_BALANCE,
      totalEarnedLifetime: ECONOMY_CONFIG.STARTING_BALANCE,
      totalTaps: 0,
      tapLevel,
      baseTapReward: getTapReward(tapLevel),
      accruedFraction: '0',
      claimedRewardIds: [],
    },
    businesses: [],
    ownedFacilities: [],
    ownedItems: [],
    ownedCollectionIds: [],
    selectedCardId: 'base',
    market: initialMarket,
    stockHoldings: [],
    ownedProperties: [],
    cryptoHoldings: [],
    economy: {
      cyclePhase: 'recovery',
      inflationRateAnnual: 0.02,
      interestRateAnnual: 0.04,
      laborCostIndex: 1.0,
      sectorMultipliers: {},
      activeEvents: [],
      lastUpdatedAtMs: nowMs,
    },
    newsFeed: [],
    pendingCrisis: null,
    lastEventSpawnAtMs: nowMs,
    lastCrisisAtMs: nowMs,
    residence: createInitialResidenceState(),
    rng: nextRng,
    lastTickAtMs: nowMs,
    lastSavedAtMs: nowMs,
  };
}

export function performTap(
  state: GameState,
  nowMs: TimestampMs,
): { readonly state: GameState; readonly earned: MoneyString } {
  const earned = getTapReward(state.profile.tapLevel);
  const nextBalance = addMoney(state.profile.balance, earned);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, earned);

  return {
    earned,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        totalTaps: state.profile.totalTaps + 1,
        baseTapReward: earned,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeTapLevel(
  state: GameState,
  nowMs: TimestampMs,
): EngineResult<{
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
  readonly newLevel: number;
  readonly newTapReward: MoneyString;
}> {
  if (state.profile.tapLevel >= ECONOMY_CONFIG.MAX_TAP_LEVEL) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  const cost = getTapUpgradeCost(state.profile.tapLevel);
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const newLevel = state.profile.tapLevel + 1;
  const newTapReward = getTapReward(newLevel);
  const nextBalance = subMoney(state.profile.balance, cost);
  const negativeAmount = subMoney(ZERO_MONEY, cost);

  const [transaction, nextRng] = createTransaction(
    state.rng,
    'tap_upgrade',
    negativeAmount,
    nextBalance,
    nowMs,
    `tap-lv-${newLevel}`,
  );

  return {
    ok: true,
    cost,
    newLevel,
    newTapReward,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        tapLevel: newLevel,
        baseTapReward: newTapReward,
      },
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyBusiness(
  state: GameState,
  sectorId: ActiveBusinessSectorId,
  customName: string | undefined,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  if (state.businesses.length >= ECONOMY_CONFIG.MAX_BUSINESS_SLOTS) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const adapter = SECTOR_ENGINE_REGISTRY[sectorId];
  const trimmedName = customName?.trim();
  const businessName = trimmedName && trimmedName.length > 0 ? trimmedName : sectorId;
  const { cost, base: businessBase } = adapter.buildInitialEntityBase(businessName, nowMs);

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [bizId, rngAfterId] = generateDeterministicId(state.rng, 'biz', nowMs);
  const newBusiness: BusinessEntity = { id: bizId, ...businessBase };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    rngAfterId,
    'business_purchase',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    newBusiness.id,
  );

  return {
    ok: true,
    business: newBusiness,
    transaction,
    cost,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
      },
      businesses: [...state.businesses, newBusiness],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeBusiness(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const cost = getBusinessUpgradeCost(current);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated = resolveSectorAdapter(current).applyUpgrade(current, cost);

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    current.id,
  );

  return {
    ok: true,
    business: updated,
    cost,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellBusiness(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly resaleValue: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const resaleValue = getBusinessResaleValue(current);
  const nextBalance = addMoney(state.profile.balance, resaleValue);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_sale',
    resaleValue,
    nextBalance,
    nowMs,
    businessId,
  );

  return {
    ok: true,
    resaleValue,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.filter((b) => b.id !== businessId),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyFacility(
  state: GameState,
  facilityId: FacilityId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.ownedFacilities.includes(facilityId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = FACILITIES_CATALOG[facilityId];
  if (!gteMoney(state.profile.balance, spec.cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'facility_purchase',
    subMoney(ZERO_MONEY, spec.cost),
    nextBalance,
    nowMs,
    facilityId,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedFacilities: [...state.ownedFacilities, facilityId],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyVehicleItem(
  state: GameState,
  itemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly item: OwnedItemRecord; readonly transaction: TransactionRecord }> {
  const spec = findVehicleSpec(itemId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const requiredFacility: FacilityId =
    spec.category === 'car' ? 'garage' : spec.category === 'aircraft' ? 'hangar' : 'harbor';
  if (!state.ownedFacilities.includes(requiredFacility)) {
    return { ok: false, reason: 'facility_required', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [ownedId, rngAfterItem] = generateDeterministicId(state.rng, 'item', nowMs);
  const owned: OwnedItemRecord = {
    id: ownedId,
    itemId: spec.id,
    category: spec.category,
    purchasePrice: spec.price,
    purchasedAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextRng] = createTransaction(
    rngAfterItem,
    'item_purchase',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    item: owned,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedItems: [...state.ownedItems, owned],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellVehicleItem(
  state: GameState,
  ownedItemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly resalePrice: MoneyString; readonly transaction: TransactionRecord }> {
  const owned = state.ownedItems.find((i) => i.id === ownedItemId);
  if (!owned) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const resalePrice = toMoneyString(
    toDecimal(owned.purchasePrice).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)),
  );
  const nextBalance = addMoney(state.profile.balance, resalePrice);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'item_sale',
    resalePrice,
    nextBalance,
    nowMs,
    owned.itemId,
  );

  return {
    ok: true,
    resalePrice,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedItems: state.ownedItems.filter((i) => i.id !== ownedItemId),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyCollectionItem(
  state: GameState,
  collectionItemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.ownedCollectionIds.includes(collectionItemId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = findCollectionItemSpec(collectionItemId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'collection_purchase',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedCollectionIds: [...state.ownedCollectionIds, spec.id],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function selectBankCard(
  state: GameState,
  cardId: BankCardId,
): EngineResult<{ readonly selectedCardId: BankCardId }> {
  const card = findBankCardSpec(cardId);
  const fortune = getNetWorth(state);
  if (!gteMoney(fortune, card.requiredFortune)) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  return {
    ok: true,
    selectedCardId: card.id,
    state: {
      ...state,
      selectedCardId: card.id,
    },
  };
}

/**
 * Integrates passive business net profit analytically across [lastTickAtMs, nowMs],
 * splitting at active MarketEvent / promo boundaries and carrying sub-cent fractions so
 * 3600 x 1-second ticks equal 1 x 3600-second settlement to the exact cent.
 */
export function settleTimeElapsed(
  state: GameState,
  nowMs: TimestampMs,
): {
  readonly state: GameState;
  readonly summary: OfflineSettlementSummary;
  readonly transaction?: TransactionRecord;
} {
  const startMs = state.lastTickAtMs;
  const rawElapsedMs = Math.max(0, nowMs - startMs);
  const maxOfflineMs = ECONOMY_CONFIG.MAX_OFFLINE_HOURS * MS_PER_HOUR;
  const cappedElapsedMs = Math.min(rawElapsedMs, maxOfflineMs);
  const wasCapped = rawElapsedMs > maxOfflineMs;

  const hasPassiveStreams =
    state.businesses.length > 0 ||
    state.stockHoldings.length > 0 ||
    state.ownedProperties.length > 0;

  if (cappedElapsedMs <= 0 || !hasPassiveStreams) {
    const nextTickAtMs = Math.max(startMs, nowMs);
    return {
      state: {
        ...state,
        lastTickAtMs: nextTickAtMs,
      },
      summary: {
        elapsedMs: rawElapsedMs,
        cappedElapsedMs: 0,
        wasCapped: false,
        earned: ZERO_MONEY,
        settledAtMs: nowMs,
      },
    };
  }

  const endMs = startMs + cappedElapsedMs;

  const boundarySet = new Set<number>([startMs, endMs]);
  for (const ev of state.economy.activeEvents) {
    if (ev.startsAtMs > startMs && ev.startsAtMs < endMs) {
      boundarySet.add(ev.startsAtMs);
    }
    if (ev.endsAtMs > startMs && ev.endsAtMs < endMs) {
      boundarySet.add(ev.endsAtMs);
    }
  }
  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);

  const passiveInvestmentHourly = computeStockHourlyDividendsExact(state).plus(
    computeRealEstateHourlyRentExact(state),
  );

  let exactDelta = toDecimal(0);

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    if (segStart === undefined || segEnd === undefined || segEnd <= segStart) {
      continue;
    }

    const elapsedMs = segEnd - segStart;
    let segmentHourlyNet = passiveInvestmentHourly;
    for (const business of state.businesses) {
      const hourly = computeBusinessHourlyExact(
        business,
        state.economy,
        segStart,
        state.businesses,
      );
      segmentHourlyNet = segmentHourlyNet.plus(hourly.net);
    }
    exactDelta = exactDelta.plus(segmentHourlyNet.times(elapsedMs).dividedBy(MS_PER_HOUR));
  }

  const carry = toDecimal(state.profile.accruedFraction || '0');
  const totalWithCarry = exactDelta.plus(carry);

  const snappedForCents = totalWithCarry.toDecimalPlaces(18, MoneyDecimal.ROUND_HALF_EVEN);
  const wholeCentsDecimal = snappedForCents.toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
  const nextFractionDecimal = totalWithCarry.minus(wholeCentsDecimal);

  const earned = toMoneyString(wholeCentsDecimal);
  const nextBalanceRaw = addMoney(state.profile.balance, earned);
  const nextBalance = gtMoney(nextBalanceRaw, ZERO_MONEY) ? nextBalanceRaw : ZERO_MONEY;
  const nextLifetime = gtMoney(earned, ZERO_MONEY)
    ? addMoney(state.profile.totalEarnedLifetime, earned)
    : state.profile.totalEarnedLifetime;

  const shouldLogOfflineTx =
    cappedElapsedMs >= ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000 &&
    gtMoney(earned, ZERO_MONEY);

  let nextRng = state.rng;
  let transaction: TransactionRecord | undefined;

  if (shouldLogOfflineTx) {
    const [tx, updatedRng] = createTransaction(
      state.rng,
      'offline_income',
      earned,
      nextBalance,
      nowMs,
      `offline-${Math.round(cappedElapsedMs / 1000)}s`,
    );
    transaction = tx;
    nextRng = updatedRng;
  }

  const nextState: GameState = {
    ...state,
    profile: {
      ...state.profile,
      balance: nextBalance,
      totalEarnedLifetime: nextLifetime,
      accruedFraction: nextFractionDecimal.toString(),
    },
    rng: nextRng,
    lastTickAtMs: Math.max(startMs, nowMs),
  };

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
