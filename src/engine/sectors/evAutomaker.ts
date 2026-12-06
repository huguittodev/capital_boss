import { EV_AUTOMAKER_CONFIG, type EvModelSpec } from '@/config/businesses';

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
  EvAutomakerState,
  EvModelId,
  EvPricingModeId,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface EvAutomakerMetrics {
  readonly activeModel: EvModelSpec;
  readonly pricingMode: EvPricingModeId;
  readonly chargerNetworkLevel: number;
  readonly unitSalePrice: MoneyString;
  readonly unitMfgCost: MoneyString;
  readonly unitProfit: MoneyString;
  readonly unitsPerHour: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextLineCost: MoneyString | null;
  readonly nextRdCost: MoneyString | null;
  readonly nextChargerCost: MoneyString | null;
}

export function getEvAutomakerMetrics(ev: EvAutomakerState): EvAutomakerMetrics {
  const activeModel =
    EV_AUTOMAKER_CONFIG.MODELS.find((m) => m.id === ev.activeModelId) ??
    EV_AUTOMAKER_CONFIG.MODELS[0]!;
  const pricingMode: EvPricingModeId = ev.pricingMode ?? 'balanced';
  const pricingSpec =
    EV_AUTOMAKER_CONFIG.PRICING_MODES.find((p) => p.id === pricingMode) ??
    EV_AUTOMAKER_CONFIG.PRICING_MODES[1]!;
  const chargerNetworkLevel = Math.max(
    0,
    Math.min(EV_AUTOMAKER_CONFIG.MAX_CHARGER_LEVEL, ev.chargerNetworkLevel ?? 0),
  );

  const rdStep = Math.max(0, ev.batteryRdLevel - 1);
  const rdCostMult = Math.max(
    0.65,
    1 - rdStep * EV_AUTOMAKER_CONFIG.RD_COST_REDUCTION_PER_LEVEL,
  );
  const rdPriceMult = 1 + rdStep * EV_AUTOMAKER_CONFIG.RD_PRICE_BOOST_PER_LEVEL;
  const chargerPriceMult =
    1 + chargerNetworkLevel * EV_AUTOMAKER_CONFIG.CHARGER_PRICE_BONUS_PER_LEVEL;

  const unitSaleDec = toDecimal(activeModel.salePrice)
    .times(toDecimal(rdPriceMult))
    .times(toDecimal(pricingSpec.priceMult))
    .times(toDecimal(chargerPriceMult));
  const unitMfgDec = toDecimal(activeModel.mfgCost).times(toDecimal(rdCostMult));
  const unitProfitDec = unitSaleDec.minus(unitMfgDec);
  const unitsPerHour = Math.max(
    1,
    Math.round(ev.factoryLines * activeModel.unitsPerHourPerLine * pricingSpec.unitsMult),
  );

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

  const nextChargerCost =
    chargerNetworkLevel >= EV_AUTOMAKER_CONFIG.MAX_CHARGER_LEVEL
      ? null
      : toMoneyString(
          toDecimal(EV_AUTOMAKER_CONFIG.CHARGER_BASE_COST).times(
            toDecimal(EV_AUTOMAKER_CONFIG.CHARGER_COST_RATE).pow(chargerNetworkLevel),
          ),
        );

  return {
    activeModel,
    pricingMode,
    chargerNetworkLevel,
    unitSalePrice: toMoneyString(unitSaleDec),
    unitMfgCost: toMoneyString(unitMfgDec),
    unitProfit: toMoneyString(unitProfitDec),
    unitsPerHour,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextLineCost,
    nextRdCost,
    nextChargerCost,
  };
}

export const evAutomakerSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = EV_AUTOMAKER_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'ev_automaker',
        level: 1,
        employees: 15,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: EV_AUTOMAKER_CONFIG.LINE_HOURLY_OVERHEAD,
        reputation: 50,
        marketShare: 0.02,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        evState: {
          factoryLines: 1,
          batteryRdLevel: 1,
          unlockedModels: ['ev_compact'],
          activeModelId: 'ev_compact',
          totalUnitsProduced: 0,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.evState ? getEvAutomakerMetrics(business.evState).nextLineCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.evState) return business;
    const nextLines = business.evState.factoryLines + 1;
    return {
      ...business,
      level: nextLines,
      employees: business.employees + 12,
      evState: {
        ...business.evState,
        factoryLines: nextLines,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.evState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = evAutomakerSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.evState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getEvAutomakerMetrics(business.evState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function upgradeEvBatteryRd(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const metrics = getEvAutomakerMetrics(current.evState);
  if (metrics.nextRdCost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, metrics.nextRdCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextRdCost).times('0.80')),
    ),
    evState: {
      ...current.evState,
      batteryRdLevel: current.evState.batteryRdLevel + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextRdCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ev_action',
    subMoney(ZERO_MONEY, metrics.nextRdCost),
    nextBalance,
    nowMs,
    `${businessId}-rd`,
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

export function unlockEvModel(
  state: GameState,
  businessId: string,
  modelId: EvModelId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const ev = current.evState;
  if (ev.unlockedModels.includes(modelId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const modelSpec = EV_AUTOMAKER_CONFIG.MODELS.find((m) => m.id === modelId);
  if (!modelSpec) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (ev.batteryRdLevel < modelSpec.minRdLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, modelSpec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, modelSpec.unlockCost),
    evState: {
      ...ev,
      unlockedModels: [...ev.unlockedModels, modelId],
      activeModelId: modelId,
    },
  };

  const nextBalance = subMoney(state.profile.balance, modelSpec.unlockCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ev_action',
    subMoney(ZERO_MONEY, modelSpec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-${modelId}`,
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

export function selectEvModel(
  state: GameState,
  businessId: string,
  modelId: EvModelId,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (!current.evState.unlockedModels.includes(modelId)) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const updated: BusinessEntity = {
    ...current,
    evState: {
      ...current.evState,
      activeModelId: modelId,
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

export function setEvPricingMode(
  state: GameState,
  businessId: string,
  pricingMode: EvPricingModeId,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const updated: BusinessEntity = {
    ...current,
    evState: {
      ...current.evState,
      pricingMode,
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

export function upgradeEvChargerNetwork(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const metrics = getEvAutomakerMetrics(current.evState);
  if (metrics.nextChargerCost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, metrics.nextChargerCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextChargerLevel = metrics.chargerNetworkLevel + 1;
  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextChargerCost).times('0.85')),
    ),
    evState: {
      ...current.evState,
      chargerNetworkLevel: nextChargerLevel,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextChargerCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ev_action',
    subMoney(ZERO_MONEY, metrics.nextChargerCost),
    nextBalance,
    nowMs,
    `${businessId}-charger-${nextChargerLevel}`,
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
