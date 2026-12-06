import {
  GLOBAL_AIRLINE_CONFIG,
  canAircraftFlyRoute,
  createZeroFleetCounts,
  findAirlineAircraftSpec,
  findAirlineRegionSpec,
  findAirlineRouteSpec,
  findAirlineServiceModelSpec,
  getAirlineFleetCapacity,
} from '@/config/globalAirline';

import {
  ZERO_MONEY,
  addMoney,
  gtMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { createSequencedTransaction } from '../txHelpers';
import type {
  AirlineActiveRoute,
  AirlineAircraftClassId,
  AirlineFleetCounts,
  AirlineRegionId,
  AirlineServiceModelId,
  BusinessEntity,
  EngineResult,
  GameState,
  GlobalAirlineState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface RouteHourlyEconomics {
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly assignedCount: number;
  readonly maxAircraft: number;
}

export interface AirlineMetrics {
  readonly fleetCapacity: number;
  readonly totalAircraft: number;
  readonly assignedAircraft: number;
  readonly idleAircraft: number;
  readonly activeRoutesCount: number;
  readonly unlockedRegionsCount: number;
  readonly effectiveEfficiencyPct: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextHubUpgradeCost: MoneyString | null;
  readonly maintenanceCost: MoneyString;
}

export function getTotalFleetCount(fleet: AirlineFleetCounts): number {
  return (
    (fleet.regional ?? 0) +
    (fleet.narrowbody ?? 0) +
    (fleet.widebody ?? 0) +
    (fleet.freighter ?? 0)
  );
}

export function getAssignedFleetTotals(
  activeRoutes: readonly AirlineActiveRoute[],
): AirlineFleetCounts {
  let regional = 0;
  let narrowbody = 0;
  let widebody = 0;
  let freighter = 0;

  for (const route of activeRoutes) {
    regional += route.assignedFleet.regional ?? 0;
    narrowbody += route.assignedFleet.narrowbody ?? 0;
    widebody += route.assignedFleet.widebody ?? 0;
    freighter += route.assignedFleet.freighter ?? 0;
  }

  return { regional, narrowbody, widebody, freighter };
}

export function getIdleFleetCounts(airline: GlobalAirlineState): AirlineFleetCounts {
  const assigned = getAssignedFleetTotals(airline.activeRoutes);
  return {
    regional: Math.max(0, (airline.ownedFleet.regional ?? 0) - assigned.regional),
    narrowbody: Math.max(0, (airline.ownedFleet.narrowbody ?? 0) - assigned.narrowbody),
    widebody: Math.max(0, (airline.ownedFleet.widebody ?? 0) - assigned.widebody),
    freighter: Math.max(0, (airline.ownedFleet.freighter ?? 0) - assigned.freighter),
  };
}

export function getAirlineMaintenanceCost(airline: GlobalAirlineState): MoneyString {
  const safeHealth = Math.max(
    GLOBAL_AIRLINE_CONFIG.MIN_SAFE_FLEET_HEALTH_PCT,
    Math.min(100, airline.fleetHealthPct),
  );
  const wearFraction = (100 - safeHealth) / 100;
  if (wearFraction <= 0) {
    return ZERO_MONEY;
  }

  let weightedUnits = 0;
  for (const spec of GLOBAL_AIRLINE_CONFIG.AIRCRAFT_CLASSES) {
    weightedUnits += (airline.ownedFleet[spec.id] ?? 0) * spec.maintWeight;
  }
  if (weightedUnits <= 0) {
    return ZERO_MONEY;
  }

  return toMoneyString(
    toDecimal(GLOBAL_AIRLINE_CONFIG.MAINTENANCE_COST_PER_AIRCRAFT_BASE)
      .times(toDecimal(weightedUnits))
      .times(toDecimal(wearFraction)),
  );
}

export function getRouteHourlyEconomics(
  route: AirlineActiveRoute,
  airline: GlobalAirlineState,
): RouteHourlyEconomics {
  const routeSpec = findAirlineRouteSpec(route.routeId);
  const modelSpec = findAirlineServiceModelSpec(route.serviceModel);
  const assignedCount = getTotalFleetCount(route.assignedFleet);

  if (!routeSpec || assignedCount === 0) {
    return {
      hourlyRevenue: ZERO_MONEY,
      hourlyExpense: ZERO_MONEY,
      hourlyNetProfit: ZERO_MONEY,
      assignedCount,
      maxAircraft: routeSpec?.maxAircraft ?? 6,
    };
  }

  const safeHealth = Math.max(
    GLOBAL_AIRLINE_CONFIG.MIN_SAFE_FLEET_HEALTH_PCT,
    Math.min(100, airline.fleetHealthPct),
  );
  const healthFactor = safeHealth / 100;
  const repMult = 1 + Math.max(0, Math.min(100, airline.reputation)) * 0.0015;

  let revDec = toDecimal(0);
  let expDec = toDecimal(0);

  for (const spec of GLOBAL_AIRLINE_CONFIG.AIRCRAFT_CLASSES) {
    const qty = route.assignedFleet[spec.id] ?? 0;
    if (qty <= 0) continue;

    const cargoMult = spec.cargoSpecialist ? modelSpec.freighterBonusMult : 1.0;
    const planeRev = toDecimal(spec.hourlyRevenue)
      .times(qty)
      .times(toDecimal(modelSpec.revMult))
      .times(toDecimal(routeSpec.demandMultiplier))
      .times(toDecimal(cargoMult))
      .times(toDecimal(healthFactor))
      .times(toDecimal(repMult));

    const planeExp = toDecimal(spec.hourlyCost)
      .times(qty)
      .times(toDecimal(modelSpec.costMult));

    revDec = revDec.plus(planeRev);
    expDec = expDec.plus(planeExp);
  }

  const revStr = toMoneyString(revDec);
  const expStr = toMoneyString(expDec);
  return {
    hourlyRevenue: revStr,
    hourlyExpense: expStr,
    hourlyNetProfit: subMoney(revStr, expStr),
    assignedCount,
    maxAircraft: routeSpec.maxAircraft,
  };
}

export function getAirlineMetrics(airline: GlobalAirlineState): AirlineMetrics {
  const fleetCapacity = getAirlineFleetCapacity(airline.hubLevel);
  const totalAircraft = getTotalFleetCount(airline.ownedFleet);
  const assignedFleet = getAssignedFleetTotals(airline.activeRoutes);
  const assignedAircraft = getTotalFleetCount(assignedFleet);
  const idleAircraft = Math.max(0, totalAircraft - assignedAircraft);

  let totalRevDec = toDecimal(0);
  let totalExpDec = toDecimal(GLOBAL_AIRLINE_CONFIG.HUB_HOURLY_OVERHEAD_BASE).times(
    toDecimal(GLOBAL_AIRLINE_CONFIG.HUB_OVERHEAD_RATE).pow(Math.max(0, airline.hubLevel - 1)),
  );

  for (const route of airline.activeRoutes) {
    const econ = getRouteHourlyEconomics(route, airline);
    totalRevDec = totalRevDec.plus(toDecimal(econ.hourlyRevenue));
    totalExpDec = totalExpDec.plus(toDecimal(econ.hourlyExpense));
  }

  const nextHubUpgradeCost =
    airline.hubLevel >= GLOBAL_AIRLINE_CONFIG.MAX_HUB_LEVEL
      ? null
      : toMoneyString(
          toDecimal(GLOBAL_AIRLINE_CONFIG.HUB_UPGRADE_BASE_COST).times(
            toDecimal(GLOBAL_AIRLINE_CONFIG.HUB_UPGRADE_COST_RATE).pow(airline.hubLevel - 1),
          ),
        );

  const safeHealth = Math.round(
    Math.max(
      GLOBAL_AIRLINE_CONFIG.MIN_SAFE_FLEET_HEALTH_PCT,
      Math.min(100, airline.fleetHealthPct),
    ),
  );

  return {
    fleetCapacity,
    totalAircraft,
    assignedAircraft,
    idleAircraft,
    activeRoutesCount: airline.activeRoutes.length,
    unlockedRegionsCount: airline.unlockedRegions.length,
    effectiveEfficiencyPct: safeHealth,
    hourlyRevenue: toMoneyString(totalRevDec),
    hourlyExpense: toMoneyString(totalExpDec),
    hourlyNetProfit: toMoneyString(totalRevDec.minus(totalExpDec)),
    nextHubUpgradeCost,
    maintenanceCost: getAirlineMaintenanceCost(airline),
  };
}

export const globalAirlineSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = GLOBAL_AIRLINE_CONFIG.OPENING_COST;
    const starterFleet: AirlineFleetCounts = {
      ...createZeroFleetCounts(),
      regional: 1,
    };
    const starterRoute: AirlineActiveRoute = {
      routeId: 'mad_lhr',
      serviceModel: 'low_cost',
      assignedFleet: { ...createZeroFleetCounts(), regional: 1 },
      openedAtMs: nowMs,
    };

    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'global_airline',
        level: 1,
        employees: 24,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: GLOBAL_AIRLINE_CONFIG.HUB_HOURLY_OVERHEAD_BASE,
        reputation: 55,
        marketShare: 0.02,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        airlineState: {
          hubLevel: 1,
          reputation: 55,
          fleetHealthPct: 100,
          unlockedRegions: ['europe'],
          ownedFleet: starterFleet,
          activeRoutes: [starterRoute],
          opsDirectorHired: false,
          opsDirectorAutoMaintain: true,
          lastOpsTickAtMs: nowMs,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.airlineState ? getAirlineMetrics(business.airlineState).nextHubUpgradeCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.airlineState) return business;
    const nextHub = Math.min(
      GLOBAL_AIRLINE_CONFIG.MAX_HUB_LEVEL,
      business.airlineState.hubLevel + 1,
    );
    return {
      ...business,
      level: nextHub,
      employees: business.employees + 18,
      reputation: Math.min(100, business.reputation + 3),
      airlineState: {
        ...business.airlineState,
        hubLevel: nextHub,
        reputation: Math.min(100, business.airlineState.reputation + 3),
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.airlineState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = globalAirlineSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.airlineState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getAirlineMetrics(business.airlineState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function unlockAirlineRegion(
  state: GameState,
  businessId: string,
  regionId: AirlineRegionId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const airline = current.airlineState;
  if (airline.unlockedRegions.includes(regionId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const regionSpec = findAirlineRegionSpec(regionId);
  if (airline.hubLevel < regionSpec.minHubLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, regionSpec.licenseCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, regionSpec.licenseCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'airline_action',
    subMoney(ZERO_MONEY, regionSpec.licenseCost),
    nextBalance,
    nowMs,
    `${businessId}-region-${regionId}`,
  );

  const valGain = toMoneyString(toDecimal(regionSpec.licenseCost).times('0.70'));
  const updatedBusiness: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, valGain),
    reputation: Math.min(100, airline.reputation + 4),
    airlineState: {
      ...airline,
      reputation: Math.min(100, airline.reputation + 4),
      unlockedRegions: [...airline.unlockedRegions, regionId],
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyAirlineAircraftBatch(
  state: GameState,
  businessId: string,
  aircraftClass: AirlineAircraftClassId,
  quantity: number,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const safeQty = Math.floor(quantity);
  if (!Number.isFinite(safeQty) || safeQty < 1 || safeQty > 50) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const airline = current.airlineState;
  const spec = findAirlineAircraftSpec(aircraftClass);
  if (airline.hubLevel < spec.unlockHubLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const capacity = getAirlineFleetCapacity(airline.hubLevel);
  const currentTotal = getTotalFleetCount(airline.ownedFleet);
  if (currentTotal + safeQty > capacity) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const totalCost = toMoneyString(toDecimal(spec.unitCost).times(safeQty));
  if (!gteMoney(state.profile.balance, totalCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, totalCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'airline_action',
    subMoney(ZERO_MONEY, totalCost),
    nextBalance,
    nowMs,
    `${businessId}-buy-${aircraftClass}x${safeQty}`,
  );

  const valBoost = toMoneyString(toDecimal(totalCost).times('0.80'));
  const updatedBusiness: BusinessEntity = {
    ...current,
    employees: current.employees + safeQty * 12,
    valuation: addMoney(current.valuation, valBoost),
    airlineState: {
      ...airline,
      ownedFleet: {
        ...airline.ownedFleet,
        [aircraftClass]: (airline.ownedFleet[aircraftClass] ?? 0) + safeQty,
      },
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function openAirlineRoute(
  state: GameState,
  businessId: string,
  routeId: string,
  serviceModel: AirlineServiceModelId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const routeSpec = findAirlineRouteSpec(routeId);
  if (!routeSpec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const airline = current.airlineState;
  if (airline.activeRoutes.some((r) => r.routeId === routeId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const regionsOk = routeSpec.requiredRegions.every((reg) =>
    airline.unlockedRegions.includes(reg),
  );
  if (!regionsOk) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  if (!gteMoney(state.profile.balance, routeSpec.openCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, routeSpec.openCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'airline_action',
    subMoney(ZERO_MONEY, routeSpec.openCost),
    nextBalance,
    nowMs,
    `${businessId}-route-${routeId}`,
  );

  const newRoute: AirlineActiveRoute = {
    routeId,
    serviceModel,
    assignedFleet: createZeroFleetCounts(),
    openedAtMs: nowMs,
  };

  const valBoost = toMoneyString(toDecimal(routeSpec.openCost).times('0.70'));
  const updatedBusiness: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, valBoost),
    reputation: Math.min(100, airline.reputation + 2),
    airlineState: {
      ...airline,
      reputation: Math.min(100, airline.reputation + 2),
      activeRoutes: [...airline.activeRoutes, newRoute],
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function assignAircraftToRoute(
  state: GameState,
  businessId: string,
  routeId: string,
  aircraftClass: AirlineAircraftClassId,
  delta: number,
): EngineResult<{ readonly airlineState: GlobalAirlineState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const safeDelta = Math.trunc(delta);
  if (!Number.isFinite(safeDelta) || safeDelta === 0) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const airline = current.airlineState;
  const route = airline.activeRoutes.find((r) => r.routeId === routeId);
  const routeSpec = findAirlineRouteSpec(routeId);
  if (!route || !routeSpec) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const currentAssignedOnRoute = route.assignedFleet[aircraftClass] ?? 0;
  const totalAssignedOnRoute = getTotalFleetCount(route.assignedFleet);

  if (safeDelta > 0) {
    if (!canAircraftFlyRoute(aircraftClass, routeSpec.distanceTier)) {
      return { ok: false, reason: 'requirement_not_met', state };
    }
    const idle = getIdleFleetCounts(airline);
    if ((idle[aircraftClass] ?? 0) < safeDelta) {
      return { ok: false, reason: 'requirement_not_met', state };
    }
    if (totalAssignedOnRoute + safeDelta > routeSpec.maxAircraft) {
      return { ok: false, reason: 'max_slots_reached', state };
    }
  } else {
    if (currentAssignedOnRoute < Math.abs(safeDelta)) {
      return { ok: false, reason: 'requirement_not_met', state };
    }
  }

  const nextRoutes = airline.activeRoutes.map((r) =>
    r.routeId === routeId
      ? {
          ...r,
          assignedFleet: {
            ...r.assignedFleet,
            [aircraftClass]: currentAssignedOnRoute + safeDelta,
          },
        }
      : r,
  );

  const nextAirline: GlobalAirlineState = {
    ...airline,
    activeRoutes: nextRoutes,
  };

  return {
    ok: true,
    airlineState: nextAirline,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, airlineState: nextAirline } : b,
      ),
    },
  };
}

export function setAirlineRouteModel(
  state: GameState,
  businessId: string,
  routeId: string,
  serviceModel: AirlineServiceModelId,
): EngineResult<{ readonly airlineState: GlobalAirlineState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const airline = current.airlineState;
  if (!airline.activeRoutes.some((r) => r.routeId === routeId)) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const nextAirline: GlobalAirlineState = {
    ...airline,
    activeRoutes: airline.activeRoutes.map((r) =>
      r.routeId === routeId ? { ...r, serviceModel } : r,
    ),
  };

  return {
    ok: true,
    airlineState: nextAirline,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, airlineState: nextAirline } : b,
      ),
    },
  };
}

export function maintainAirlineFleet(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const airline = current.airlineState;
  if (airline.fleetHealthPct >= 100) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  const cost = getAirlineMaintenanceCost(airline);
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'airline_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${businessId}-maint`,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    airlineState: {
      ...airline,
      fleetHealthPct: 100,
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function hireAirlineOpsDirector(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const airline = current.airlineState;
  if (airline.opsDirectorHired) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (airline.hubLevel < GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_UNLOCK_LEVEL) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const cost = GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'airline_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${businessId}-ops-director`,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    airlineState: {
      ...airline,
      opsDirectorHired: true,
      opsDirectorAutoMaintain: true,
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function toggleAirlineOpsDirectorAuto(
  state: GameState,
  businessId: string,
  enabled: boolean,
): EngineResult<{ readonly airlineState: GlobalAirlineState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'global_airline' || !current.airlineState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const airline = current.airlineState;
  if (!airline.opsDirectorHired) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const nextAirline: GlobalAirlineState = {
    ...airline,
    opsDirectorAutoMaintain: enabled,
  };

  return {
    ok: true,
    airlineState: nextAirline,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, airlineState: nextAirline } : b,
      ),
    },
  };
}

export function getNextAirlineBoundaryMs(
  airline: GlobalAirlineState,
  curMs: TimestampMs,
  endMs: TimestampMs,
): TimestampMs | null {
  const nextTick = airline.lastOpsTickAtMs + GLOBAL_AIRLINE_CONFIG.OPS_TICK_INTERVAL_MS;
  if (nextTick <= endMs) {
    return Math.max(curMs, nextTick);
  }
  return null;
}

export function stepAirlineAtBoundary(
  ctx: {
    readonly business: BusinessEntity;
    readonly balance: MoneyString;
    readonly nextTxSeq: number;
  },
  atMs: TimestampMs,
): {
  readonly business: BusinessEntity;
  readonly balance: MoneyString;
  readonly nextTxSeq: number;
  readonly changed: boolean;
} {
  let { business, balance, nextTxSeq } = ctx;
  const airline = business.airlineState;
  if (
    !airline ||
    atMs < airline.lastOpsTickAtMs + GLOBAL_AIRLINE_CONFIG.OPS_TICK_INTERVAL_MS
  ) {
    return { business, balance, nextTxSeq, changed: false };
  }

  const assignedCount = getTotalFleetCount(getAssignedFleetTotals(airline.activeRoutes));
  let nextHealth = airline.fleetHealthPct;

  if (assignedCount > 0) {
    nextHealth = Math.max(
      GLOBAL_AIRLINE_CONFIG.MIN_SAFE_FLEET_HEALTH_PCT,
      Math.round((nextHealth - GLOBAL_AIRLINE_CONFIG.WEAR_PER_OPS_TICK_PCT) * 10) / 10,
    );
  }

  let nextAirline: GlobalAirlineState = {
    ...airline,
    fleetHealthPct: nextHealth,
    lastOpsTickAtMs: atMs,
  };

  if (
    nextAirline.opsDirectorHired &&
    nextAirline.opsDirectorAutoMaintain &&
    nextAirline.fleetHealthPct <= GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_MAINTAIN_THRESHOLD_PCT
  ) {
    const maintCost = getAirlineMaintenanceCost(nextAirline);
    if (gtMoney(maintCost, ZERO_MONEY) && gteMoney(balance, maintCost)) {
      balance = subMoney(balance, maintCost);
      const [, seq] = createSequencedTransaction(
        nextTxSeq,
        'airline_action',
        subMoney(ZERO_MONEY, maintCost),
        balance,
        atMs,
        `${business.id}-auto-maint`,
      );
      nextTxSeq = seq;
      nextAirline = {
        ...nextAirline,
        fleetHealthPct: 100,
      };
    }
  }

  return {
    business: {
      ...business,
      airlineState: nextAirline,
    },
    balance,
    nextTxSeq,
    changed: true,
  };
}
