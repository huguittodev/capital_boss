import {
  AI_LAB_CONFIG,
  findAiComputeModeSpec,
  findAiModelSpec,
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
  AiComputeModeId,
  AiLabState,
  AiModelTierId,
  BusinessEntity,
  EngineResult,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface AiLabMetrics {
  readonly activeModelNameKey: string;
  readonly apiMultiplier: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextClusterCost: MoneyString | null;
}

export function getAiLabMetrics(lab: AiLabState): AiLabMetrics {
  const lvStep = Math.max(0, lab.clusterLevel - 1);
  const modeSpec = findAiComputeModeSpec(lab.computeMode);
  const modelSpec = findAiModelSpec(lab.activeModelId);
  const researchMult = toDecimal(1).plus(toDecimal(lab.researchBonusPct).dividedBy(100));

  const revDec = toDecimal(AI_LAB_CONFIG.BASE_HOURLY_REVENUE)
    .times(toDecimal(AI_LAB_CONFIG.LEVEL_REVENUE_RATE).pow(lvStep))
    .times(toDecimal(modelSpec.apiMultiplier))
    .times(toDecimal(modeSpec.revMult))
    .times(researchMult);

  const expDec = toDecimal(AI_LAB_CONFIG.BASE_HOURLY_EXPENSE).times(
    toDecimal(AI_LAB_CONFIG.LEVEL_EXPENSE_RATE).pow(lvStep),
  );

  const nextClusterCost =
    lab.clusterLevel >= AI_LAB_CONFIG.MAX_LEVEL
      ? null
      : toMoneyString(
          toDecimal(AI_LAB_CONFIG.UPGRADE_BASE_COST).times(
            toDecimal(AI_LAB_CONFIG.UPGRADE_COST_RATE).pow(lvStep),
          ),
        );

  return {
    activeModelNameKey: modelSpec.nameKey,
    apiMultiplier: modelSpec.apiMultiplier,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextClusterCost,
  };
}

export const aiLabSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = AI_LAB_CONFIG.OPENING_COST;
    const initial: AiLabState = {
      clusterLevel: 1,
      computeMode: 'balanced',
      activeModelId: 'v1_assistant',
      unlockedModels: ['v1_assistant'],
      researchBonusPct: 0,
      activeTraining: null,
      reputation: 60,
    };
    const metrics = getAiLabMetrics(initial);
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'ai_lab',
        level: 1,
        employees: 32,
        initialCapital: cost,
        baseHourlyRevenue: metrics.hourlyRevenue,
        baseHourlyExpense: metrics.hourlyExpense,
        reputation: 60,
        marketShare: 0.02,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        aiLabState: initial,
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.aiLabState ? getAiLabMetrics(business.aiLabState).nextClusterCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.aiLabState) return business;
    const nextLv = Math.min(AI_LAB_CONFIG.MAX_LEVEL, business.aiLabState.clusterLevel + 1);
    const nextRep = Math.min(100, business.aiLabState.reputation + 4);
    return {
      ...business,
      level: nextLv,
      employees: business.employees + 18,
      reputation: nextRep,
      aiLabState: {
        ...business.aiLabState,
        clusterLevel: nextLv,
        reputation: nextRep,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.aiLabState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = aiLabSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.aiLabState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getAiLabMetrics(business.aiLabState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function setAiComputeMode(
  state: GameState,
  businessId: string,
  computeMode: AiComputeModeId,
): EngineResult<{ readonly aiLabState: AiLabState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ai_lab' || !current.aiLabState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const nextLab: AiLabState = {
    ...current.aiLabState,
    computeMode,
  };

  return {
    ok: true,
    aiLabState: nextLab,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, aiLabState: nextLab } : b,
      ),
    },
  };
}

export function startAiModelTraining(
  state: GameState,
  businessId: string,
  modelId: AiModelTierId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ai_lab' || !current.aiLabState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const lab = current.aiLabState;
  if (lab.activeTraining !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }
  if (lab.unlockedModels.includes(modelId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const modelSpec = findAiModelSpec(modelId);
  if (lab.clusterLevel < modelSpec.minLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, modelSpec.trainCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const modeSpec = findAiComputeModeSpec(lab.computeMode);
  const durationMs = Math.max(15_000, Math.round(modelSpec.trainSeconds * modeSpec.trainTimeMult * 1000));

  const nextBalance = subMoney(state.profile.balance, modelSpec.trainCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ai_lab_action',
    subMoney(ZERO_MONEY, modelSpec.trainCost),
    nextBalance,
    nowMs,
    `${businessId}-train-${modelId}`,
  );

  const updated: BusinessEntity = {
    ...current,
    aiLabState: {
      ...lab,
      activeTraining: {
        modelId,
        startedAtMs: nowMs,
        completesAtMs: nowMs + durationMs,
        researchBonusApplied: modeSpec.researchGainPct > 0,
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

export function claimAiModelTraining(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly aiLabState: AiLabState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ai_lab' || !current.aiLabState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const lab = current.aiLabState;
  if (!lab.activeTraining) {
    return { ok: false, reason: 'project_not_ready', state };
  }
  if (nowMs < lab.activeTraining.completesAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }

  const modelSpec = findAiModelSpec(lab.activeTraining.modelId);
  const modeSpec = findAiComputeModeSpec(lab.computeMode);
  const researchGain = lab.activeTraining.researchBonusApplied
    ? Math.max(5, modeSpec.researchGainPct)
    : 0;
  const nextResearchPct = Math.min(40, lab.researchBonusPct + researchGain);
  const nextRep = Math.min(100, lab.reputation + modelSpec.repGain);
  const valGain = toMoneyString(toDecimal(modelSpec.trainCost).times('0.80'));

  const nextLab: AiLabState = {
    ...lab,
    activeModelId: modelSpec.id,
    unlockedModels: lab.unlockedModels.includes(modelSpec.id)
      ? lab.unlockedModels
      : [...lab.unlockedModels, modelSpec.id],
    researchBonusPct: nextResearchPct,
    activeTraining: null,
    reputation: nextRep,
  };

  const updated: BusinessEntity = {
    ...current,
    reputation: nextRep,
    valuation: addMoney(current.valuation, valGain),
    aiLabState: nextLab,
  };

  return {
    ok: true,
    aiLabState: nextLab,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
