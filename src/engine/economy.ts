import { type ActiveBusinessSectorId } from '@/config/businesses';
import { findBankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
  findVehicleSpec,
} from '@/config/items';

import { createInitialClockMeta } from './clockGuard';
import { detachBusinessFromCorporateStructures } from './corporateGroup';
import { createInitialResidenceState } from './livingEconomy';
import { createInitialMarketState } from './markets';
import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { createDomainRngStreams } from './prng';
import { createInitialEmpireProgression } from './progression';
import { resolveSectorAdapter, SECTOR_ENGINE_REGISTRY } from './sectors';
import {
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getMaxBusinessSlots,
  getNetWorth,
  getTapReward,
  getTapUpgradeCost,
  syncEmpireProgression,
} from './selectors';
import { advanceSimulationTo } from './simulation';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from './txHelpers';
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

export function createInitialGameState(
  seed: number,
  nowMs: TimestampMs,
  bossName: string = 'Boss',
): GameState {
  const cleanName = bossName.trim() || 'Boss';
  const tapLevel = 1;
  const baseStreams = createDomainRngStreams(seed);
  const [initialMarket, nextMarketRng] = createInitialMarketState(baseStreams.market, nowMs);
  const rngStreams = {
    ...baseStreams,
    market: nextMarketRng,
  };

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
      nextTxSeq: 1,
    },
    businesses: [],
    holdings: [],
    ecosystemLinks: [],
    empireProgression: createInitialEmpireProgression(nowMs),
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
      trendingGameGenre: 'rpg',
      lastUpdatedAtMs: nowMs,
    },
    newsFeed: [],
    pendingCrisis: null,
    lastEventSpawnAtMs: nowMs,
    lastCrisisAtMs: nowMs,
    residence: createInitialResidenceState(),
    rng: rngStreams.gameplay,
    rngStreams,
    clockMeta: createInitialClockMeta(nowMs),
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

  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
        nextTxSeq,
      },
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
  const syncedState = syncEmpireProgression(state, nowMs);
  if (syncedState.businesses.length >= getMaxBusinessSlots(syncedState)) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const adapter = SECTOR_ENGINE_REGISTRY[sectorId];
  const trimmedName = customName?.trim();
  const businessName = trimmedName && trimmedName.length > 0 ? trimmedName : sectorId;
  const { cost, base: businessBase } = adapter.buildInitialEntityBase(businessName, nowMs);

  if (!gteMoney(syncedState.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [bizId, rngAfterId] = generateDeterministicId(
    getDomainRng(syncedState, 'gameplay'),
    'biz',
    nowMs,
  );
  const newBusiness: BusinessEntity = { id: bizId, ...businessBase };

  const nextBalance = subMoney(syncedState.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    syncedState.profile.nextTxSeq,
    'business_purchase',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    newBusiness.id,
  );

  const purchasedState = syncEmpireProgression(
    {
      ...syncedState,
      profile: {
        ...syncedState.profile,
        balance: nextBalance,
        nextTxSeq,
      },
      businesses: [...syncedState.businesses, newBusiness],
      ...withDomainRng(syncedState, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(syncedState.lastTickAtMs, nowMs),
    },
    nowMs,
  );

  return {
    ok: true,
    business: newBusiness,
    transaction,
    cost,
    state: purchasedState,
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'business_sale',
    resaleValue,
    nextBalance,
    nowMs,
    businessId,
  );
  const detached = detachBusinessFromCorporateStructures(
    state.holdings,
    state.ecosystemLinks,
    businessId,
  );

  const soldState = syncEmpireProgression(
    {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.filter((b) => b.id !== businessId),
      holdings: detached.holdings,
      ecosystemLinks: detached.ecosystemLinks,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
    nowMs,
  );

  return {
    ok: true,
    resaleValue,
    transaction,
    state: soldState,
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedFacilities: [...state.ownedFacilities, facilityId],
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
  if (state.ownedItems.some((item) => item.itemId === spec.id)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const requiredFacility: FacilityId =
    spec.category === 'car' ? 'garage' : spec.category === 'aircraft' ? 'hangar' : 'harbor';
  if (!state.ownedFacilities.includes(requiredFacility)) {
    return { ok: false, reason: 'facility_required', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [ownedId, rngAfterItem] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    'item',
    nowMs,
  );
  const owned: OwnedItemRecord = {
    id: ownedId,
    itemId: spec.id,
    category: spec.category,
    purchasePrice: spec.price,
    purchasedAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedItems: [...state.ownedItems, owned],
      ...withDomainRng(state, 'gameplay', rngAfterItem),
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedItems: state.ownedItems.filter((i) => i.id !== ownedItemId),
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedCollectionIds: [...state.ownedCollectionIds, spec.id],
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
 * Advances unified chronological simulation (income settlement, market ticks,
 * macro cycles, market events, and executive crises) across [lastTickAtMs, nowMs].
 */
export function settleTimeElapsed(
  state: GameState,
  nowMs: TimestampMs,
): {
  readonly state: GameState;
  readonly summary: OfflineSettlementSummary;
  readonly transaction?: TransactionRecord;
} {
  return advanceSimulationTo(state, nowMs);
}
