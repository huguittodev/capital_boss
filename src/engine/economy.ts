import {
  CHARTER_AIRLINE_CONFIG,
  IT_CONFIG,
  IT_PROJECT_CATALOG,
  SHOP_SUBTYPES,
  TAXI_CAR_CATALOG,
  TAXI_CONFIG,
  type ItStaffRole,
  type ShopPricingMode,
  type ShopSubtypeId,
  type TaxiFareMode,
} from '@/config/businesses';
import { findBankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
  findVehicleSpec,
} from '@/config/items';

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
import { createRngState, nextInt } from './prng';
import type { SeededRngState } from './prng';
import {
  computeBusinessHourlyExact,
  getBusinessUpgradeCost,
  getNetWorth,
  getTapReward,
  getTapUpgradeCost,
  getTaxiSlotExpansionCost,
} from './selectors';
import {
  SAVE_SCHEMA_VERSION,
  type BankCardId,
  type BusinessEntity,
  type EngineResult,
  type FacilityId,
  type GameState,
  type OfflineSettlementSummary,
  type OwnedItemRecord,
  type SectorId,
  type TimestampMs,
  type TransactionRecord,
  type TransactionType,
} from './types';

const MS_PER_HOUR = 3_600_000;

function generateDeterministicId(
  rng: SeededRngState,
  prefix: string,
  nowMs: TimestampMs,
): readonly [string, SeededRngState] {
  const [suffix, nextRng] = nextInt(rng, 100000, 999999);
  return [`${prefix}-${nowMs}-${suffix}-${nextRng.calls}`, nextRng] as const;
}

function createTransaction(
  rng: SeededRngState,
  type: TransactionType,
  amount: MoneyString,
  balanceAfter: MoneyString,
  nowMs: TimestampMs,
  referenceId?: string,
): readonly [TransactionRecord, SeededRngState] {
  const [id, nextRng] = generateDeterministicId(rng, 'tx', nowMs);
  return [
    {
      id,
      type,
      amount,
      balanceAfter,
      referenceId,
      createdAtMs: nowMs,
    },
    nextRng,
  ] as const;
}

export function createInitialGameState(
  seed: number,
  nowMs: TimestampMs,
  bossName: string = 'Boss',
): GameState {
  const cleanName = bossName.trim() || 'Boss';
  const tapLevel = 1;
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
    economy: {
      cyclePhase: 'recovery',
      inflationRateAnnual: 0.02,
      interestRateAnnual: 0.04,
      laborCostIndex: 1.0,
      sectorMultipliers: {},
      activeEvents: [],
      lastUpdatedAtMs: nowMs,
    },
    rng: createRngState(seed),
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
  sectorId: SectorId,
  customName: string | undefined,
  nowMs: TimestampMs,
  subtypeId?: ShopSubtypeId,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  if (state.businesses.length >= ECONOMY_CONFIG.MAX_BUSINESS_SLOTS) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const trimmedName = customName?.trim();
  const businessName = trimmedName && trimmedName.length > 0 ? trimmedName : sectorId;

  let cost: MoneyString;
  let businessBase: Omit<BusinessEntity, 'id'>;

  if (sectorId === 'shop') {
    const resolvedSubtype: ShopSubtypeId =
      subtypeId && SHOP_SUBTYPES[subtypeId] ? subtypeId : 'local_shop';
    const spec = SHOP_SUBTYPES[resolvedSubtype];
    cost = spec.openingCost;
    businessBase = {
      name: businessName,
      sectorId: 'shop',
      subtypeId: resolvedSubtype,
      level: 1,
      employees: spec.initialEmployees,
      initialCapital: cost,
      baseHourlyRevenue: spec.baseHourlyRevenue,
      baseHourlyExpense: spec.baseHourlyExpense,
      reputation: 50,
      marketShare: 0.01,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      shopPricingMode: 'balanced',
      createdAtMs: nowMs,
    };
  } else if (sectorId === 'taxi') {
    cost = TAXI_CONFIG.OPENING_COST;
    businessBase = {
      name: businessName,
      sectorId: 'taxi',
      level: 1,
      employees: 0,
      initialCapital: cost,
      baseHourlyRevenue: ZERO_MONEY,
      baseHourlyExpense: ZERO_MONEY,
      reputation: 50,
      marketShare: 0.01,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      taxiState: {
        fleetSlots: TAXI_CONFIG.INITIAL_FLEET_SLOTS,
        cars: [],
        fareMode: 'standard',
      },
      createdAtMs: nowMs,
    };
  } else if (sectorId === 'it_company') {
    cost = IT_CONFIG.OPENING_COST;
    businessBase = {
      name: businessName,
      sectorId: 'it_company',
      level: 1,
      employees: 0,
      initialCapital: cost,
      baseHourlyRevenue: ZERO_MONEY,
      baseHourlyExpense: ZERO_MONEY,
      reputation: 50,
      marketShare: 0.01,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      itState: {
        developers: 0,
        designers: 0,
        activeProject: null,
        completedProjectsCount: 0,
      },
      createdAtMs: nowMs,
    };
  } else if (sectorId === 'charter_airline') {
    if (!state.ownedFacilities.includes('hangar')) {
      return { ok: false, reason: 'facility_required', state };
    }
    cost = CHARTER_AIRLINE_CONFIG.OPENING_COST;
    businessBase = {
      name: businessName,
      sectorId: 'charter_airline',
      level: 1,
      employees: 8,
      initialCapital: cost,
      baseHourlyRevenue: ZERO_MONEY,
      baseHourlyExpense: CHARTER_AIRLINE_CONFIG.BASE_HOURLY_OVERHEAD,
      reputation: 55,
      marketShare: 0.02,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      createdAtMs: nowMs,
    };
  } else {
    return { ok: false, reason: 'unknown_sector', state };
  }

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [bizId, rngAfterBiz] = generateDeterministicId(state.rng, `biz-${sectorId}`, nowMs);
  const business: BusinessEntity = { id: bizId, ...businessBase };

  const nextBalance = subMoney(state.profile.balance, cost);
  const negativeAmount = subMoney(ZERO_MONEY, cost);

  const [transaction, nextRng] = createTransaction(
    rngAfterBiz,
    'business_purchase',
    negativeAmount,
    nextBalance,
    nowMs,
    business.id,
  );

  return {
    ok: true,
    business,
    transaction,
    cost,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
      },
      businesses: [...state.businesses, business],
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
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const current = state.businesses[index];
  if (!current || (current.sectorId !== 'shop' && current.sectorId !== 'charter_airline')) {
    return { ok: false, reason: 'unknown_sector', state };
  }

  const cost = getBusinessUpgradeCost(current);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextLevel = current.level + 1;
  let nextRevenue = current.baseHourlyRevenue;
  let nextExpense = current.baseHourlyExpense;
  let nextEmployees = current.employees;

  if (current.sectorId === 'shop') {
    const subtypeId = (current.subtypeId as ShopSubtypeId | undefined) ?? 'local_shop';
    const spec = SHOP_SUBTYPES[subtypeId] ?? SHOP_SUBTYPES.local_shop;
    nextRevenue = toMoneyString(
      toDecimal(current.baseHourlyRevenue).times(toDecimal(spec.revenueGrowthRate)),
    );
    nextExpense = toMoneyString(
      toDecimal(current.baseHourlyExpense).times(toDecimal(spec.expenseGrowthRate)),
    );
    nextEmployees += 2;
  } else {
    nextEmployees += 4;
  }

  const valuationGain = toMoneyString(toDecimal(cost).times('0.85'));
  const updatedBusiness: BusinessEntity = {
    ...current,
    level: nextLevel,
    employees: nextEmployees,
    baseHourlyRevenue: nextRevenue,
    baseHourlyExpense: nextExpense,
    valuation: addMoney(current.valuation, valuationGain),
    reputation: Math.min(100, current.reputation + 1),
  };

  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updatedBusiness;

  const nextBalance = subMoney(state.profile.balance, cost);
  const negativeAmount = subMoney(ZERO_MONEY, cost);

  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_upgrade',
    negativeAmount,
    nextBalance,
    nowMs,
    updatedBusiness.id,
  );

  return {
    ok: true,
    business: updatedBusiness,
    transaction,
    cost,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
      },
      businesses: nextBusinesses,
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function setShopPricingMode(
  state: GameState,
  businessId: string,
  mode: ShopPricingMode,
): EngineResult<{ readonly business: BusinessEntity }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'shop') {
    return { ok: false, reason: 'unknown_sector', state };
  }
  const updated: BusinessEntity = { ...current, shopPricingMode: mode };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updated;
  return { ok: true, business: updated, state: { ...state, businesses: nextBusinesses } };
}

export function buyTaxiCar(
  state: GameState,
  businessId: string,
  carModelId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity; readonly transaction: TransactionRecord }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'taxi' || !current.taxiState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  if (current.taxiState.cars.length >= current.taxiState.fleetSlots) {
    return { ok: false, reason: 'max_slots_reached', state };
  }
  const model = TAXI_CAR_CATALOG.find((m) => m.id === carModelId);
  if (!model) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!gteMoney(state.profile.balance, model.cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [carId, rngAfterCar] = generateDeterministicId(state.rng, 'cab', nowMs);
  const nextBalance = subMoney(state.profile.balance, model.cost);
  const updatedBusiness: BusinessEntity = {
    ...current,
    employees: current.taxiState.cars.length + 1,
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(model.cost).times('0.85'))),
    taxiState: {
      ...current.taxiState,
      cars: [...current.taxiState.cars, { id: carId, modelId: model.id }],
    },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updatedBusiness;

  const [transaction, nextRng] = createTransaction(
    rngAfterCar,
    'business_upgrade',
    subMoney(ZERO_MONEY, model.cost),
    nextBalance,
    nowMs,
    updatedBusiness.id,
  );

  return {
    ok: true,
    business: updatedBusiness,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: nextBusinesses,
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellTaxiCar(
  state: GameState,
  businessId: string,
  carInstanceId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity; readonly transaction: TransactionRecord }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'taxi' || !current.taxiState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  const car = current.taxiState.cars.find((c) => c.id === carInstanceId);
  if (!car) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const model = TAXI_CAR_CATALOG.find((m) => m.id === car.modelId);
  const refund = model
    ? toMoneyString(toDecimal(model.cost).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)))
    : ZERO_MONEY;

  const nextCars = current.taxiState.cars.filter((c) => c.id !== carInstanceId);
  const updatedBusiness: BusinessEntity = {
    ...current,
    employees: nextCars.length,
    valuation: subMoney(current.valuation, refund),
    taxiState: { ...current.taxiState, cars: nextCars },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updatedBusiness;

  const nextBalance = addMoney(state.profile.balance, refund);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'item_sale',
    refund,
    nextBalance,
    nowMs,
    car.id,
  );

  return {
    ok: true,
    business: updatedBusiness,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: nextBusinesses,
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function expandTaxiSlots(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity; readonly transaction: TransactionRecord }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'taxi' || !current.taxiState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  const cost = getTaxiSlotExpansionCost(current);
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const updatedBusiness: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(cost).times('0.80'))),
    taxiState: {
      ...current.taxiState,
      fleetSlots: current.taxiState.fleetSlots + TAXI_CONFIG.SLOTS_PER_EXPANSION,
    },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updatedBusiness;

  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    updatedBusiness.id,
  );

  return {
    ok: true,
    business: updatedBusiness,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: nextBusinesses,
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function setTaxiFareMode(
  state: GameState,
  businessId: string,
  fareMode: TaxiFareMode,
): EngineResult<{ readonly business: BusinessEntity }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'taxi' || !current.taxiState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  const updated: BusinessEntity = {
    ...current,
    taxiState: { ...current.taxiState, fareMode },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updated;
  return { ok: true, business: updated, state: { ...state, businesses: nextBusinesses } };
}

export function hireItStaff(
  state: GameState,
  businessId: string,
  role: ItStaffRole,
  nowMs: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity; readonly transaction: TransactionRecord }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'it_company' || !current.itState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  const cost = IT_CONFIG.STAFF[role].hireCost;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextDevs = current.itState.developers + (role === 'developer' ? 1 : 0);
  const nextDes = current.itState.designers + (role === 'designer' ? 1 : 0);
  const updated: BusinessEntity = {
    ...current,
    employees: nextDevs + nextDes,
    itState: {
      ...current.itState,
      developers: nextDevs,
      designers: nextDes,
    },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updated;

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    updated.id,
  );

  return {
    ok: true,
    business: updated,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: nextBusinesses,
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function fireItStaff(
  state: GameState,
  businessId: string,
  role: ItStaffRole,
): EngineResult<{ readonly business: BusinessEntity }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'it_company' || !current.itState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  if (role === 'developer' && current.itState.developers <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (role === 'designer' && current.itState.designers <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const nextDevs = current.itState.developers - (role === 'developer' ? 1 : 0);
  const nextDes = current.itState.designers - (role === 'designer' ? 1 : 0);
  const updated: BusinessEntity = {
    ...current,
    employees: nextDevs + nextDes,
    itState: {
      ...current.itState,
      developers: nextDevs,
      designers: nextDes,
    },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updated;

  return { ok: true, business: updated, state: { ...state, businesses: nextBusinesses } };
}

export function startItProject(
  state: GameState,
  businessId: string,
  projectId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity; readonly transaction: TransactionRecord }> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'it_company' || !current.itState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  if (current.itState.activeProject !== null) {
    return { ok: false, reason: 'project_in_progress', state };
  }
  const spec = IT_PROJECT_CATALOG.find((p) => p.id === projectId);
  if (!spec) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (
    current.itState.developers < spec.minDevelopers ||
    current.itState.designers < spec.minDesigners
  ) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  if (!gteMoney(state.profile.balance, spec.budgetCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.budgetCost);
  const updated: BusinessEntity = {
    ...current,
    itState: {
      ...current.itState,
      activeProject: {
        projectId: spec.id,
        startedAtMs: nowMs,
        endsAtMs: nowMs + spec.durationSeconds * 1000,
      },
    },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updated;

  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_upgrade',
    subMoney(ZERO_MONEY, spec.budgetCost),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    business: updated,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: nextBusinesses,
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function claimItProject(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly payout: MoneyString;
}> {
  const index = state.businesses.findIndex((b) => b.id === businessId);
  if (index === -1) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const current = state.businesses[index];
  if (!current || current.sectorId !== 'it_company' || !current.itState) {
    return { ok: false, reason: 'unknown_sector', state };
  }
  const active = current.itState.activeProject;
  if (!active || nowMs < active.endsAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }
  const spec = IT_PROJECT_CATALOG.find((p) => p.id === active.projectId);
  if (!spec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const payout = spec.payoutReward;
  const nextBalance = addMoney(state.profile.balance, payout);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, payout);
  const updated: BusinessEntity = {
    ...current,
    level: current.level + 1,
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(payout).times('0.20'))),
    itState: {
      ...current.itState,
      activeProject: null,
      completedProjectsCount: current.itState.completedProjectsCount + 1,
    },
  };
  const nextBusinesses = [...state.businesses];
  nextBusinesses[index] = updated;

  const [transaction, nextRng] = createTransaction(
    state.rng,
    'it_project_payout',
    payout,
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    payout,
    business: updated,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
      },
      businesses: nextBusinesses,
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
 * splitting at active MarketEvent boundaries and carrying sub-cent fractions so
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

  if (cappedElapsedMs <= 0 || state.businesses.length === 0) {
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

  let exactDelta = toDecimal(0);

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    if (segStart === undefined || segEnd === undefined || segEnd <= segStart) {
      continue;
    }

    const elapsedMs = segEnd - segStart;
    let segmentHourlyNet = toDecimal(0);
    for (const business of state.businesses) {
      const hourly = computeBusinessHourlyExact(
        business,
        state.economy,
        segStart,
        state.ownedItems,
      );
      segmentHourlyNet = segmentHourlyNet.plus(hourly.net);
    }
    exactDelta = exactDelta.plus(segmentHourlyNet.times(elapsedMs).dividedBy(MS_PER_HOUR));
  }

  const carry = toDecimal(state.profile.accruedFraction || '0');
  const totalWithCarry = exactDelta.plus(carry);

  // Snap tiny 1e-36 repeating-decimal rounding noise when extracting whole cents,
  // while keeping the exact unrounded difference in accruedFraction for zero long-term drift.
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
