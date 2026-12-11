import { STREET_STAND_CONFIG } from '@/config/businesses';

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
  StreetStandState,
  StreetStandUpgradeId,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface StreetStandMetrics {
  readonly recommendedClerks: number;
  readonly serviceQualityRatio: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextStandCost: MoneyString | null;
}

export function getStreetStandMetrics(stand: StreetStandState): StreetStandMetrics {
  const recommendedClerks = stand.stands * STREET_STAND_CONFIG.CLERKS_PER_STAND;
  const staffingRatio = Math.min(1, stand.clerks / Math.max(1, recommendedClerks));
  const serviceQualityRatio = 0.6 + 0.4 * staffingRatio;

  let upgradeBonus = toDecimal(1);
  for (const id of stand.unlockedUpgrades) {
    const spec = STREET_STAND_CONFIG.UPGRADES.find((u) => u.id === id);
    if (spec) {
      upgradeBonus = upgradeBonus.plus(toDecimal(spec.revenueBonus));
    }
  }

  const repMult = toDecimal(1).plus(toDecimal(stand.reputation).dividedBy(200));

  const revDec = toDecimal(STREET_STAND_CONFIG.BASE_HOURLY_REVENUE_PER_STAND)
    .times(stand.stands)
    .times(upgradeBonus)
    .times(repMult)
    .times(toDecimal(serviceQualityRatio));

  const expDec = toDecimal(STREET_STAND_CONFIG.BASE_HOURLY_EXPENSE_PER_STAND)
    .times(stand.stands)
    .plus(toDecimal(STREET_STAND_CONFIG.CLERK_HOURLY_WAGE).times(stand.clerks));

  const netDec = revDec.minus(expDec);

  const nextStandCost =
    stand.stands >= STREET_STAND_CONFIG.MAX_STANDS
      ? null
      : toMoneyString(
          toDecimal(STREET_STAND_CONFIG.STAND_UPGRADE_BASE_COST).times(
            toDecimal(STREET_STAND_CONFIG.STAND_UPGRADE_RATE).pow(stand.stands - 1),
          ),
        );

  return {
    recommendedClerks,
    serviceQualityRatio,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(netDec),
    nextStandCost,
  };
}

export const streetStandSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = STREET_STAND_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'street_stand',
        level: 1,
        employees: STREET_STAND_CONFIG.CLERKS_PER_STAND,
        initialCapital: cost,
        baseHourlyRevenue: STREET_STAND_CONFIG.BASE_HOURLY_REVENUE_PER_STAND,
        baseHourlyExpense: STREET_STAND_CONFIG.BASE_HOURLY_EXPENSE_PER_STAND,
        reputation: STREET_STAND_CONFIG.INITIAL_REPUTATION,
        marketShare: 0.005,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        streetStandState: {
          stands: 1,
          clerks: STREET_STAND_CONFIG.CLERKS_PER_STAND,
          unlockedUpgrades: [],
          reputation: STREET_STAND_CONFIG.INITIAL_REPUTATION,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.streetStandState ? getStreetStandMetrics(business.streetStandState).nextStandCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.streetStandState) return business;
    const nextStands = business.streetStandState.stands + 1;
    const nextRep = Math.min(
      100,
      business.streetStandState.reputation + STREET_STAND_CONFIG.STAND_REP_GAIN,
    );
    return {
      ...business,
      level: nextStands,
      reputation: nextRep,
      streetStandState: {
        ...business.streetStandState,
        stands: nextStands,
        reputation: nextRep,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.streetStandState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = streetStandSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.streetStandState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getStreetStandMetrics(business.streetStandState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function hireStreetStandClerk(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'street_stand' || !current.streetStandState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const cost = STREET_STAND_CONFIG.CLERK_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(cost).times('0.50'))),
    streetStandState: {
      ...current.streetStandState,
      clerks: current.streetStandState.clerks + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'street_stand_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    businessId,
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

export function fireStreetStandClerk(
  state: GameState,
  businessId: string,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'street_stand' || !current.streetStandState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.streetStandState.clerks <= 0) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: Math.max(0, current.employees - 1),
    streetStandState: {
      ...current.streetStandState,
      clerks: current.streetStandState.clerks - 1,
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

export function unlockStreetStandUpgrade(
  state: GameState,
  businessId: string,
  upgradeId: StreetStandUpgradeId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'street_stand' || !current.streetStandState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.streetStandState.unlockedUpgrades.includes(upgradeId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = STREET_STAND_CONFIG.UPGRADES.find((u) => u.id === upgradeId);
  if (!spec) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (!gteMoney(state.profile.balance, spec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextRep = Math.min(
    100,
    current.streetStandState.reputation + STREET_STAND_CONFIG.UPGRADE_REP_GAIN,
  );
  const updated: BusinessEntity = {
    ...current,
    reputation: nextRep,
    valuation: addMoney(current.valuation, spec.unlockCost),
    streetStandState: {
      ...current.streetStandState,
      reputation: nextRep,
      unlockedUpgrades: [...current.streetStandState.unlockedUpgrades, upgradeId],
    },
  };

  const nextBalance = subMoney(state.profile.balance, spec.unlockCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'street_stand_action',
    subMoney(ZERO_MONEY, spec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-${upgradeId}`,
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
