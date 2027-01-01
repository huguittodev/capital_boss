import { AUCTION_HOUSE_CONFIG } from '@/config/auctionHouse';
import {
  AI_LAB_CONFIG,
  FASHION_HOUSE_CONFIG,
  PROPERTY_DEVELOPER_CONFIG,
} from '@/config/block3dSectors';
import {
  BUSINESS_CATEGORIES,
  COFFEE_CHAIN_CONFIG,
  ESPORTS_CLUB_CONFIG,
  EV_AUTOMAKER_CONFIG,
  GAME_STUDIO_CONFIG,
  SAAS_STARTUP_CONFIG,
  STREET_STAND_CONFIG,
  type ActiveBusinessSectorId,
  type HoldingSynergySpec,
} from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import { FORBS_NPCS } from '@/config/forbs';
import { GLOBAL_AIRLINE_CONFIG } from '@/config/globalAirline';
import { NEOBANK_CONFIG } from '@/config/neobank';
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
  REAL_ESTATE_CATALOG,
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
  gteMoney,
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
import {
  computeOwnedPropertyHourlyRentDec,
  computeOwnedPropertyResaleValue,
  getPropertyRenovationCost,
  getPropertyRenovationCounts,
  getPropertyResaleRecoveryFactorDec,
  isLegacyOwnedProperty,
} from './realEstate';
import { resolveSectorAdapter } from './sectors';
import type {
  ActiveAdBoostsState,
  BusinessEntity,
  EconomicCyclePhase,
  EconomySnapshot,
  EcosystemLinkInstance,
  GameState,
  GrowthStrategy,
  HoldingEntity,
  MarketState,
  OwnedProperty,
  PlayerProfile,
  PropertyArchetypeId,
  PropertyDemandLevel,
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
  readonly incomeBoostMult: InstanceType<typeof MoneyDecimal>;
}

function buildBusinessHourlyBatchContext(
  _allBusinesses: readonly BusinessEntity[],
  incomeBoostBonusRatio: number = 0,
): BusinessHourlyBatchContext {
  const synergyMultBySector = new Map<SectorId, InstanceType<typeof MoneyDecimal>>();
  const incomeBoostMult =
    incomeBoostBonusRatio > 0 ? ONE_DEC.plus(toDecimal(incomeBoostBonusRatio)) : ONE_DEC;
  return { synergyMultBySector, incomeBoostMult };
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

/**
 * Passive automatic multi-sector group bonuses were removed to avoid HUD clutter
 * and unearned late-game inflation; Mergers and explicit Ecosystem Links remain active.
 */
export function getActiveHoldingSynergies(
  _businesses: readonly BusinessEntity[],
): readonly HoldingSynergySpec[] {
  return [];
}

export function getSynergyRevenueMultiplier(
  _sectorId: SectorId,
  _allBusinesses: readonly BusinessEntity[] = [],
): InstanceType<typeof MoneyDecimal> {
  return ONE_DEC;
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

  const adBoostMult = batchCtx ? batchCtx.incomeBoostMult : ONE_DEC;

  const revenue = rawRevenue
    .times(cycleMult)
    .times(sectorMult)
    .times(strategyRevMult)
    .times(synergyMult)
    .times(holdingPerks.revenueMultiplier)
    .times(ecoMods.revenueMultiplier)
    .times(eventRevMult)
    .times(adBoostMult);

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
  incomeBoostBonusRatio: number = 0,
): BusinessHourlyNumbers {
  const exact = computeBusinessHourlyExact(
    business,
    economy,
    atMs,
    allBusinesses,
    holdings,
    ecosystemLinks,
    incomeBoostBonusRatio > 0
      ? buildBusinessHourlyBatchContext(allBusinesses, incomeBoostBonusRatio)
      : undefined,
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
  readonly archetype: PropertyArchetypeId;
  readonly demand: PropertyDemandLevel;
  readonly resaleRecoveryPct: number;
  readonly isLegacy: boolean;
  readonly legacyUpgradeCount: number;
  readonly rentalUpgradeCount: number;
  readonly valueUpgradeCount: number;
}

export function getPropertyCurrentMetrics(owned: OwnedProperty): PropertyMetrics | null {
  const spec = findRealEstateSpec(owned.propertyId);
  if (!spec) {
    return null;
  }
  const counts = getPropertyRenovationCounts(owned);
  const hourlyRent = toMoneyString(computeOwnedPropertyHourlyRentDec(owned, spec));
  const nextUpgradeCost = getPropertyRenovationCost(spec, counts.total);
  const resaleValue = computeOwnedPropertyResaleValue(owned, spec);
  const resaleRecoveryPct = getPropertyResaleRecoveryFactorDec(owned, spec).times(100).toNumber();
  const isLegacy = isLegacyOwnedProperty(owned);
  return {
    currentValue: owned.investedTotal,
    hourlyRent,
    nextUpgradeCost,
    resaleValue,
    archetype: spec.archetype,
    demand: owned.demandAtPurchase ?? spec.demand,
    resaleRecoveryPct,
    isLegacy,
    legacyUpgradeCount: counts.legacyCount,
    rentalUpgradeCount: counts.rentalCount,
    valueUpgradeCount: counts.valueCount,
  };
}

export function computeStockHoldingsHourlyDividendsExact(
  stockHoldings: readonly StockHolding[],
  getStockPrice: (stockId: string) => MoneyString | undefined,
): InstanceType<typeof MoneyDecimal> {
  let total = toDecimal(0);
  for (const holding of stockHoldings) {
    if (!(holding.shares > 0 && Number.isFinite(holding.shares))) continue;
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
    total = total.plus(computeOwnedPropertyHourlyRentDec(owned, spec));
  }
  return total;
}

export function computeBusinessesTotalHourlyExact(
  businesses: readonly BusinessEntity[],
  economy: EconomySnapshot,
  atMs: TimestampMs,
  holdings: readonly HoldingEntity[] = [],
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
  incomeBoostBonusRatio: number = 0,
): InstanceType<typeof MoneyDecimal> {
  if (businesses.length === 0) {
    return ZERO_DEC;
  }
  const batchCtx = buildBusinessHourlyBatchContext(businesses, incomeBoostBonusRatio);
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
  incomeBoostBonusRatio: number = 0,
): {
  readonly totalNet: MoneyString;
  readonly byId: ReadonlyMap<string, BusinessHourlyNumbers>;
} {
  const byId = new Map<string, BusinessHourlyNumbers>();
  if (businesses.length === 0) {
    return { totalNet: ZERO_MONEY, byId };
  }
  const batchCtx = buildBusinessHourlyBatchContext(businesses, incomeBoostBonusRatio);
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

export function getActiveIncomeBoostRatio(
  adBoosts: ActiveAdBoostsState | undefined,
  atMs: TimestampMs,
): number {
  if (!adBoosts || atMs >= adBoosts.incomeBoostEndsAtMs) {
    return 0;
  }
  return adBoosts.incomeBoostBonusRatio;
}

export function getEffectiveTapReward(state: GameState, nowMs: TimestampMs): MoneyString {
  const base = getTapReward(state.profile.tapLevel);
  if (state.adBoosts && nowMs < state.adBoosts.tapBoostEndsAtMs) {
    return toMoneyString(toDecimal(base).times(state.adBoosts.tapBoostMultiplier));
  }
  return base;
}

export function getBusinessStageProgress(business: BusinessEntity): {
  readonly current: number;
  readonly max: number;
} {
  if (business.mergerId) {
    return { current: business.mergerStage ?? 1, max: 4 };
  }
  switch (business.sectorId) {
    case 'street_stand':
      return {
        current: business.streetStandState?.stands ?? business.level,
        max: STREET_STAND_CONFIG.MAX_STANDS,
      };
    case 'coffee_chain':
      return {
        current: business.coffeeState?.branches ?? business.level,
        max: COFFEE_CHAIN_CONFIG.MAX_BRANCHES,
      };
    case 'game_studio':
      return {
        current: business.gameStudioState?.engineLevel ?? business.level,
        max: GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL,
      };
    case 'saas_startup':
      return {
        current: Math.min(4, Math.max(1, business.level)),
        max: 4,
      };
    case 'ev_automaker':
      return {
        current: business.evState?.factoryLines ?? business.level,
        max: EV_AUTOMAKER_CONFIG.MAX_LINES,
      };
    case 'esports_club':
      return {
        current: business.esportsState?.arenaLevel ?? business.level,
        max: ESPORTS_CLUB_CONFIG.MAX_ARENA_LEVEL,
      };
    case 'auction_house':
      return {
        current: business.auctionState?.showroomLevel ?? business.level,
        max: AUCTION_HOUSE_CONFIG.MAX_SHOWROOM_LEVEL,
      };
    case 'global_airline':
      return {
        current: business.airlineState?.hubLevel ?? business.level,
        max: GLOBAL_AIRLINE_CONFIG.MAX_HUB_LEVEL,
      };
    case 'neobank':
      return {
        current: business.neobankState?.charterLevel ?? business.level,
        max: NEOBANK_CONFIG.MAX_CHARTER_LEVEL,
      };
    case 'property_developer':
      return {
        current: business.propertyDeveloperState?.developerLevel ?? business.level,
        max: PROPERTY_DEVELOPER_CONFIG.MAX_LEVEL,
      };
    case 'fashion_house':
      return {
        current: business.fashionState?.boutiquesLevel ?? business.level,
        max: FASHION_HOUSE_CONFIG.MAX_LEVEL,
      };
    case 'ai_lab':
      return {
        current: business.aiLabState?.clusterLevel ?? business.level,
        max: AI_LAB_CONFIG.MAX_LEVEL,
      };
    default:
      return { current: business.level, max: 10 };
  }
}

export function getBusinessActionableCount(
  business: BusinessEntity,
  balance: MoneyString,
  nowMs: TimestampMs,
): number {
  let count = 0;

  if (!business.pendingUpgrade) {
    const mainCost = getBusinessUpgradeCost(business);
    if (mainCost !== null && gteMoney(balance, mainCost)) {
      count += 1;
    }
  }

  if (
    business.mergerOps?.activeOperation &&
    nowMs >= business.mergerOps.activeOperation.endsAtMs
  ) {
    count += 1;
  }

  switch (business.sectorId) {
    case 'street_stand': {
      const stand = business.streetStandState;
      if (!stand) break;
      for (const upg of STREET_STAND_CONFIG.UPGRADES) {
        if (!stand.unlockedUpgrades.includes(upg.id) && gteMoney(balance, upg.unlockCost)) {
          count += 1;
        }
      }
      break;
    }
    case 'coffee_chain': {
      const coffee = business.coffeeState;
      if (!coffee) break;
      for (const item of COFFEE_CHAIN_CONFIG.MENU_ITEMS) {
        if (!coffee.unlockedMenuItems.includes(item.id) && gteMoney(balance, item.unlockCost)) {
          count += 1;
        }
      }
      const franLv = coffee.franchiseLevel ?? 0;
      if (
        coffee.branches >= COFFEE_CHAIN_CONFIG.FRANCHISE_UNLOCK_BRANCHES &&
        franLv < COFFEE_CHAIN_CONFIG.MAX_FRANCHISE_LEVEL
      ) {
        const franCost = toMoneyString(
          toDecimal(COFFEE_CHAIN_CONFIG.FRANCHISE_BASE_COST).times(
            toDecimal(COFFEE_CHAIN_CONFIG.FRANCHISE_COST_RATE).pow(franLv),
          ),
        );
        if (gteMoney(balance, franCost)) {
          count += 1;
        }
      }
      break;
    }
    case 'game_studio': {
      const studio = business.gameStudioState;
      if (studio?.activeProject && nowMs >= studio.activeProject.endsAtMs) {
        count += 1;
      }
      break;
    }
    case 'saas_startup': {
      const saas = business.saasState;
      if (!saas) break;
      for (const mod of SAAS_STARTUP_CONFIG.MODULES) {
        if (!saas.unlockedModules.includes(mod.id) && gteMoney(balance, mod.unlockCost)) {
          count += 1;
        }
      }
      break;
    }
    case 'ev_automaker': {
      const ev = business.evState;
      if (!ev) break;
      if (ev.batteryRdLevel < EV_AUTOMAKER_CONFIG.MAX_BATTERY_RD) {
        const rdCost = toMoneyString(
          toDecimal(EV_AUTOMAKER_CONFIG.RD_BASE_COST).times(
            toDecimal(EV_AUTOMAKER_CONFIG.RD_COST_RATE).pow(ev.batteryRdLevel - 1),
          ),
        );
        if (gteMoney(balance, rdCost)) count += 1;
      }
      for (const model of EV_AUTOMAKER_CONFIG.MODELS) {
        if (
          !ev.unlockedModels.includes(model.id) &&
          ev.batteryRdLevel >= model.minRdLevel &&
          gteMoney(balance, model.unlockCost)
        ) {
          count += 1;
        }
      }
      break;
    }
    case 'esports_club': {
      const esp = business.esportsState;
      if (esp?.activeTournament && nowMs >= esp.activeTournament.endsAtMs) {
        count += 1;
      }
      break;
    }
    case 'auction_house': {
      const auc = business.auctionState;
      if (!auc) break;
      for (const lot of auc.inventory) {
        if (lot.status === 'listed' && lot.listingEndsAtMs !== undefined && nowMs >= lot.listingEndsAtMs) {
          count += 1;
        }
      }
      break;
    }
    case 'neobank': {
      const nb = business.neobankState;
      if (!nb) break;
      for (const prod of NEOBANK_CONFIG.PRODUCTS) {
        if (
          !nb.unlockedProducts.includes(prod.id) &&
          nb.charterLevel >= prod.minCharterLevel &&
          gteMoney(balance, prod.unlockCost)
        ) {
          count += 1;
        }
      }
      break;
    }
    case 'property_developer': {
      const dev = business.propertyDeveloperState;
      if (!dev) break;
      if (dev.activeProject) {
        if (nowMs >= dev.activeProject.completesAtMs) count += 1;
      } else {
        for (const bp of PROPERTY_DEVELOPER_CONFIG.BLUEPRINTS) {
          if (dev.developerLevel >= bp.minLevel && gteMoney(balance, bp.buildCost)) {
            count += 1;
            break;
          }
        }
      }
      break;
    }
    case 'fashion_house': {
      const fash = business.fashionState;
      if (!fash) break;
      const cooldownEndsAt = Math.max(
        fash.activeDropId !== null ? fash.activeDropEndsAtMs : 0,
        fash.dropCooldownEndsAtMs ?? 0,
      );
      if (nowMs < cooldownEndsAt) break;
      for (const drop of FASHION_HOUSE_CONFIG.DROPS) {
        if (fash.boutiquesLevel >= drop.minLevel && gteMoney(balance, drop.launchCost)) {
          count += 1;
          break;
        }
      }
      break;
    }
    case 'ai_lab': {
      const lab = business.aiLabState;
      if (!lab) break;
      if (lab.activeTraining) {
        if (nowMs >= lab.activeTraining.completesAtMs) count += 1;
      } else {
        for (const model of AI_LAB_CONFIG.MODELS) {
          if (
            !lab.unlockedModels.includes(model.id) &&
            lab.clusterLevel >= model.minLevel &&
            gteMoney(balance, model.trainCost)
          ) {
            count += 1;
            break;
          }
        }
      }
      break;
    }
    default:
      break;
  }

  return count;
}

export function isTapAdBoostAvailable(
  adBoosts: ActiveAdBoostsState | undefined,
  nowMs: TimestampMs,
): boolean {
  if (!adBoosts) {
    return true;
  }
  return (
    nowMs >= adBoosts.tapBoostEndsAtMs &&
    nowMs >= (adBoosts.tapBoostCooldownEndsAtMs ?? 0)
  );
}

/**
 * Returns all active business sector IDs that qualify as "New":
 * - Open business slots remain
 * - Sector has NEVER verifiably been owned (union of current businesses and ownedSectorHistory)
 * - Player has enough cash to afford opening cost
 */
export function getEligibleNewBusinessSectorIds(
  businesses: readonly Pick<BusinessEntity, 'sectorId'>[],
  balance: MoneyString,
  maxBusinessSlots: number,
  ownedSectorHistory?: readonly SectorId[],
): readonly ActiveBusinessSectorId[] {
  if (businesses.length >= maxBusinessSlots) {
    return [];
  }
  const seenSectors = new Set<SectorId>();
  if (ownedSectorHistory) {
    for (let i = 0; i < ownedSectorHistory.length; i += 1) {
      seenSectors.add(ownedSectorHistory[i]!);
    }
  }
  for (let i = 0; i < businesses.length; i += 1) {
    seenSectors.add(businesses[i]!.sectorId);
  }
  return BUSINESS_CATEGORIES.filter(
    (cat) => !seenSectors.has(cat.sectorId) && gteMoney(balance, cat.fromCost),
  ).map((cat) => cat.sectorId);
}

export function isBusinessSectorEligibleAsNew(
  sectorId: ActiveBusinessSectorId,
  businesses: readonly Pick<BusinessEntity, 'sectorId'>[],
  balance: MoneyString,
  maxBusinessSlots: number,
  ownedSectorHistory?: readonly SectorId[],
): boolean {
  return getEligibleNewBusinessSectorIds(
    businesses,
    balance,
    maxBusinessSlots,
    ownedSectorHistory,
  ).includes(sectorId);
}

/**
 * Returns true only when the player still has open business slots AND has enough
 * cash to open at least one business sector they have NEVER owned before.
 */
export function hasAffordableNewBusiness(
  businesses: readonly Pick<BusinessEntity, 'sectorId'>[],
  balance: MoneyString,
  maxBusinessSlots: number,
  ownedSectorHistory?: readonly SectorId[],
): boolean {
  return (
    getEligibleNewBusinessSectorIds(
      businesses,
      balance,
      maxBusinessSlots,
      ownedSectorHistory,
    ).length > 0
  );
}

/**
 * Returns all Real Estate property IDs that qualify as "New":
 * - Property has NEVER verifiably been owned (union of ownedProperties and ownedPropertyHistory)
 * - Player has enough cash to afford purchase price
 */
export function getEligibleNewPropertyIds(
  ownedProperties: readonly Pick<OwnedProperty, 'propertyId'>[],
  balance: MoneyString,
  ownedPropertyHistory?: readonly string[],
): readonly string[] {
  const seenIds = new Set<string>();
  if (ownedPropertyHistory) {
    for (let i = 0; i < ownedPropertyHistory.length; i += 1) {
      seenIds.add(ownedPropertyHistory[i]!);
    }
  }
  for (let i = 0; i < ownedProperties.length; i += 1) {
    seenIds.add(ownedProperties[i]!.propertyId);
  }
  return REAL_ESTATE_CATALOG.filter(
    (spec) => !seenIds.has(spec.id) && gteMoney(balance, spec.price),
  ).map((spec) => spec.id);
}

export function isPropertyEligibleAsNew(
  propertyId: string,
  ownedProperties: readonly Pick<OwnedProperty, 'propertyId'>[],
  balance: MoneyString,
  ownedPropertyHistory?: readonly string[],
): boolean {
  return getEligibleNewPropertyIds(ownedProperties, balance, ownedPropertyHistory).includes(
    propertyId,
  );
}

/**
 * Returns true when the player has enough cash to buy at least one Real Estate
 * property they have NEVER owned before.
 */
export function hasAffordableNewProperty(
  ownedProperties: readonly Pick<OwnedProperty, 'propertyId'>[],
  balance: MoneyString,
  ownedPropertyHistory?: readonly string[],
): boolean {
  return getEligibleNewPropertyIds(ownedProperties, balance, ownedPropertyHistory).length > 0;
}

export type BusinessesTabBadgeResolution =
  | {
      readonly kind: 'count';
      readonly count: number;
      readonly showDiscoveryDot: boolean;
    }
  | {
      readonly kind: 'new';
      readonly count: 0;
      readonly showDiscoveryDot: false;
    }
  | {
      readonly kind: 'none';
      readonly count: 0;
      readonly showDiscoveryDot: false;
    };

/**
 * Ensures actionable business counts are never obscured by discovery ("New") badges.
 */
export function resolveBusinessesTabBadge(
  showNew: boolean,
  actionableTotal: number,
): BusinessesTabBadgeResolution {
  if (actionableTotal > 0) {
    return {
      kind: 'count',
      count: actionableTotal,
      showDiscoveryDot: showNew,
    };
  }
  if (showNew) {
    return {
      kind: 'new',
      count: 0,
      showDiscoveryDot: false,
    };
  }
  return {
    kind: 'none',
    count: 0,
    showDiscoveryDot: false,
  };
}

export function getEarningsBadgeCount(
  profile: Pick<PlayerProfile, 'balance' | 'tapLevel'>,
  adBoosts: ActiveAdBoostsState | undefined,
  nowMs: TimestampMs,
): number {
  let count = 0;
  if (
    profile.tapLevel < ECONOMY_CONFIG.MAX_TAP_LEVEL &&
    gteMoney(profile.balance, getTapUpgradeCost(profile.tapLevel))
  ) {
    count += 1;
  }
  if (isTapAdBoostAvailable(adBoosts, nowMs)) {
    count += 1;
  }
  return count;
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
      getActiveIncomeBoostRatio(state.adBoosts, atMs),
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
    getActiveIncomeBoostRatio(state.adBoosts, atMs),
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
    if (!(holding.shares > 0 && Number.isFinite(holding.shares))) continue;
    valueDec = valueDec.plus(toDecimal(priceState.currentPrice).times(holding.shares));
    basisDec = basisDec.plus(
      holding.totalCostBasis !== undefined
        ? toDecimal(holding.totalCostBasis)
        : toDecimal(holding.averageBuyPrice).times(holding.shares),
    );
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
  readonly totalResaleValue: MoneyString;
  readonly totalHourlyRent: MoneyString;
  readonly ownedCount: number;
}

export function getRealEstateSummary(state: GameState): RealEstateSummary {
  let value = ZERO_MONEY;
  let resaleValue = ZERO_MONEY;
  for (const prop of state.ownedProperties) {
    value = addMoney(value, prop.investedTotal);
    const spec = findRealEstateSpec(prop.propertyId);
    if (spec) {
      resaleValue = addMoney(resaleValue, computeOwnedPropertyResaleValue(prop, spec));
    }
  }
  return {
    totalValue: value,
    totalResaleValue: resaleValue,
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

export interface SectorOpeningPreview {
  readonly sectorId: ActiveBusinessSectorId;
  readonly cost: MoneyString;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
}

const DEFAULT_PREVIEW_ECONOMY: EconomySnapshot = {
  cyclePhase: 'recovery',
  inflationRateAnnual: 0.02,
  interestRateAnnual: 0.04,
  laborCostIndex: 1,
  sectorMultipliers: {},
  activeEvents: [],
  lastUpdatedAtMs: 0,
};

/**
 * Pure opening preview computed directly through `getBusinessHourlyNumbers`
 * so UI surfaces display the exact Lv.1 revenue, expense, and net profit a player
 * will receive upon opening, without duplicating economic formulas.
 */
export function getSectorOpeningPreview(
  sectorId: ActiveBusinessSectorId,
  economy: EconomySnapshot = DEFAULT_PREVIEW_ECONOMY,
  nowMs: TimestampMs = 0,
): SectorOpeningPreview {
  const adapter = resolveSectorAdapter({ sectorId });
  const init = adapter.buildInitialEntityBase(sectorId, nowMs);
  const previewEntity: BusinessEntity = {
    id: `preview_${sectorId}`,
    ...init.base,
  };
  const hourly = getBusinessHourlyNumbers(previewEntity, economy, nowMs);
  return {
    sectorId,
    cost: init.cost,
    hourlyRevenue: hourly.hourlyRevenue,
    hourlyExpense: hourly.hourlyExpense,
    hourlyNetProfit: hourly.hourlyNetProfit,
  };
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
