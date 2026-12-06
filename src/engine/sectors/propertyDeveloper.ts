import {
  PROPERTY_DEVELOPER_CONFIG,
  findPropertyBlueprintSpec,
} from '@/config/block3dSectors';

import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { createSequencedTransaction } from '../txHelpers';
import type {
  BusinessEntity,
  EngineResult,
  GameState,
  PropertyBlueprintId,
  PropertyDeveloperState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface PropertyDeveloperMetrics {
  readonly baseHourlyRevenue: MoneyString;
  readonly heldHourlyRent: MoneyString;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextLevelCost: MoneyString | null;
}

export function getPropertyDeveloperMetrics(
  dev: PropertyDeveloperState,
): PropertyDeveloperMetrics {
  const lvStep = Math.max(0, dev.developerLevel - 1);
  const baseRevDec = toDecimal(PROPERTY_DEVELOPER_CONFIG.BASE_HOURLY_REVENUE).times(
    toDecimal(PROPERTY_DEVELOPER_CONFIG.LEVEL_REVENUE_RATE).pow(lvStep),
  );
  const repMult = toDecimal(1).plus(toDecimal(dev.reputation).dividedBy(250));
  const scaledBaseRevDec = baseRevDec.times(repMult);
  const heldRentDec = toDecimal(dev.heldHourlyRent);
  const revDec = scaledBaseRevDec.plus(heldRentDec);

  const expDec = toDecimal(PROPERTY_DEVELOPER_CONFIG.BASE_HOURLY_EXPENSE).times(
    toDecimal(PROPERTY_DEVELOPER_CONFIG.LEVEL_EXPENSE_RATE).pow(lvStep),
  );

  const nextLevelCost =
    dev.developerLevel >= PROPERTY_DEVELOPER_CONFIG.MAX_LEVEL
      ? null
      : toMoneyString(
          toDecimal(PROPERTY_DEVELOPER_CONFIG.UPGRADE_BASE_COST).times(
            toDecimal(PROPERTY_DEVELOPER_CONFIG.UPGRADE_COST_RATE).pow(lvStep),
          ),
        );

  return {
    baseHourlyRevenue: toMoneyString(scaledBaseRevDec),
    heldHourlyRent: toMoneyString(heldRentDec),
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextLevelCost,
  };
}

export const propertyDeveloperSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = PROPERTY_DEVELOPER_CONFIG.OPENING_COST;
    const initial: PropertyDeveloperState = {
      developerLevel: 1,
      heldUnitsCount: 0,
      heldHourlyRent: ZERO_MONEY,
      completedProjects: 0,
      activeProject: null,
      reputation: 45,
    };
    const metrics = getPropertyDeveloperMetrics(initial);
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'property_developer',
        level: 1,
        employees: 16,
        initialCapital: cost,
        baseHourlyRevenue: metrics.hourlyRevenue,
        baseHourlyExpense: metrics.hourlyExpense,
        reputation: 45,
        marketShare: 0.01,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        propertyDeveloperState: initial,
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.propertyDeveloperState
      ? getPropertyDeveloperMetrics(business.propertyDeveloperState).nextLevelCost
      : null,
  simulateNextUpgrade: (business) => {
    if (!business.propertyDeveloperState) return business;
    const nextLv = Math.min(
      PROPERTY_DEVELOPER_CONFIG.MAX_LEVEL,
      business.propertyDeveloperState.developerLevel + 1,
    );
    const nextRep = Math.min(100, business.propertyDeveloperState.reputation + 4);
    return {
      ...business,
      level: nextLv,
      employees: business.employees + 10,
      reputation: nextRep,
      propertyDeveloperState: {
        ...business.propertyDeveloperState,
        developerLevel: nextLv,
        reputation: nextRep,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.propertyDeveloperState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = propertyDeveloperSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.propertyDeveloperState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getPropertyDeveloperMetrics(business.propertyDeveloperState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function startPropertyDevelopment(
  state: GameState,
  businessId: string,
  blueprintId: PropertyBlueprintId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'property_developer' || !current.propertyDeveloperState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const dev = current.propertyDeveloperState;
  if (dev.activeProject !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const spec = findPropertyBlueprintSpec(blueprintId);
  if (dev.developerLevel < spec.minLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, spec.buildCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.buildCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'developer_action',
    subMoney(ZERO_MONEY, spec.buildCost),
    nextBalance,
    nowMs,
    `${businessId}-build-${blueprintId}`,
  );

  const updated: BusinessEntity = {
    ...current,
    propertyDeveloperState: {
      ...dev,
      activeProject: {
        blueprintId,
        startedAtMs: nowMs,
        completesAtMs: nowMs + spec.durationSeconds * 1000,
      },
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function claimPropertyDevelopment(
  state: GameState,
  businessId: string,
  disposition: 'sell' | 'hold',
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction?: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'property_developer' || !current.propertyDeveloperState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const dev = current.propertyDeveloperState;
  if (!dev.activeProject) {
    return { ok: false, reason: 'project_not_ready', state };
  }
  if (nowMs < dev.activeProject.completesAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }

  const spec = findPropertyBlueprintSpec(dev.activeProject.blueprintId);
  if (
    disposition === 'hold' &&
    dev.heldUnitsCount >= PROPERTY_DEVELOPER_CONFIG.MAX_HELD_DEVELOPMENTS
  ) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const nextRep = Math.min(100, dev.reputation + spec.repGain);
  if (disposition === 'sell') {
    const nextBalance = addMoney(state.profile.balance, spec.instantSellPayout);
    const [transaction, nextTxSeq] = createSequencedTransaction(
      state.profile.nextTxSeq,
      'developer_action',
      spec.instantSellPayout,
      nextBalance,
      nowMs,
      `${businessId}-sell-${spec.id}`,
    );

    const updated: BusinessEntity = {
      ...current,
      reputation: nextRep,
      propertyDeveloperState: {
        ...dev,
        completedProjects: dev.completedProjects + 1,
        activeProject: null,
        reputation: nextRep,
      },
    };

    return {
      ok: true,
      transaction,
      state: {
        ...state,
        profile: {
          ...state.profile,
          balance: nextBalance,
          totalEarnedLifetime: addMoney(state.profile.totalEarnedLifetime, spec.instantSellPayout),
          nextTxSeq,
        },
        businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
        lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
      },
    };
  }

  // Zero net-worth inflation exploit: held development adds 0.85x construction cost to valuation
  const valGain = toMoneyString(toDecimal(spec.buildCost).times('0.85'));
  const updated: BusinessEntity = {
    ...current,
    reputation: nextRep,
    valuation: addMoney(current.valuation, valGain),
    propertyDeveloperState: {
      ...dev,
      heldUnitsCount: dev.heldUnitsCount + 1,
      heldHourlyRent: addMoney(dev.heldHourlyRent, spec.holdHourlyRent),
      completedProjects: dev.completedProjects + 1,
      activeProject: null,
      reputation: nextRep,
    },
  };

  return {
    ok: true,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
