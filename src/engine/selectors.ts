import {
  CHARTER_AIRLINE_CONFIG,
  IT_CONFIG,
  SHOP_SUBTYPES,
  TAXI_CAR_CATALOG,
  TAXI_CONFIG,
  type ShopPricingMode,
  type ShopSubtypeId,
} from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import { FORBS_NPCS } from '@/config/forbs';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
  findVehicleSpec,
} from '@/config/items';
import {
  findRealEstateSpec,
  findStockSpec,
} from '@/config/markets';

import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import type {
  BusinessEntity,
  EconomicCyclePhase,
  EconomySnapshot,
  GameState,
  GrowthStrategy,
  OwnedItemRecord,
  OwnedProperty,
  TimestampMs,
} from './types';

const CYCLE_REVENUE_MULTIPLIERS: Readonly<Record<EconomicCyclePhase, string>> = {
  expansion: '1.05',
  peak: '1.12',
  contraction: '0.88',
  recovery: '1.00',
};

const STRATEGY_REVENUE_MULTIPLIERS: Readonly<Record<GrowthStrategy, string>> = {
  conservative: '0.95',
  balanced: '1.00',
  aggressive: '1.08',
};

const STRATEGY_EXPENSE_MULTIPLIERS: Readonly<Record<GrowthStrategy, string>> = {
  conservative: '0.90',
  balanced: '1.00',
  aggressive: '1.12',
};

const SHOP_PRICING_MULTIPLIERS: Readonly<Record<ShopPricingMode, { revenue: string; expense: string }>> = {
  low: { revenue: '0.92', expense: '0.95' },
  balanced: { revenue: '1.00', expense: '1.00' },
  high: { revenue: '1.16', expense: '1.08' },
};

export interface BusinessHourlyNumbers {
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
}

export function getCycleRevenueMultiplier(phase: EconomicCyclePhase): string {
  return CYCLE_REVENUE_MULTIPLIERS[phase];
}

export function getTapReward(tapLevel: number): MoneyString {
  const safeLevel = Math.max(1, Math.floor(tapLevel));
  const early = ECONOMY_CONFIG.EARLY_TAP_LEVELS;
  if (safeLevel <= early.length) {
    return early[safeLevel - 1]!.reward;
  }
  const anchor = toDecimal(early[early.length - 1]!.reward);
  const growth = toDecimal(ECONOMY_CONFIG.TAP_REWARD_LATE_MULTIPLIER);
  return toMoneyString(anchor.times(growth.pow(safeLevel - early.length)));
}

export function getTapUpgradeCost(tapLevel: number): MoneyString {
  const safeLevel = Math.max(1, Math.floor(tapLevel));
  const early = ECONOMY_CONFIG.EARLY_TAP_LEVELS;
  if (safeLevel <= early.length) {
    return early[safeLevel - 1]!.nextLevelCost;
  }
  const anchor = toDecimal(early[early.length - 1]!.nextLevelCost);
  const growth = toDecimal(ECONOMY_CONFIG.TAP_COST_LATE_MULTIPLIER);
  return toMoneyString(anchor.times(growth.pow(safeLevel - early.length)));
}

export function getTaxiSlotExpansionCost(business: BusinessEntity): MoneyString {
  const slots = business.taxiState?.fleetSlots ?? TAXI_CONFIG.INITIAL_FLEET_SLOTS;
  const expansionsDone = Math.max(
    0,
    Math.floor((slots - TAXI_CONFIG.INITIAL_FLEET_SLOTS) / TAXI_CONFIG.SLOTS_PER_EXPANSION),
  );
  const base = toDecimal(TAXI_CONFIG.SLOT_EXPANSION_BASE_COST);
  const mult = toDecimal(TAXI_CONFIG.SLOT_EXPANSION_COST_MULTIPLIER);
  return toMoneyString(base.times(mult.pow(expansionsDone)));
}

export function getBusinessUpgradeCost(business: BusinessEntity): MoneyString | null {
  if (business.sectorId === 'shop') {
    const subtypeId = (business.subtypeId as ShopSubtypeId | undefined) ?? 'local_shop';
    const spec = SHOP_SUBTYPES[subtypeId] ?? SHOP_SUBTYPES.local_shop;
    if (business.level >= spec.maxLevel) {
      return null;
    }
    const base = toDecimal(spec.upgradeBaseCost);
    const rate = toDecimal(spec.upgradeCostRate);
    return toMoneyString(base.times(rate.pow(business.level - 1)));
  }

  if (business.sectorId === 'charter_airline') {
    if (business.level >= CHARTER_AIRLINE_CONFIG.MAX_LEVEL) {
      return null;
    }
    const base = toDecimal(CHARTER_AIRLINE_CONFIG.UPGRADE_BASE_COST);
    const rate = toDecimal(CHARTER_AIRLINE_CONFIG.UPGRADE_COST_RATE);
    return toMoneyString(base.times(rate.pow(business.level - 1)));
  }

  return null;
}

function resolveRawBusinessBaseline(
  business: BusinessEntity,
  ownedItems: readonly OwnedItemRecord[],
): {
  readonly rawRevenue: InstanceType<typeof MoneyDecimal>;
  readonly rawExpense: InstanceType<typeof MoneyDecimal>;
} {
  if (business.sectorId === 'shop') {
    const mode = business.shopPricingMode ?? 'balanced';
    const mult = SHOP_PRICING_MULTIPLIERS[mode];
    return {
      rawRevenue: toDecimal(business.baseHourlyRevenue).times(toDecimal(mult.revenue)),
      rawExpense: toDecimal(business.baseHourlyExpense).times(toDecimal(mult.expense)),
    };
  }

  if (business.sectorId === 'taxi') {
    const taxi = business.taxiState;
    if (!taxi || taxi.cars.length === 0) {
      return { rawRevenue: toDecimal(0), rawExpense: toDecimal(0) };
    }
    const fareMult = TAXI_CONFIG.FARE_MULTIPLIERS[taxi.fareMode];
    let rev = toDecimal(0);
    let exp = toDecimal(0);
    for (const car of taxi.cars) {
      const model = TAXI_CAR_CATALOG.find((m) => m.id === car.modelId);
      if (model) {
        rev = rev.plus(toDecimal(model.hourlyRevenue));
        exp = exp.plus(toDecimal(model.hourlyExpense));
      }
    }
    return {
      rawRevenue: rev.times(toDecimal(fareMult.revenue)),
      rawExpense: exp.times(toDecimal(fareMult.expense)),
    };
  }

  if (business.sectorId === 'it_company') {
    const it = business.itState;
    if (!it) {
      return { rawRevenue: toDecimal(0), rawExpense: toDecimal(0) };
    }
    const devSalaries = toDecimal(IT_CONFIG.STAFF.developer.hourlySalary).times(it.developers);
    const desSalaries = toDecimal(IT_CONFIG.STAFF.designer.hourlySalary).times(it.designers);
    return {
      rawRevenue: toDecimal(0),
      rawExpense: devSalaries.plus(desSalaries),
    };
  }

  if (business.sectorId === 'charter_airline') {
    let aircraftRev = toDecimal(0);
    for (const owned of ownedItems) {
      if (owned.category === 'aircraft') {
        const spec = findVehicleSpec(owned.itemId);
        if (spec) {
          aircraftRev = aircraftRev.plus(toDecimal(spec.charterHourlyRevenue));
        }
      }
    }
    const levelBoost = toDecimal(1).plus(
      toDecimal(CHARTER_AIRLINE_CONFIG.REVENUE_BOOST_PER_LEVEL).times(business.level - 1),
    );
    return {
      rawRevenue: aircraftRev.times(levelBoost),
      rawExpense: toDecimal(CHARTER_AIRLINE_CONFIG.BASE_HOURLY_OVERHEAD),
    };
  }

  return {
    rawRevenue: toDecimal(business.baseHourlyRevenue),
    rawExpense: toDecimal(business.baseHourlyExpense),
  };
}

/**
 * Computes exact Decimal hourly net profit without 2-decimal truncation so
 * analytical multi-hour or 1-second integrations remain drift-free.
 */
export function computeBusinessHourlyExact(
  business: BusinessEntity,
  economy: EconomySnapshot,
  atMs: TimestampMs = economy.lastUpdatedAtMs,
  ownedItems: readonly OwnedItemRecord[] = [],
): {
  readonly revenue: InstanceType<typeof MoneyDecimal>;
  readonly expense: InstanceType<typeof MoneyDecimal>;
  readonly net: InstanceType<typeof MoneyDecimal>;
} {
  const { rawRevenue, rawExpense } = resolveRawBusinessBaseline(business, ownedItems);

  const cycleMult = toDecimal(CYCLE_REVENUE_MULTIPLIERS[economy.cyclePhase]);
  const sectorMult = toDecimal(economy.sectorMultipliers[business.sectorId] ?? 1);
  const strategyRevMult = toDecimal(STRATEGY_REVENUE_MULTIPLIERS[business.strategy]);
  const strategyExpMult = toDecimal(STRATEGY_EXPENSE_MULTIPLIERS[business.strategy]);
  const laborMult = toDecimal(economy.laborCostIndex);
  const inflationMult = toDecimal(1).plus(toDecimal(economy.inflationRateAnnual).times('0.5'));

  let eventRevMult = toDecimal(1);
  let eventExpMult = toDecimal(1);

  for (const ev of economy.activeEvents) {
    if (atMs >= ev.startsAtMs && atMs < ev.endsAtMs && ev.affectedSectors.includes(business.sectorId)) {
      eventRevMult = eventRevMult.times(toDecimal(ev.revenueMultiplier));
      eventExpMult = eventExpMult.times(toDecimal(ev.expenseMultiplier));
    }
  }

  const revenue = rawRevenue
    .times(cycleMult)
    .times(sectorMult)
    .times(strategyRevMult)
    .times(eventRevMult);

  const expense = rawExpense
    .times(laborMult)
    .times(inflationMult)
    .times(strategyExpMult)
    .times(eventExpMult);

  return {
    revenue,
    expense,
    net: revenue.minus(expense),
  };
}

export function getBusinessHourlyNumbers(
  business: BusinessEntity,
  economy: EconomySnapshot,
  atMs: TimestampMs = economy.lastUpdatedAtMs,
  ownedItems: readonly OwnedItemRecord[] = [],
): BusinessHourlyNumbers {
  const exact = computeBusinessHourlyExact(business, economy, atMs, ownedItems);
  const hourlyRevenue = toMoneyString(exact.revenue);
  const hourlyExpense = toMoneyString(exact.expense);
  const hourlyNetProfit = subMoney(hourlyRevenue, hourlyExpense);

  return {
    hourlyRevenue,
    hourlyExpense,
    hourlyNetProfit,
  };
}

export interface PropertyMetrics {
  readonly currentValue: MoneyString;
  readonly hourlyRent: MoneyString;
  readonly nextUpgradeCost: MoneyString | null;
  readonly resaleValue: MoneyString;
}

export function getPropertyCurrentMetrics(owned: OwnedProperty): PropertyMetrics | null {
  const spec = findRealEstateSpec(owned.propertyId);
  if (!spec) {
    return null;
  }
  const boost = toDecimal(1).plus(
    toDecimal(spec.rentBoostPerUpgrade).times(owned.upgradeLevel),
  );
  const hourlyRent = toMoneyString(toDecimal(spec.baseHourlyRent).times(boost));
  const nextUpgradeCost =
    owned.upgradeLevel >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES
      ? null
      : toMoneyString(
          toDecimal(spec.price)
            .times(toDecimal(spec.upgradeCostRatio))
            .times(owned.upgradeLevel + 1),
        );
  const resaleValue = toMoneyString(
    toDecimal(owned.investedTotal).times(toDecimal(ECONOMY_CONFIG.REAL_ESTATE_RESALE_FACTOR)),
  );
  return {
    currentValue: owned.investedTotal,
    hourlyRent,
    nextUpgradeCost,
    resaleValue,
  };
}

export function computeStockHourlyDividendsExact(
  state: GameState,
): InstanceType<typeof MoneyDecimal> {
  let total = toDecimal(0);
  for (const holding of state.stockHoldings) {
    const spec = findStockSpec(holding.stockId);
    const priceState = state.market.stocks[holding.stockId];
    if (!spec || !priceState) continue;
    const positionValue = toDecimal(priceState.currentPrice).times(holding.shares);
    total = total.plus(positionValue.times(toDecimal(spec.dividendHourlyRate)));
  }
  return total;
}

export function computeRealEstateHourlyRentExact(
  state: GameState,
): InstanceType<typeof MoneyDecimal> {
  let total = toDecimal(0);
  for (const owned of state.ownedProperties) {
    const spec = findRealEstateSpec(owned.propertyId);
    if (!spec) continue;
    const boost = toDecimal(1).plus(
      toDecimal(spec.rentBoostPerUpgrade).times(owned.upgradeLevel),
    );
    total = total.plus(toDecimal(spec.baseHourlyRent).times(boost));
  }
  return total;
}

export function getBusinessesHourlyNetProfit(
  state: GameState,
  atMs: TimestampMs = state.lastTickAtMs,
): MoneyString {
  let total = toDecimal(0);
  for (const business of state.businesses) {
    const exact = computeBusinessHourlyExact(business, state.economy, atMs, state.ownedItems);
    total = total.plus(exact.net);
  }
  return toMoneyString(total);
}

export function getTotalHourlyNetProfit(
  state: GameState,
  atMs: TimestampMs = state.lastTickAtMs,
): MoneyString {
  let total = toDecimal(0);
  for (const business of state.businesses) {
    const exact = computeBusinessHourlyExact(business, state.economy, atMs, state.ownedItems);
    total = total.plus(exact.net);
  }
  total = total.plus(computeStockHourlyDividendsExact(state));
  total = total.plus(computeRealEstateHourlyRentExact(state));
  return toMoneyString(total);
}

export interface StockPortfolioSummary {
  readonly totalValue: MoneyString;
  readonly totalCostBasis: MoneyString;
  readonly unrealizedPnL: MoneyString;
  readonly unrealizedPnLPct: number;
  readonly hourlyDividends: MoneyString;
  readonly controlledCompaniesCount: number;
}

export function getStockPortfolioSummary(state: GameState): StockPortfolioSummary {
  let valueDec = toDecimal(0);
  let basisDec = toDecimal(0);
  let controlled = 0;

  for (const holding of state.stockHoldings) {
    const spec = findStockSpec(holding.stockId);
    const priceState = state.market.stocks[holding.stockId];
    if (!spec || !priceState) continue;
    valueDec = valueDec.plus(toDecimal(priceState.currentPrice).times(holding.shares));
    basisDec = basisDec.plus(toDecimal(holding.averageBuyPrice).times(holding.shares));
    if (holding.shares >= spec.totalShares) {
      controlled += 1;
    }
  }

  const pnlDec = valueDec.minus(basisDec);
  const pnlPct = basisDec.greaterThan(0)
    ? pnlDec.dividedBy(basisDec).times(100).toNumber()
    : 0;

  return {
    totalValue: toMoneyString(valueDec),
    totalCostBasis: toMoneyString(basisDec),
    unrealizedPnL: toMoneyString(pnlDec),
    unrealizedPnLPct: Number.isFinite(pnlPct) ? pnlPct : 0,
    hourlyDividends: toMoneyString(computeStockHourlyDividendsExact(state)),
    controlledCompaniesCount: controlled,
  };
}

export interface RealEstateSummary {
  readonly totalValue: MoneyString;
  readonly totalHourlyRent: MoneyString;
  readonly ownedCount: number;
}

export function getRealEstateSummary(state: GameState): RealEstateSummary {
  let value = ZERO_MONEY;
  for (const prop of state.ownedProperties) {
    value = addMoney(value, prop.investedTotal);
  }
  return {
    totalValue: value,
    totalHourlyRent: toMoneyString(computeRealEstateHourlyRentExact(state)),
    ownedCount: state.ownedProperties.length,
  };
}

export interface CryptoPortfolioSummary {
  readonly totalValue: MoneyString;
  readonly totalCostBasis: MoneyString;
  readonly unrealizedPnL: MoneyString;
  readonly unrealizedPnLPct: number;
}

export function getCryptoPortfolioSummary(state: GameState): CryptoPortfolioSummary {
  let valueDec = toDecimal(0);
  let basisDec = toDecimal(0);

  for (const holding of state.cryptoHoldings) {
    const priceState = state.market.crypto[holding.cryptoId];
    if (!priceState) continue;
    valueDec = valueDec.plus(toDecimal(priceState.currentPrice).times(toDecimal(holding.quantity)));
    basisDec = basisDec.plus(toDecimal(holding.totalCostBasis));
  }

  const pnlDec = valueDec.minus(basisDec);
  const pnlPct = basisDec.greaterThan(0)
    ? pnlDec.dividedBy(basisDec).times(100).toNumber()
    : 0;

  return {
    totalValue: toMoneyString(valueDec),
    totalCostBasis: toMoneyString(basisDec),
    unrealizedPnL: toMoneyString(pnlDec),
    unrealizedPnLPct: Number.isFinite(pnlPct) ? pnlPct : 0,
  };
}

export function getTotalBusinessesValuation(state: GameState): MoneyString {
  let total = ZERO_MONEY;
  for (const business of state.businesses) {
    total = addMoney(total, business.valuation);
  }
  return total;
}

export function getTotalDebt(state: GameState): MoneyString {
  let total = ZERO_MONEY;
  for (const business of state.businesses) {
    total = addMoney(total, business.debt);
  }
  return total;
}

export function getTransportValue(state: GameState): MoneyString {
  let total = ZERO_MONEY;
  for (const item of state.ownedItems) {
    total = addMoney(total, item.purchasePrice);
  }
  for (const facilityId of state.ownedFacilities) {
    total = addMoney(total, FACILITIES_CATALOG[facilityId].cost);
  }
  return total;
}

export function getCollectionsValue(state: GameState): MoneyString {
  let total = ZERO_MONEY;
  for (const itemId of state.ownedCollectionIds) {
    const spec = findCollectionItemSpec(itemId);
    if (spec) {
      total = addMoney(total, spec.price);
    }
  }
  return total;
}

export interface FortuneBreakdown {
  readonly balance: MoneyString;
  readonly businesses: MoneyString;
  readonly stocks: MoneyString;
  readonly realEstate: MoneyString;
  readonly transport: MoneyString;
  readonly collections: MoneyString;
  readonly crypto: MoneyString;
  readonly residence: MoneyString;
  readonly totalFortune: MoneyString;
}

export function getFortuneBreakdown(state: GameState): FortuneBreakdown {
  const balance = state.profile.balance;
  const businesses = subMoney(getTotalBusinessesValuation(state), getTotalDebt(state));
  const transport = getTransportValue(state);
  const collections = getCollectionsValue(state);
  const stocks = getStockPortfolioSummary(state).totalValue;
  const realEstate = getRealEstateSummary(state).totalValue;
  const crypto = getCryptoPortfolioSummary(state).totalValue;
  const residence = ZERO_MONEY;

  const totalFortune = addMoney(
    addMoney(addMoney(balance, businesses), addMoney(transport, collections)),
    addMoney(addMoney(stocks, realEstate), crypto),
  );

  return {
    balance,
    businesses,
    stocks,
    realEstate,
    transport,
    collections,
    crypto,
    residence,
    totalFortune,
  };
}

export function getNetWorth(state: GameState): MoneyString {
  return getFortuneBreakdown(state).totalFortune;
}

export interface ForbsEntry {
  readonly id: string;
  readonly name: string;
  readonly industryKey: string;
  readonly fortune: MoneyString;
  readonly isPlayer: boolean;
  readonly rank: number;
}

export function getForbsLeaderboard(state: GameState): {
  readonly entries: readonly ForbsEntry[];
  readonly playerRank: number;
} {
  const playerFortune = getNetWorth(state);
  const combined = [
    ...FORBS_NPCS.map((npc) => ({
      id: npc.id,
      name: npc.name,
      industryKey: npc.industryKey,
      fortune: npc.fortune,
      isPlayer: false,
    })),
    {
      id: 'player',
      name: state.profile.bossName,
      industryKey: 'forbs.industries.playerEmpire',
      fortune: playerFortune,
      isPlayer: true,
    },
  ];

  combined.sort((a, b) => {
    const da = toDecimal(a.fortune);
    const db = toDecimal(b.fortune);
    if (db.greaterThan(da)) return 1;
    if (da.greaterThan(db)) return -1;
    return a.isPlayer ? -1 : 1;
  });

  let playerRank = combined.length;
  const entries: ForbsEntry[] = combined.map((item, idx) => {
    const rank = idx + 1;
    if (item.isPlayer) {
      playerRank = rank;
    }
    return { ...item, rank };
  });

  return { entries, playerRank };
}
