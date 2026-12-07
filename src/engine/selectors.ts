import {
  HOLDING_SYNERGIES,
  type ActiveBusinessSectorId,
  type HoldingSynergySpec,
} from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import { FORBS_NPCS } from '@/config/forbs';
import {
  findNonDestructiveHoldingBlueprint,
  type HoldingBlueprintSpec,
  type HoldingTierBenefitSpec,
} from '@/config/holdings';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
} from '@/config/items';
import {
  ESTATE_CATALOG,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_COMMODITY_CATALOG,
  findVaultCommoditySpec,
} from '@/config/livingEconomy';
import {
  findRealEstateSpec,
  findStockSpec,
} from '@/config/markets';
import { EMPIRE_RANKS_CATALOG } from '@/config/ranks';

import {
  getBusinessEcosystemModifiers,
  getBusinessHoldingPerks,
  getHoldingTierSpec,
  getNextHoldingTierSpec,
} from './corporateGroup';
import {
  getSecurityUpgradeCost,
  getVaultLiquidationFactor,
} from './livingEconomy';
import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import {
  buildNextEmpireProgression,
  computeEmpireRankProgressSummary,
  computeMaxBusinessSlotsFromProgression,
  type EmpireRankProgressSummary,
} from './progression';
import { resolveSectorAdapter } from './sectors';
import type {
  BusinessEntity,
  EconomicCyclePhase,
  EconomySnapshot,
  EcosystemLinkInstance,
  GameState,
  GrowthStrategy,
  HoldingEntity,
  MarketState,
  OwnedProperty,
  ResidenceState,
  SectorId,
  StockHolding,
  TimestampMs,
  VaultAssetId,
} from './types';

const CYCLE_REVENUE_MULTIPLIERS: Readonly<Record<EconomicCyclePhase, string>> = {
  expansion: '1.05',
  peak: '1.12',
  contraction: '0.88',
  recovery: '1.00',
};

const ZERO_DEC = toDecimal(0);
const ONE_DEC = toDecimal(1);
const HALF_DEC = toDecimal('0.5');

const CYCLE_REVENUE_DEC: Readonly<Record<EconomicCyclePhase, InstanceType<typeof MoneyDecimal>>> = {
  expansion: toDecimal('1.05'),
  peak: toDecimal('1.12'),
  contraction: toDecimal('0.88'),
  recovery: toDecimal('1.00'),
};

const STRATEGY_REVENUE_DEC: Readonly<Record<GrowthStrategy, InstanceType<typeof MoneyDecimal>>> = {
  conservative: toDecimal('0.95'),
  balanced: toDecimal('1.00'),
  aggressive: toDecimal('1.08'),
};

const STRATEGY_EXPENSE_DEC: Readonly<Record<GrowthStrategy, InstanceType<typeof MoneyDecimal>>> = {
  conservative: toDecimal('0.90'),
  balanced: toDecimal('1.00'),
  aggressive: toDecimal('1.12'),
};

const NO_MULTIPLIERS = { revenueMultiplier: ONE_DEC, expenseMultiplier: ONE_DEC } as const;

interface BusinessHourlyBatchContext {
  readonly synergyMultBySector: ReadonlyMap<SectorId, InstanceType<typeof MoneyDecimal>>;
}

function buildBusinessHourlyBatchContext(
  allBusinesses: readonly BusinessEntity[],
): BusinessHourlyBatchContext {
  const activeSynergies = getActiveHoldingSynergies(allBusinesses);
  const bonusBySector = new Map<SectorId, InstanceType<typeof MoneyDecimal>>();
  for (let i = 0; i < activeSynergies.length; i += 1) {
    const syn = activeSynergies[i]!;
    const bonusDec = toDecimal(syn.bonusMultiplier);
    for (let j = 0; j < syn.sectors.length; j += 1) {
      const secId = syn.sectors[j]!;
      bonusBySector.set(secId, (bonusBySector.get(secId) ?? ZERO_DEC).plus(bonusDec));
    }
  }
  const synergyMultBySector = new Map<SectorId, InstanceType<typeof MoneyDecimal>>();
  for (const [secId, bonus] of bonusBySector.entries()) {
    synergyMultBySector.set(secId, ONE_DEC.plus(bonus));
  }
  return { synergyMultBySector };
}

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

export function getActiveHoldingSynergies(
  businesses: readonly BusinessEntity[],
): readonly HoldingSynergySpec[] {
  const activeSectors = new Set<SectorId>();
  for (const biz of businesses) {
    if (!biz.mergerId) {
      activeSectors.add(biz.sectorId);
    }
  }
  return HOLDING_SYNERGIES.filter(
    (syn) => activeSectors.has(syn.sectors[0]) && activeSectors.has(syn.sectors[1]),
  );
}

export function getSynergyRevenueMultiplier(
  sectorId: SectorId,
  allBusinesses: readonly BusinessEntity[] = [],
): InstanceType<typeof MoneyDecimal> {
  const activeSynergies = getActiveHoldingSynergies(allBusinesses);
  let bonus = toDecimal(0);
  for (const syn of activeSynergies) {
    if (syn.sectors.includes(sectorId as ActiveBusinessSectorId)) {
      bonus = bonus.plus(toDecimal(syn.bonusMultiplier));
    }
  }
  return toDecimal(1).plus(bonus);
}

export function getBusinessResaleValue(business: BusinessEntity): MoneyString {
  return toMoneyString(toDecimal(business.valuation).times('0.70'));
}

export function getBusinessUpgradeCost(business: BusinessEntity): MoneyString | null {
  return resolveSectorAdapter(business).getUpgradeCost(business);
}

/**
 * Computes exact Decimal hourly net profit without 2-decimal truncation so
 * analytical multi-hour or 1-second integrations remain drift-free.
 */
export function computeBusinessHourlyExact(
  business: BusinessEntity,
  economy: EconomySnapshot,
  atMs: TimestampMs = economy.lastUpdatedAtMs,
  allBusinesses: readonly BusinessEntity[] = [],
  holdings: readonly HoldingEntity[] = [],
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
  batchCtx?: BusinessHourlyBatchContext,
): {
  readonly revenue: InstanceType<typeof MoneyDecimal>;
  readonly expense: InstanceType<typeof MoneyDecimal>;
  readonly net: InstanceType<typeof MoneyDecimal>;
} {
  const { rawRevenue, rawExpense } = resolveSectorAdapter(business).resolveRawBaseline(
    business,
    atMs,
  );

  const cycleMult = CYCLE_REVENUE_DEC[economy.cyclePhase];
  const sectorMultValue = economy.sectorMultipliers[business.sectorId];
  const sectorMult = sectorMultValue !== undefined ? toDecimal(sectorMultValue) : ONE_DEC;
  const strategyRevMult = STRATEGY_REVENUE_DEC[business.strategy];
  const strategyExpMult = STRATEGY_EXPENSE_DEC[business.strategy];
  const laborMult = economy.laborCostIndex === 1 ? ONE_DEC : toDecimal(economy.laborCostIndex);
  const inflationMult =
    economy.inflationRateAnnual === 0
      ? ONE_DEC
      : ONE_DEC.plus(toDecimal(economy.inflationRateAnnual).times(HALF_DEC));
  const synergyMult = business.mergerId
    ? ONE_DEC
    : batchCtx
      ? (batchCtx.synergyMultBySector.get(business.sectorId) ?? ONE_DEC)
      : getSynergyRevenueMultiplier(business.sectorId, allBusinesses);
  const holdingPerks =
    business.mergerId || holdings.length === 0
      ? NO_MULTIPLIERS
      : getBusinessHoldingPerks(business.id, holdings);
  const ecoMods =
    business.mergerId || ecosystemLinks.length === 0
      ? NO_MULTIPLIERS
      : getBusinessEcosystemModifiers(business.id, business.sectorId, ecosystemLinks);

  let eventRevMult = ONE_DEC;
  let eventExpMult = ONE_DEC;

  for (let i = 0; i < economy.activeEvents.length; i += 1) {
    const ev = economy.activeEvents[i]!;
    if (atMs >= ev.startsAtMs && atMs < ev.endsAtMs && ev.affectedSectors.includes(business.sectorId)) {
      eventRevMult = eventRevMult.times(toDecimal(ev.revenueMultiplier));
      eventExpMult = eventExpMult.times(toDecimal(ev.expenseMultiplier));
    }
  }

  const revenue = rawRevenue
    .times(cycleMult)
    .times(sectorMult)
    .times(strategyRevMult)
    .times(synergyMult)
    .times(holdingPerks.revenueMultiplier)
    .times(ecoMods.revenueMultiplier)
    .times(eventRevMult);

  const expense = rawExpense
    .times(laborMult)
    .times(inflationMult)
    .times(strategyExpMult)
    .times(holdingPerks.expenseMultiplier)
    .times(ecoMods.expenseMultiplier)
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
  allBusinesses: readonly BusinessEntity[] = [],
  holdings: readonly HoldingEntity[] = [],
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
): BusinessHourlyNumbers {
  const exact = computeBusinessHourlyExact(
    business,
    economy,
    atMs,
    allBusinesses,
    holdings,
    ecosystemLinks,
  );
  const hourlyRevenue = toMoneyString(exact.revenue);
  const hourlyExpense = toMoneyString(exact.expense);
  const hourlyNetProfit = subMoney(hourlyRevenue, hourlyExpense);

  return {
    hourlyRevenue,
    hourlyExpense,
    hourlyNetProfit,
  };
}

export function getNextUpgradeProfitGrowth(
  business: BusinessEntity,
  economy: EconomySnapshot,
  allBusinesses: readonly BusinessEntity[] = [],
  atMs: TimestampMs = economy.lastUpdatedAtMs,
  holdings: readonly HoldingEntity[] = [],
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
): MoneyString | null {
  if (getBusinessUpgradeCost(business) === null) {
    return null;
  }

  const simulatedNext = resolveSectorAdapter(business).simulateNextUpgrade(business);

  const currentNet = computeBusinessHourlyExact(
    business,
    economy,
    atMs,
    allBusinesses,
    holdings,
    ecosystemLinks,
  ).net;
  const nextNet = computeBusinessHourlyExact(
    simulatedNext,
    economy,
    atMs,
    allBusinesses,
    holdings,
    ecosystemLinks,
  ).net;

  return toMoneyString(nextNet.minus(currentNet));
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

export function computeStockHoldingsHourlyDividendsExact(
  stockHoldings: readonly StockHolding[],
  getStockPrice: (stockId: string) => MoneyString | undefined,
): InstanceType<typeof MoneyDecimal> {
  let total = toDecimal(0);
  for (const holding of stockHoldings) {
    const spec = findStockSpec(holding.stockId);
    const currentPrice = getStockPrice(holding.stockId);
    if (!spec || !currentPrice) continue;
    const positionValue = toDecimal(currentPrice).times(holding.shares);
    total = total.plus(positionValue.times(toDecimal(spec.dividendHourlyRate)));
  }
  return total;
}

export function computeStockHourlyDividendsExact(
  state: GameState,
): InstanceType<typeof MoneyDecimal> {
  return computeStockHoldingsHourlyDividendsExact(
    state.stockHoldings,
    (stockId) => state.market.stocks[stockId]?.currentPrice,
  );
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

export function computeBusinessesTotalHourlyExact(
  businesses: readonly BusinessEntity[],
  economy: EconomySnapshot,
  atMs: TimestampMs,
  holdings: readonly HoldingEntity[] = [],
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
): InstanceType<typeof MoneyDecimal> {
  if (businesses.length === 0) {
    return ZERO_DEC;
  }
  const batchCtx = buildBusinessHourlyBatchContext(businesses);
  let total = ZERO_DEC;
  for (let i = 0; i < businesses.length; i += 1) {
    const exact = computeBusinessHourlyExact(
      businesses[i]!,
      economy,
      atMs,
      businesses,
      holdings,
      ecosystemLinks,
      batchCtx,
    );
    total = total.plus(exact.net);
  }
  return total;
}

export function computeAllBusinessesHourly(
  businesses: readonly BusinessEntity[],
  economy: EconomySnapshot,
  atMs: TimestampMs,
  holdings: readonly HoldingEntity[] = [],
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
): {
  readonly totalNet: MoneyString;
  readonly byId: ReadonlyMap<string, BusinessHourlyNumbers>;
} {
  const byId = new Map<string, BusinessHourlyNumbers>();
  if (businesses.length === 0) {
    return { totalNet: ZERO_MONEY, byId };
  }
  const batchCtx = buildBusinessHourlyBatchContext(businesses);
  let total = ZERO_DEC;
  for (let i = 0; i < businesses.length; i += 1) {
    const biz = businesses[i]!;
    const exact = computeBusinessHourlyExact(
      biz,
      economy,
      atMs,
      businesses,
      holdings,
      ecosystemLinks,
      batchCtx,
    );
    const hourlyRevenue = toMoneyString(exact.revenue);
    const hourlyExpense = toMoneyString(exact.expense);
    const hourlyNetProfit = subMoney(hourlyRevenue, hourlyExpense);
    byId.set(biz.id, {
      hourlyRevenue,
      hourlyExpense,
      hourlyNetProfit,
    });
    total = total.plus(exact.net);
  }
  return {
    totalNet: toMoneyString(total),
    byId,
  };
}

export function getBusinessesHourlyNetProfit(
  state: GameState,
  atMs: TimestampMs = state.lastTickAtMs,
): MoneyString {
  return toMoneyString(
    computeBusinessesTotalHourlyExact(
      state.businesses,
      state.economy,
      atMs,
      state.holdings,
      state.ecosystemLinks,
    ),
  );
}

export function getTotalHourlyNetProfit(
  state: GameState,
  atMs: TimestampMs = state.lastTickAtMs,
): MoneyString {
  const total = computeBusinessesTotalHourlyExact(
    state.businesses,
    state.economy,
    atMs,
    state.holdings,
    state.ecosystemLinks,
  )
    .plus(computeStockHourlyDividendsExact(state))
    .plus(computeRealEstateHourlyRentExact(state));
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
  for (const facilityId of state.ownedFacilities) {
    total = addMoney(total, FACILITIES_CATALOG[facilityId].cost);
  }
  for (const item of state.ownedItems) {
    total = addMoney(total, item.purchasePrice);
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

export interface VaultChamberSummary {
  readonly assetId: VaultAssetId;
  readonly ownedUnits: number;
  readonly capacityUnits: number;
  readonly maxCapacityUnits: number;
  readonly expansionTier: number;
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly averageBuyPrice: MoneyString;
  readonly totalValue: MoneyString;
  readonly totalCostBasis: MoneyString;
  readonly unrealizedPnl: MoneyString;
  readonly unrealizedPnlPct: number;
  readonly fillRatio: number;
  readonly fillPct: number;
  readonly history: readonly MoneyString[];
}

export interface ResidenceVaultSummary {
  readonly estateValue: MoneyString;
  readonly securityValue: MoneyString;
  readonly vaultValue: MoneyString;
  readonly totalValue: MoneyString;
  readonly totalCostBasis: MoneyString;
  readonly unrealizedPnl: MoneyString;
  readonly unrealizedPnlPct: number;
  readonly usedSlots: number;
  readonly maxSlots: number;
  readonly liquidationFactor: string;
  readonly totalExpansionsCount: number;
  readonly nextSecurityCost: MoneyString | null;
  readonly chambers: Readonly<Record<VaultAssetId, VaultChamberSummary>>;
}

export function getVaultChamberSummary(
  residence: ResidenceState,
  assetId: VaultAssetId,
  market?: Pick<MarketState, 'commodities'>,
): VaultChamberSummary {
  const spec = findVaultCommoditySpec(assetId);
  const chamber = residence.chambers[assetId];
  const priceState = market?.commodities?.[assetId];
  const currentPrice = priceState?.currentPrice ?? spec.fairPrice;
  const previousPrice = priceState?.previousPrice ?? currentPrice;
  const history = priceState?.history ?? [currentPrice];

  const estateSpec = residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === residence.estateId)
    : undefined;
  const maxCapacityUnits = estateSpec
    ? Math.max(chamber.capacityUnits, estateSpec.maxChamberCapacity[assetId])
    : chamber.capacityUnits;

  const totalValueDec = toDecimal(currentPrice).times(chamber.ownedUnits);
  const costBasisDec = toDecimal(chamber.totalCostBasis);
  const pnlDec = totalValueDec.minus(costBasisDec);
  const unrealizedPnlPct =
    chamber.ownedUnits > 0 && costBasisDec.greaterThan(0)
      ? pnlDec.dividedBy(costBasisDec).times(100).toNumber()
      : 0;
  const averageBuyPrice =
    chamber.ownedUnits > 0
      ? toMoneyString(costBasisDec.dividedBy(chamber.ownedUnits))
      : ZERO_MONEY;

  const fillRatio =
    chamber.capacityUnits > 0 ? Math.min(1, chamber.ownedUnits / chamber.capacityUnits) : 0;

  return {
    assetId,
    ownedUnits: chamber.ownedUnits,
    capacityUnits: chamber.capacityUnits,
    maxCapacityUnits,
    expansionTier: chamber.expansionTier,
    currentPrice,
    previousPrice,
    averageBuyPrice,
    totalValue: toMoneyString(totalValueDec),
    totalCostBasis: chamber.totalCostBasis,
    unrealizedPnl: toMoneyString(pnlDec),
    unrealizedPnlPct,
    fillRatio,
    fillPct: Math.round(fillRatio * 10000) / 100,
    history,
  };
}

export function getResidenceVaultSummary(
  residence: ResidenceState,
  market?: Pick<MarketState, 'commodities'>,
): ResidenceVaultSummary {
  const estateSpec = residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === residence.estateId)
    : undefined;
  const estateValue = estateSpec ? estateSpec.price : ZERO_MONEY;

  let securityDec = toDecimal(0);
  if (estateSpec && residence.securityLevel > 1) {
    for (let lv = 1; lv < residence.securityLevel; lv += 1) {
      securityDec = securityDec.plus(
        toDecimal(RESIDENCE_SECURITY_CONFIG.UPGRADE_BASE_COST).times(
          toDecimal(RESIDENCE_SECURITY_CONFIG.UPGRADE_COST_RATE).pow(lv - 1),
        ),
      );
    }
  }

  let vaultDec = toDecimal(0);
  let costBasisDec = toDecimal(0);
  let usedSlots = 0;
  let maxSlots = 0;
  let chamberExpansions = 0;
  const chambers = {} as Record<VaultAssetId, VaultChamberSummary>;

  for (const spec of VAULT_COMMODITY_CATALOG) {
    const chamberSummary = getVaultChamberSummary(residence, spec.id, market);
    chambers[spec.id] = chamberSummary;
    usedSlots += chamberSummary.ownedUnits;
    maxSlots += chamberSummary.capacityUnits;
    chamberExpansions += chamberSummary.expansionTier;
    vaultDec = vaultDec.plus(toDecimal(chamberSummary.totalValue));
    costBasisDec = costBasisDec.plus(toDecimal(chamberSummary.totalCostBasis));
  }

  const securityValue = toMoneyString(securityDec);
  const vaultValue = toMoneyString(vaultDec);
  const totalValue = addMoney(addMoney(estateValue, securityValue), vaultValue);
  const pnlDec = vaultDec.minus(costBasisDec);
  const unrealizedPnlPct = costBasisDec.greaterThan(0)
    ? pnlDec.dividedBy(costBasisDec).times(100).toNumber()
    : 0;

  return {
    estateValue,
    securityValue,
    vaultValue,
    totalValue,
    totalCostBasis: toMoneyString(costBasisDec),
    unrealizedPnl: toMoneyString(pnlDec),
    unrealizedPnlPct,
    usedSlots,
    maxSlots,
    liquidationFactor: getVaultLiquidationFactor(residence.securityLevel),
    totalExpansionsCount: chamberExpansions + Math.max(0, residence.securityLevel - 1),
    nextSecurityCost: getSecurityUpgradeCost(residence),
    chambers,
  };
}

export function getResidenceValuation(
  residence: ResidenceState,
  market?: Pick<MarketState, 'commodities'>,
): MoneyString {
  return getResidenceVaultSummary(residence, market).totalValue;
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
  const residence = getResidenceValuation(state.residence, state.market);

  const totalFortune = addMoney(
    addMoney(addMoney(balance, businesses), addMoney(transport, collections)),
    addMoney(addMoney(stocks, realEstate), addMoney(crypto, residence)),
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

export function getForbsLeaderboard(
  state: GameState,
  precomputedNetWorth?: MoneyString,
): {
  readonly entries: readonly ForbsEntry[];
  readonly playerRank: number;
} {
  const playerFortune = precomputedNetWorth ?? getNetWorth(state);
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

export interface HoldingConsolidatedSummary {
  readonly holding: HoldingEntity;
  readonly blueprint: HoldingBlueprintSpec;
  readonly currentTierSpec: HoldingTierBenefitSpec;
  readonly nextTierSpec: HoldingTierBenefitSpec | null;
  readonly memberBusinesses: readonly BusinessEntity[];
  readonly totalEmployees: number;
  readonly consolidatedValuation: MoneyString;
  readonly consolidatedHourlyRevenue: MoneyString;
  readonly consolidatedHourlyExpense: MoneyString;
  readonly consolidatedHourlyNetProfit: MoneyString;
  readonly perkHourlyBonusSavings: MoneyString;
}

export function getHoldingConsolidatedSummary(
  holding: HoldingEntity,
  state: GameState,
  atMs: TimestampMs = state.lastTickAtMs,
): HoldingConsolidatedSummary | null {
  const blueprint = findNonDestructiveHoldingBlueprint(holding.blueprintId);
  if (!blueprint) {
    return null;
  }

  const memberSet = new Set(holding.memberBusinessIds);
  const memberBusinesses = state.businesses.filter((b) => memberSet.has(b.id));
  const currentTierSpec = getHoldingTierSpec(blueprint, holding.tier);
  const nextTierSpec = getNextHoldingTierSpec(blueprint, holding.tier);

  let totalEmployees = 0;
  let valuationDec = toDecimal(0);
  let revDec = toDecimal(0);
  let expDec = toDecimal(0);
  let standaloneNetDec = toDecimal(0);

  for (const member of memberBusinesses) {
    totalEmployees += member.employees;
    valuationDec = valuationDec.plus(toDecimal(member.valuation));
    const withHolding = computeBusinessHourlyExact(
      member,
      state.economy,
      atMs,
      state.businesses,
      state.holdings,
      state.ecosystemLinks,
    );
    const withoutHolding = computeBusinessHourlyExact(
      member,
      state.economy,
      atMs,
      state.businesses,
      [],
      state.ecosystemLinks,
    );
    revDec = revDec.plus(withHolding.revenue);
    expDec = expDec.plus(withHolding.expense);
    standaloneNetDec = standaloneNetDec.plus(withoutHolding.net);
  }

  const netDec = revDec.minus(expDec);
  const perkDelta = netDec.minus(standaloneNetDec);

  return {
    holding,
    blueprint,
    currentTierSpec,
    nextTierSpec,
    memberBusinesses,
    totalEmployees,
    consolidatedValuation: toMoneyString(valuationDec),
    consolidatedHourlyRevenue: toMoneyString(revDec),
    consolidatedHourlyExpense: toMoneyString(expDec),
    consolidatedHourlyNetProfit: toMoneyString(netDec),
    perkHourlyBonusSavings: toMoneyString(perkDelta),
  };
}

const HIGHEST_RANK_SPEC = EMPIRE_RANKS_CATALOG[EMPIRE_RANKS_CATALOG.length - 1]!;

export function syncEmpireProgression(state: GameState, nowMs: TimestampMs): GameState {
  const current = state.empireProgression;
  if (
    current &&
    current.unlockedRankId === HIGHEST_RANK_SPEC.id &&
    current.preservedSlotCapacity >=
      Math.max(HIGHEST_RANK_SPEC.maxBusinessSlots, state.businesses.length)
  ) {
    return state;
  }

  const netWorth = getNetWorth(state);
  const nextProgression = buildNextEmpireProgression(
    current,
    netWorth,
    state.businesses.length,
    nowMs,
  );
  if (nextProgression === current) {
    return state;
  }
  return {
    ...state,
    empireProgression: nextProgression,
  };
}

export function getMaxBusinessSlots(state: GameState): number {
  return computeMaxBusinessSlotsFromProgression(
    state.empireProgression,
    getNetWorth(state),
    state.businesses.length,
  );
}

export function getEmpireRankProgress(
  state: GameState,
  precomputedNetWorth?: MoneyString,
): EmpireRankProgressSummary {
  return computeEmpireRankProgressSummary(
    state.empireProgression,
    precomputedNetWorth ?? getNetWorth(state),
    state.businesses.length,
  );
}
