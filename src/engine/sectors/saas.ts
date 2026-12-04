import { SAAS_STARTUP_CONFIG } from '@/config/businesses';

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
  SaasPlanTier,
  SaasStartupState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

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
    Math.floor(
      (saas.productQuality - SAAS_STARTUP_CONFIG.INITIAL_QUALITY) /
        SAAS_STARTUP_CONFIG.FEATURE_QUALITY_GAIN,
    ),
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

export const saasSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = SAAS_STARTUP_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'saas_startup',
        level: 1,
        employees: 1,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: SAAS_STARTUP_CONFIG.RACK_HOURLY_COST,
        reputation: 45,
        marketShare: 0.02,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        saasState: {
          productQuality: SAAS_STARTUP_CONFIG.INITIAL_QUALITY,
          serverRacks: 1,
          engineers: 1,
          subscribers: SAAS_STARTUP_CONFIG.INITIAL_SUBSCRIBERS,
          planTier: 'starter',
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.saasState ? getSaasMetrics(business.saasState).nextRackCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.saasState) return business;
    const nextRacks = business.saasState.serverRacks + 1;
    return {
      ...business,
      level: nextRacks,
      saasState: {
        ...business.saasState,
        serverRacks: nextRacks,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.saasState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = saasSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.saasState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getSaasMetrics(business.saasState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function shipSaasFeature(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const metrics = getSaasMetrics(current.saasState);
  if (metrics.nextFeatureCost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, metrics.nextFeatureCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const saas = current.saasState;
  const gain = SAAS_STARTUP_CONFIG.FEATURE_QUALITY_GAIN + Math.floor(saas.engineers / 3);
  const nextQuality = Math.min(100, saas.productQuality + gain);
  const addedSubs = 150 + saas.engineers * 25;

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextFeatureCost).times('0.70')),
    ),
    saasState: {
      ...saas,
      productQuality: nextQuality,
      subscribers: saas.subscribers + addedSubs,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextFeatureCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'saas_action',
    subMoney(ZERO_MONEY, metrics.nextFeatureCost),
    nextBalance,
    nowMs,
    `${businessId}-feature`,
  );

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

export function runSaasGrowthCampaign(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly addedSubscribers: number; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const saas = current.saasState;
  const metrics = getSaasMetrics(saas);
  if (!gteMoney(state.profile.balance, metrics.nextGrowthCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const addedSubscribers = Math.round(
    SAAS_STARTUP_CONFIG.GROWTH_BASE_USERS *
      (1 + saas.engineers * 0.2) *
      (0.7 + saas.productQuality / 100),
  );

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextGrowthCost).times('0.50')),
    ),
    saasState: {
      ...saas,
      subscribers: saas.subscribers + addedSubscribers,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextGrowthCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'saas_action',
    subMoney(ZERO_MONEY, metrics.nextGrowthCost),
    nextBalance,
    nowMs,
    `${businessId}-growth`,
  );

  return {
    ok: true,
    addedSubscribers,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function hireSaasEngineer(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.saasState.engineers >= SAAS_STARTUP_CONFIG.MAX_ENGINEERS) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  const cost = SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    saasState: {
      ...current.saasState,
      engineers: current.saasState.engineers + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'saas_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${businessId}-eng`,
  );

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

export function setSaasPlanTier(
  state: GameState,
  businessId: string,
  planTier: SaasPlanTier,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const updated: BusinessEntity = {
    ...current,
    saasState: {
      ...current.saasState,
      planTier,
    },
  };

  return {
    ok: true,
    business: updated,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
    },
  };
}
