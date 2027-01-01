import {
  MERGER_BLUEPRINTS,
  MERGER_OPERATIONS_CATALOG,
  type MergedBusinessSectorId,
} from '@/config/businesses';

import { detachBusinessFromCorporateStructures } from '../corporateGroup';
import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { appendUniqueSectorHistory } from '../ownershipHistory';
import { nextFloat } from '../prng';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  ActiveMergerOperation,
  BusinessEntity,
  EngineResult,
  GameState,
  MergerOperationOutcome,
  MergerOperationQuality,
  MergerOperationsState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export const MAX_MERGER_PERMANENT_BONUS_PCT = 150;

export function createInitialMergerOpsState(): MergerOperationsState {
  return {
    completedOpsCount: 0,
    prestigePoints: 0,
    permanentOutputBonusPct: 0,
    activeOperation: null,
    lastOutcome: null,
  };
}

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
    const opsBonusPct = Math.min(
      MAX_MERGER_PERMANENT_BONUS_PCT,
      Math.max(0, business.mergerOps?.permanentOutputBonusPct ?? 0),
    );
    const opsMult = toDecimal(1).plus(toDecimal(opsBonusPct).dividedBy(100));
    return {
      rawRevenue: toDecimal(business.baseHourlyRevenue).times(toDecimal(multStr)).times(opsMult),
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
    mergerOps: createInitialMergerOpsState(),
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

  const consumedSectorIds = state.businesses
    .filter((b) => consumedIds.has(b.id))
    .map((b) => b.sectorId);

  let nextHoldings = state.holdings;
  let nextEcosystemLinks = state.ecosystemLinks;
  for (const consumedId of consumedIds) {
    const detached = detachBusinessFromCorporateStructures(
      nextHoldings,
      nextEcosystemLinks,
      consumedId,
    );
    nextHoldings = detached.holdings;
    nextEcosystemLinks = detached.ecosystemLinks;
  }

  return {
    ok: true,
    business: mergedBusiness,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: [...remainingBusinesses, mergedBusiness],
      holdings: nextHoldings,
      ecosystemLinks: nextEcosystemLinks,
      ownedSectorHistory: appendUniqueSectorHistory(
        state.ownedSectorHistory,
        ...consumedSectorIds,
        blueprint.resultSectorId,
      ),
      ...withDomainRng(state, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function startMergerOperation(
  state: GameState,
  businessId: string,
  operationId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly operation: ActiveMergerOperation;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || !current.mergerId) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const catalog = MERGER_OPERATIONS_CATALOG[current.sectorId as MergedBusinessSectorId];
  const spec = catalog?.find((op) => op.id === operationId);
  if (!spec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const stage = current.mergerStage ?? 1;
  if (stage < spec.minStage) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const ops = current.mergerOps ?? createInitialMergerOpsState();
  if (ops.activeOperation !== null) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  if (!gteMoney(state.profile.balance, spec.cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [opInstanceId, nextRng] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    'mop',
    nowMs,
  );

  const activeOperation: ActiveMergerOperation = {
    id: opInstanceId,
    operationId: spec.id,
    titleKey: spec.titleKey,
    cost: spec.cost,
    startedAtMs: nowMs,
    endsAtMs: nowMs + spec.durationSeconds * 1000,
    baseReward: spec.baseReward,
    permanentBonusPct: spec.permanentBonusPct,
  };

  const nextBalance = subMoney(state.profile.balance, spec.cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'merger_operation',
    subMoney(ZERO_MONEY, spec.cost),
    nextBalance,
    nowMs,
    activeOperation.id,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    mergerOps: {
      ...ops,
      activeOperation,
    },
  };

  return {
    ok: true,
    operation: activeOperation,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      ...withDomainRng(state, 'gameplay', nextRng),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function claimMergerOperation(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly outcome: MergerOperationOutcome;
  readonly payout: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || !current.mergerId) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const ops = current.mergerOps ?? createInitialMergerOpsState();
  const active = ops.activeOperation;
  if (!active || nowMs < active.endsAtMs) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const catalog = MERGER_OPERATIONS_CATALOG[current.sectorId as MergedBusinessSectorId];
  const spec = catalog?.find((op) => op.id === active.operationId);

  const [roll, nextRng] = nextFloat(getDomainRng(state, 'gameplay'));
  let qualityGrade: MergerOperationQuality = 'A';
  let rewardMult = '1.15';
  if (roll < 0.25) {
    qualityGrade = 'B';
    rewardMult = '0.95';
  } else if (roll >= 0.78) {
    qualityGrade = 'S';
    rewardMult = '1.45';
  }

  const payout = toMoneyString(toDecimal(active.baseReward).times(rewardMult));
  const nextPermanentBonus = Math.min(
    MAX_MERGER_PERMANENT_BONUS_PCT,
    ops.permanentOutputBonusPct + active.permanentBonusPct,
  );
  const bonusPctGained = nextPermanentBonus - ops.permanentOutputBonusPct;
  const valGain = toMoneyString(toDecimal(payout).times('0.15'));
  const prestigeGain = spec?.prestigeGain ?? 25;

  const outcome: MergerOperationOutcome = {
    operationId: active.operationId,
    titleKey: active.titleKey,
    payout,
    bonusPctGained,
    qualityGrade,
    completedAtMs: nowMs,
  };

  const nextBalance = addMoney(state.profile.balance, payout);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'merger_operation',
    payout,
    nextBalance,
    nowMs,
    active.id,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, valGain),
    mergerOps: {
      completedOpsCount: ops.completedOpsCount + 1,
      prestigePoints: ops.prestigePoints + prestigeGain,
      permanentOutputBonusPct: nextPermanentBonus,
      activeOperation: null,
      lastOutcome: outcome,
    },
  };

  return {
    ok: true,
    outcome,
    payout,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: addMoney(state.profile.totalEarnedLifetime, payout),
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      ...withDomainRng(state, 'gameplay', nextRng),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
