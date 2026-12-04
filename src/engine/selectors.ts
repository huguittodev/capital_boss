import {
  COFFEE_CHAIN_CONFIG,
  ESPORTS_CLUB_CONFIG,
  EV_AUTOMAKER_CONFIG,
  GAME_STUDIO_CONFIG,
  HOLDING_SYNERGIES,
  MERGER_BLUEPRINTS,
  SAAS_STARTUP_CONFIG,
  type ActiveBusinessSectorId,
  type EvModelSpec,
  type HoldingSynergySpec,
} from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import { FORBS_NPCS } from '@/config/forbs';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
} from '@/config/items';
import {
  ESTATE_CATALOG,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_ASSET_CATALOG,
} from '@/config/livingEconomy';
import {
  findRealEstateSpec,
  findStockSpec,
} from '@/config/markets';

import {
  getSecurityUpgradeCost,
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
import type {
  BusinessEntity,
  CoffeeChainState,
  EconomicCyclePhase,
  EconomySnapshot,
  EsportsClubState,
  EvAutomakerState,
  GameState,
  GameStudioState,
  GrowthStrategy,
  OwnedProperty,
  ResidenceState,
  SaasStartupState,
  SectorId,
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

export interface CoffeeChainMetrics {
  readonly recommendedBaristas: number;
  readonly serviceQualityRatio: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextBranchCost: MoneyString | null;
}

export function getCoffeeChainMetrics(coffee: CoffeeChainState): CoffeeChainMetrics {
  const recommendedBaristas = coffee.branches * COFFEE_CHAIN_CONFIG.BARISTAS_PER_BRANCH;
  const staffingRatio = Math.min(1, coffee.baristas / Math.max(1, recommendedBaristas));
  const serviceQualityRatio = 0.55 + 0.45 * staffingRatio;

  let menuBonus = toDecimal(1);
  for (const id of coffee.unlockedMenuItems) {
    const item = COFFEE_CHAIN_CONFIG.MENU_ITEMS.find((m) => m.id === id);
    if (item) {
      menuBonus = menuBonus.plus(toDecimal(item.revenueBonus));
    }
  }

  const repMult = toDecimal(1).plus(toDecimal(coffee.reputation).dividedBy(200));

  const revDec = toDecimal(COFFEE_CHAIN_CONFIG.BASE_HOURLY_REVENUE_PER_BRANCH)
    .times(coffee.branches)
    .times(menuBonus)
    .times(repMult)
    .times(toDecimal(serviceQualityRatio));

  const expDec = toDecimal(COFFEE_CHAIN_CONFIG.BASE_HOURLY_EXPENSE_PER_BRANCH)
    .times(coffee.branches)
    .plus(toDecimal(COFFEE_CHAIN_CONFIG.BARISTA_HOURLY_WAGE).times(coffee.baristas));
  const netDec = revDec.minus(expDec);

  const nextBranchCost =
    coffee.branches >= COFFEE_CHAIN_CONFIG.MAX_BRANCHES
      ? null
      : toMoneyString(
          toDecimal(COFFEE_CHAIN_CONFIG.BRANCH_UPGRADE_BASE_COST).times(
            toDecimal(COFFEE_CHAIN_CONFIG.BRANCH_UPGRADE_RATE).pow(coffee.branches - 1),
          ),
        );

  return {
    recommendedBaristas,
    serviceQualityRatio,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(netDec),
    nextBranchCost,
  };
}

export interface GameStudioMetrics {
  readonly hourlyRoyalties: MoneyString;
  readonly hourlySalaries: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextEngineCost: MoneyString | null;
}

export function getGameStudioMetrics(studio: GameStudioState): GameStudioMetrics {
  let royaltyDec = toDecimal(0);
  const activeTitles = studio.publishedGames.slice(0, GAME_STUDIO_CONFIG.MAX_ROYALTY_GAMES);
  for (const game of activeTitles) {
    royaltyDec = royaltyDec.plus(toDecimal(game.hourlyRoyalty));
  }

  const salaryDec = toDecimal(GAME_STUDIO_CONFIG.STAFF.developer.hourlySalary)
    .times(studio.developers)
    .plus(toDecimal(GAME_STUDIO_CONFIG.STAFF.artist.hourlySalary).times(studio.artists));

  const nextEngineCost =
    studio.engineLevel >= GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL
      ? null
      : toMoneyString(
          toDecimal(GAME_STUDIO_CONFIG.ENGINE_UPGRADE_BASE_COST).times(
            toDecimal(GAME_STUDIO_CONFIG.ENGINE_UPGRADE_RATE).pow(studio.engineLevel - 1),
          ),
        );

  return {
    hourlyRoyalties: toMoneyString(royaltyDec),
    hourlySalaries: toMoneyString(salaryDec),
    hourlyNetProfit: toMoneyString(royaltyDec.minus(salaryDec)),
    nextEngineCost,
  };
}

export interface SaasMetrics {
  readonly capacity: number;
  readonly serverLoadRatio: number;
  readonly isOverloaded: boolean;
  readonly conversionRatio: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextRackCost: MoneyString | null;
  readonly nextFeatureCost: MoneyString | null;
  readonly nextGrowthCost: MoneyString;
}

export function getSaasMetrics(saas: SaasStartupState): SaasMetrics {
  const capacity = saas.serverRacks * SAAS_STARTUP_CONFIG.USERS_PER_RACK;
  const serverLoadRatio = saas.subscribers / Math.max(1, capacity);
  const isOverloaded = serverLoadRatio > SAAS_STARTUP_CONFIG.OVERLOAD_LOAD_THRESHOLD;

  const plan = SAAS_STARTUP_CONFIG.PLANS[saas.planTier];
  let conversionRatio: number;
  if (saas.productQuality >= plan.minQuality) {
    conversionRatio = Math.min(1.15, 0.85 + (saas.productQuality - plan.minQuality) * 0.005);
  } else {
    const deficit = plan.minQuality - saas.productQuality;
    conversionRatio = Math.max(0.15, 0.85 - deficit * 0.025);
  }

  const overloadMult = isOverloaded
    ? toDecimal(SAAS_STARTUP_CONFIG.OVERLOAD_PENALTY_MULTIPLIER)
    : toDecimal(1);

  const revDec = toDecimal(saas.subscribers)
    .times(toDecimal(plan.arpu))
    .times(toDecimal(conversionRatio))
    .times(overloadMult);

  const expDec = toDecimal(SAAS_STARTUP_CONFIG.RACK_HOURLY_COST)
    .times(saas.serverRacks)
    .plus(toDecimal(SAAS_STARTUP_CONFIG.ENGINEER_HOURLY_SALARY).times(saas.engineers));

  const nextRackCost =
    saas.serverRacks >= SAAS_STARTUP_CONFIG.MAX_RACKS
      ? null
      : toMoneyString(
          toDecimal(SAAS_STARTUP_CONFIG.RACK_UPGRADE_BASE_COST).times(
            toDecimal(SAAS_STARTUP_CONFIG.RACK_UPGRADE_RATE).pow(saas.serverRacks - 1),
          ),
        );

  const qualityStepsDone = Math.max(
    0,
    Math.floor((saas.productQuality - SAAS_STARTUP_CONFIG.INITIAL_QUALITY) / SAAS_STARTUP_CONFIG.FEATURE_QUALITY_GAIN),
  );
  const nextFeatureCost =
    saas.productQuality >= 100
      ? null
      : toMoneyString(
          toDecimal(SAAS_STARTUP_CONFIG.FEATURE_BASE_COST).times(
            toDecimal('1.22').pow(qualityStepsDone),
          ),
        );

  const nextGrowthCost = toMoneyString(
    toDecimal(SAAS_STARTUP_CONFIG.GROWTH_BASE_COST).times(
      toDecimal('1.18').pow(Math.max(0, saas.serverRacks - 1)),
    ),
  );

  return {
    capacity,
    serverLoadRatio,
    isOverloaded,
    conversionRatio,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextRackCost,
    nextFeatureCost,
    nextGrowthCost,
  };
}

export interface EvAutomakerMetrics {
  readonly activeModel: EvModelSpec;
  readonly unitSalePrice: MoneyString;
  readonly unitMfgCost: MoneyString;
  readonly unitProfit: MoneyString;
  readonly unitsPerHour: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextLineCost: MoneyString | null;
  readonly nextRdCost: MoneyString | null;
}

export function getEvAutomakerMetrics(ev: EvAutomakerState): EvAutomakerMetrics {
  const activeModel =
    EV_AUTOMAKER_CONFIG.MODELS.find((m) => m.id === ev.activeModelId) ??
    EV_AUTOMAKER_CONFIG.MODELS[0]!;
  const rdStep = Math.max(0, ev.batteryRdLevel - 1);
  const rdCostMult = Math.max(0.65, 1 - rdStep * EV_AUTOMAKER_CONFIG.RD_COST_REDUCTION_PER_LEVEL);
  const rdPriceMult = 1 + rdStep * EV_AUTOMAKER_CONFIG.RD_PRICE_BOOST_PER_LEVEL;

  const unitSaleDec = toDecimal(activeModel.salePrice).times(toDecimal(rdPriceMult));
  const unitMfgDec = toDecimal(activeModel.mfgCost).times(toDecimal(rdCostMult));
  const unitProfitDec = unitSaleDec.minus(unitMfgDec);
  const unitsPerHour = ev.factoryLines * activeModel.unitsPerHourPerLine;

  const revDec = unitSaleDec.times(unitsPerHour);
  const expDec = unitMfgDec
    .times(unitsPerHour)
    .plus(toDecimal(EV_AUTOMAKER_CONFIG.LINE_HOURLY_OVERHEAD).times(ev.factoryLines));

  const nextLineCost =
    ev.factoryLines >= EV_AUTOMAKER_CONFIG.MAX_LINES
      ? null
      : toMoneyString(
          toDecimal(EV_AUTOMAKER_CONFIG.LINE_UPGRADE_BASE_COST).times(
            toDecimal(EV_AUTOMAKER_CONFIG.LINE_UPGRADE_RATE).pow(ev.factoryLines - 1),
          ),
        );

  const nextRdCost =
    ev.batteryRdLevel >= EV_AUTOMAKER_CONFIG.MAX_BATTERY_RD
      ? null
      : toMoneyString(
          toDecimal(EV_AUTOMAKER_CONFIG.RD_BASE_COST).times(
            toDecimal(EV_AUTOMAKER_CONFIG.RD_COST_RATE).pow(ev.batteryRdLevel - 1),
          ),
        );

  return {
    activeModel,
    unitSalePrice: toMoneyString(unitSaleDec),
    unitMfgCost: toMoneyString(unitMfgDec),
    unitProfit: toMoneyString(unitProfitDec),
    unitsPerHour,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextLineCost,
    nextRdCost,
  };
}

export interface EsportsMetrics {
  readonly teamPower: number;
  readonly arenaCapacity: number;
  readonly hourlySponsorRevenue: MoneyString;
  readonly hourlyArenaRevenue: MoneyString;
  readonly hourlySalaries: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextArenaCost: MoneyString | null;
}

export function getEsportsMetrics(esports: EsportsClubState): EsportsMetrics {
  let rawSkill = 0;
  let salaryDec = toDecimal(0);
  for (const player of esports.roster) {
    rawSkill += player.skill;
    salaryDec = salaryDec.plus(toDecimal(player.hourlySalary));
  }
  const teamPower = Math.min(100, rawSkill);
  const arenaCapacity = esports.arenaLevel * 2500;

  const powerBoost = toDecimal(1).plus(toDecimal(teamPower).times('0.015'));
  const sponsorDec = toDecimal(esports.fans)
    .times('8.00')
    .plus(toDecimal(esports.trophies).times('15000.00'))
    .times(powerBoost);

  const attendanceFactor = Math.min(1.5, 0.4 + esports.fans / 40_000);
  const arenaRevDec = toDecimal(esports.arenaLevel)
    .times('18000.00')
    .times(toDecimal(attendanceFactor));

  const overheadDec = toDecimal(ESPORTS_CLUB_CONFIG.ARENA_HOURLY_OVERHEAD_PER_LEVEL).times(
    esports.arenaLevel,
  );
  const totalExpDec = salaryDec.plus(overheadDec);
  const netDec = sponsorDec.plus(arenaRevDec).minus(totalExpDec);

  const nextArenaCost =
    esports.arenaLevel >= ESPORTS_CLUB_CONFIG.MAX_ARENA_LEVEL
      ? null
      : toMoneyString(
          toDecimal(ESPORTS_CLUB_CONFIG.ARENA_UPGRADE_BASE_COST).times(
            toDecimal(ESPORTS_CLUB_CONFIG.ARENA_UPGRADE_RATE).pow(esports.arenaLevel - 1),
          ),
        );

  return {
    teamPower,
    arenaCapacity,
    hourlySponsorRevenue: toMoneyString(sponsorDec),
    hourlyArenaRevenue: toMoneyString(arenaRevDec),
    hourlySalaries: toMoneyString(totalExpDec),
    hourlyNetProfit: toMoneyString(netDec),
    nextArenaCost,
  };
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
  if (business.mergerId) {
    const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
    const stage = business.mergerStage ?? 1;
    if (!blueprint || stage >= blueprint.stageMultipliers.length) {
      return null;
    }
    return toMoneyString(
      toDecimal(blueprint.stageUpgradeBaseCost).times(toDecimal('1.85').pow(stage - 1)),
    );
  }

  if (business.sectorId === 'coffee_chain' && business.coffeeState) {
    return getCoffeeChainMetrics(business.coffeeState).nextBranchCost;
  }

  if (business.sectorId === 'game_studio' && business.gameStudioState) {
    return getGameStudioMetrics(business.gameStudioState).nextEngineCost;
  }

  if (business.sectorId === 'saas_startup' && business.saasState) {
    return getSaasMetrics(business.saasState).nextRackCost;
  }

  if (business.sectorId === 'ev_automaker' && business.evState) {
    return getEvAutomakerMetrics(business.evState).nextLineCost;
  }

  if (business.sectorId === 'esports_club' && business.esportsState) {
    return getEsportsMetrics(business.esportsState).nextArenaCost;
  }

  return null;
}

function resolveRawBusinessBaseline(
  business: BusinessEntity,
): {
  readonly rawRevenue: InstanceType<typeof MoneyDecimal>;
  readonly rawExpense: InstanceType<typeof MoneyDecimal>;
} {
  if (business.mergerId) {
    const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
    const stageIdx = Math.max(0, (business.mergerStage ?? 1) - 1);
    const multStr = blueprint?.stageMultipliers[stageIdx] ?? '1.00';
    return {
      rawRevenue: toDecimal(business.baseHourlyRevenue).times(toDecimal(multStr)),
      rawExpense: toDecimal(business.baseHourlyExpense).times(toDecimal(multStr)),
    };
  }

  if (business.sectorId === 'coffee_chain' && business.coffeeState) {
    const metrics = getCoffeeChainMetrics(business.coffeeState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  }

  if (business.sectorId === 'game_studio' && business.gameStudioState) {
    const metrics = getGameStudioMetrics(business.gameStudioState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRoyalties),
      rawExpense: toDecimal(metrics.hourlySalaries),
    };
  }

  if (business.sectorId === 'saas_startup' && business.saasState) {
    const metrics = getSaasMetrics(business.saasState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  }

  if (business.sectorId === 'ev_automaker' && business.evState) {
    const metrics = getEvAutomakerMetrics(business.evState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  }

  if (business.sectorId === 'esports_club' && business.esportsState) {
    const metrics = getEsportsMetrics(business.esportsState);
    return {
      rawRevenue: toDecimal(metrics.hourlySponsorRevenue).plus(
        toDecimal(metrics.hourlyArenaRevenue),
      ),
      rawExpense: toDecimal(metrics.hourlySalaries),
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
  allBusinesses: readonly BusinessEntity[] = [],
): {
  readonly revenue: InstanceType<typeof MoneyDecimal>;
  readonly expense: InstanceType<typeof MoneyDecimal>;
  readonly net: InstanceType<typeof MoneyDecimal>;
} {
  const { rawRevenue, rawExpense } = resolveRawBusinessBaseline(business);

  const cycleMult = toDecimal(CYCLE_REVENUE_MULTIPLIERS[economy.cyclePhase]);
  const sectorMult = toDecimal(economy.sectorMultipliers[business.sectorId] ?? 1);
  const strategyRevMult = toDecimal(STRATEGY_REVENUE_MULTIPLIERS[business.strategy]);
  const strategyExpMult = toDecimal(STRATEGY_EXPENSE_MULTIPLIERS[business.strategy]);
  const laborMult = toDecimal(economy.laborCostIndex);
  const inflationMult = toDecimal(1).plus(toDecimal(economy.inflationRateAnnual).times('0.5'));
  const synergyMult = business.mergerId
    ? toDecimal(1)
    : getSynergyRevenueMultiplier(business.sectorId, allBusinesses);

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
    .times(synergyMult)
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
  allBusinesses: readonly BusinessEntity[] = [],
): BusinessHourlyNumbers {
  const exact = computeBusinessHourlyExact(business, economy, atMs, allBusinesses);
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
): MoneyString | null {
  if (getBusinessUpgradeCost(business) === null) {
    return null;
  }

  let simulatedNext: BusinessEntity = business;
  if (business.mergerId) {
    simulatedNext = {
      ...business,
      mergerStage: (business.mergerStage ?? 1) + 1,
    };
  } else if (business.sectorId === 'coffee_chain' && business.coffeeState) {
    simulatedNext = {
      ...business,
      coffeeState: {
        ...business.coffeeState,
        branches: business.coffeeState.branches + 1,
        reputation: Math.min(
          100,
          business.coffeeState.reputation + COFFEE_CHAIN_CONFIG.BRANCH_REP_GAIN,
        ),
      },
    };
  } else if (business.sectorId === 'game_studio' && business.gameStudioState) {
    simulatedNext = {
      ...business,
      gameStudioState: {
        ...business.gameStudioState,
        engineLevel: business.gameStudioState.engineLevel + 1,
      },
    };
  } else if (business.sectorId === 'saas_startup' && business.saasState) {
    simulatedNext = {
      ...business,
      saasState: {
        ...business.saasState,
        serverRacks: business.saasState.serverRacks + 1,
      },
    };
  } else if (business.sectorId === 'ev_automaker' && business.evState) {
    simulatedNext = {
      ...business,
      evState: {
        ...business.evState,
        factoryLines: business.evState.factoryLines + 1,
      },
    };
  } else if (business.sectorId === 'esports_club' && business.esportsState) {
    simulatedNext = {
      ...business,
      esportsState: {
        ...business.esportsState,
        arenaLevel: business.esportsState.arenaLevel + 1,
      },
    };
  }

  const currentNet = computeBusinessHourlyExact(
    business,
    economy,
    economy.lastUpdatedAtMs,
    allBusinesses,
  ).net;
  const nextNet = computeBusinessHourlyExact(
    simulatedNext,
    economy,
    economy.lastUpdatedAtMs,
    allBusinesses,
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
    const exact = computeBusinessHourlyExact(business, state.economy, atMs, state.businesses);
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
    const exact = computeBusinessHourlyExact(business, state.economy, atMs, state.businesses);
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

export interface ResidenceVaultSummary {
  readonly estateValue: MoneyString;
  readonly securityValue: MoneyString;
  readonly vaultValue: MoneyString;
  readonly totalValue: MoneyString;
  readonly usedSlots: number;
  readonly maxSlots: number;
  readonly nextSecurityCost: MoneyString | null;
}

export function getResidenceVaultSummary(residence: ResidenceState): ResidenceVaultSummary {
  const estateSpec = residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === residence.estateId)
    : undefined;
  const estateValue = estateSpec ? estateSpec.price : ZERO_MONEY;
  const maxSlots = estateSpec ? estateSpec.vaultCapacity : 0;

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
  let usedSlots = 0;
  for (const asset of VAULT_ASSET_CATALOG) {
    const qty = residence.vaultAssets[asset.id] ?? 0;
    if (qty > 0) {
      usedSlots += qty;
      vaultDec = vaultDec.plus(toDecimal(asset.pricePerUnit).times(qty));
    }
  }

  const securityValue = toMoneyString(securityDec);
  const vaultValue = toMoneyString(vaultDec);
  const totalValue = addMoney(addMoney(estateValue, securityValue), vaultValue);

  return {
    estateValue,
    securityValue,
    vaultValue,
    totalValue,
    usedSlots,
    maxSlots,
    nextSecurityCost: getSecurityUpgradeCost(residence),
  };
}

export function getResidenceValuation(residence: ResidenceState): MoneyString {
  return getResidenceVaultSummary(residence).totalValue;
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
  const residence = getResidenceValuation(state.residence);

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
