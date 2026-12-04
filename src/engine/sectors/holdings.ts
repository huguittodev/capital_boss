import { MERGER_BLUEPRINTS } from '@/config/businesses';

import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
} from '../money';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  BusinessEntity,
  EngineResult,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export const holdingSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: () => {
    throw new Error('Holdings must be created via executeBusinessMerger');
  },
  getUpgradeCost: (business) => {
    const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
    const stage = business.mergerStage ?? 1;
    if (!blueprint || stage >= blueprint.stageMultipliers.length) {
      return null;
    }
    return toMoneyString(
      toDecimal(blueprint.stageUpgradeBaseCost).times(toDecimal('1.85').pow(stage - 1)),
    );
  },
  simulateNextUpgrade: (business) => {
    const nextStage = (business.mergerStage ?? 1) + 1;
    return {
      ...business,
      level: nextStage,
      mergerStage: nextStage,
      employees: business.employees + 25,
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = holdingSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
    const stageIdx = Math.max(0, (business.mergerStage ?? 1) - 1);
    const multStr = blueprint?.stageMultipliers[stageIdx] ?? '1.00';
    return {
      rawRevenue: toDecimal(business.baseHourlyRevenue).times(toDecimal(multStr)),
      rawExpense: toDecimal(business.baseHourlyExpense).times(toDecimal(multStr)),
    };
  },
};

export function executeBusinessMerger(
  state: GameState,
  blueprintId: string,
  customName: string | undefined,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
}> {
  const blueprint = MERGER_BLUEPRINTS.find((b) => b.id === blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const consumedIds = new Set<string>();
  let consumedEmployees = 0;
  let consumedValuation = ZERO_MONEY;

  for (const req of blueprint.requirements) {
    const matches = state.businesses.filter(
      (b) =>
        !consumedIds.has(b.id) &&
        !b.mergerId &&
        b.sectorId === req.sectorId &&
        b.level >= req.minLevel,
    );
    if (matches.length < req.count) {
      return { ok: false, reason: 'requirements_not_met', state };
    }
    for (let i = 0; i < req.count; i += 1) {
      const picked = matches[i];
      if (!picked) {
        return { ok: false, reason: 'requirements_not_met', state };
      }
      consumedIds.add(picked.id);
      consumedEmployees += picked.employees;
      consumedValuation = addMoney(consumedValuation, picked.valuation);
    }
  }

  if (!gteMoney(state.profile.balance, blueprint.openingInvestment)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const trimName = customName?.trim();
  const cleanName = trimName && trimName.length > 0 ? trimName : blueprint.id;

  const [mergedId, rngAfterId] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    `merger-${blueprint.id}`,
    nowMs,
  );
  const hourlyExpense = toMoneyString(toDecimal(blueprint.potentialHourlyIncome).times('0.18'));
  const totalValuation = addMoney(blueprint.openingInvestment, consumedValuation);

  const mergedBusiness: BusinessEntity = {
    id: mergedId,
    name: cleanName,
    sectorId: blueprint.resultSectorId,
    level: 1,
    employees: Math.max(40, consumedEmployees),
    initialCapital: blueprint.openingInvestment,
    baseHourlyRevenue: blueprint.potentialHourlyIncome,
    baseHourlyExpense: hourlyExpense,
    reputation: 75,
    marketShare: 0.08,
    debt: ZERO_MONEY,
    valuation: totalValuation,
    strategy: 'balanced',
    mergerId: blueprint.id,
    mergerStage: 1,
    createdAtMs: nowMs,
  };

  const remainingBusinesses = state.businesses.filter((b) => !consumedIds.has(b.id));
  const nextBalance = subMoney(state.profile.balance, blueprint.openingInvestment);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'business_merger',
    subMoney(ZERO_MONEY, blueprint.openingInvestment),
    nextBalance,
    nowMs,
    mergedBusiness.id,
  );

  return {
    ok: true,
    business: mergedBusiness,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: [...remainingBusinesses, mergedBusiness],
      ...withDomainRng(state, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
